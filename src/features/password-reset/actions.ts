"use server";

import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { passwordResetToken, user } from "@/db/schema";
import { sendPasswordResetEmail } from "@/lib/mailer";
import { hashResetToken } from "./queries";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MIN_PASSWORD_LENGTH = 8;

const GENERIC_RESET_REQUEST_MESSAGE =
  "Si existe una cuenta asociada a este correo, recibirás un enlace de recuperación en los próximos minutos.";

async function resolveAppBaseUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL;
  if (configured?.trim()) {
    return configured.trim().replace(/\/+$/, "");
  }

  const reqHeaders = await headers();
  const origin = reqHeaders.get("origin");
  if (origin?.trim()) {
    return origin.trim().replace(/\/+$/, "");
  }

  const forwardedHost = reqHeaders.get("x-forwarded-host") || reqHeaders.get("host");
  if (forwardedHost?.trim()) {
    const proto = reqHeaders.get("x-forwarded-proto") || "http";
    return `${proto}://${forwardedHost.trim()}`.replace(/\/+$/, "");
  }

  return "http://localhost:3000";
}

/**
 * Generates a one-time password reset token and emails a recovery link via SMTP.
 * Uses a constant response to prevent email enumeration.
 */
export async function requestPasswordResetAction(
  email: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  const normalizedEmail = email.trim().toLowerCase();

  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    return {
      success: false,
      error: "Ingresa un correo electrónico válido.",
    };
  }

  const foundUser = await db.query.user.findFirst({
    where: sql`lower(${user.email}) = ${normalizedEmail}`,
    columns: {
      id: true,
      email: true,
      name: true,
    },
  });

  if (!foundUser || !foundUser.email) {
    return {
      success: true,
      message: GENERIC_RESET_REQUEST_MESSAGE,
    };
  }

  const latestUnusedToken = await db.query.passwordResetToken.findFirst({
    where: and(
      eq(passwordResetToken.userId, foundUser.id),
      isNull(passwordResetToken.usedAt)
    ),
    orderBy: [desc(passwordResetToken.createdAt)],
  });

  if (latestUnusedToken) {
    const createdAgeMs = Date.now() - new Date(latestUnusedToken.createdAt).getTime();
    const isStillValid = new Date(latestUnusedToken.expiresAt).getTime() > Date.now();
    if (isStillValid && createdAgeMs < RESEND_COOLDOWN_MS) {
      return {
        success: true,
        message: GENERIC_RESET_REQUEST_MESSAGE,
      };
    }
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashResetToken(rawToken);
  const tokenId = crypto.randomUUID();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + RESET_TOKEN_TTL_MS).toISOString();

  await db.transaction(async (tx) => {
    await tx
      .delete(passwordResetToken)
      .where(
        and(
          eq(passwordResetToken.userId, foundUser.id),
          isNull(passwordResetToken.usedAt)
        )
      );

    await tx.insert(passwordResetToken).values({
      id: tokenId,
      userId: foundUser.id,
      tokenHash,
      expiresAt: expiresIso,
      createdAt: nowIso,
    });
  });

  const baseUrl = await resolveAppBaseUrl();
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

  try {
    await sendPasswordResetEmail({
      to: foundUser.email,
      userName: foundUser.name,
      resetUrl,
    });
  } catch (error) {
    console.error("Error enviando correo de recuperación:", error);
    await db.delete(passwordResetToken).where(eq(passwordResetToken.id, tokenId));
    return {
      success: false,
      error: "No pudimos enviar el correo de recuperación en este momento. Intenta de nuevo más tarde.",
    };
  }

  return {
    success: true,
    message: GENERIC_RESET_REQUEST_MESSAGE,
  };
}

/**
 * Consumes a valid password reset token and updates the user's password atomically.
 */
export async function resetPasswordAction(input: {
  token: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ success: boolean; error?: string }> {
  const trimmedToken = input.token?.trim();
  const newPassword = input.newPassword;
  const confirmPassword = input.confirmPassword;

  if (!trimmedToken) {
    return {
      success: false,
      error: "El enlace de recuperación es inválido o está incompleto.",
    };
  }

  if (!newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
    return {
      success: false,
      error: `La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
    };
  }

  if (newPassword !== confirmPassword) {
    return {
      success: false,
      error: "Las contraseñas no coinciden.",
    };
  }

  const tokenHash = hashResetToken(trimmedToken);
  const hashedPassword = await bcrypt.hash(newPassword, 10);
  const nowIso = new Date().toISOString();

  const result = await db.transaction(async (tx) => {
    const record = await tx.query.passwordResetToken.findFirst({
      where: eq(passwordResetToken.tokenHash, tokenHash),
    });

    if (!record || record.usedAt || new Date(record.expiresAt).getTime() <= Date.now()) {
      return {
        success: false,
        error: "El enlace de recuperación es inválido o ha expirado. Solicita uno nuevo.",
      };
    }

    await tx
      .update(user)
      .set({
        password: hashedPassword,
        updatedAt: nowIso,
      })
      .where(eq(user.id, record.userId));

    await tx
      .update(passwordResetToken)
      .set({ usedAt: nowIso })
      .where(eq(passwordResetToken.id, record.id));

    await tx
      .delete(passwordResetToken)
      .where(
        and(
          eq(passwordResetToken.userId, record.userId),
          isNull(passwordResetToken.usedAt)
        )
      );

    return { success: true };
  });

  return result;
}
