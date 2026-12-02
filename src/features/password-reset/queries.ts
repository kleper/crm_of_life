import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { passwordResetToken } from "@/db/schema";

/**
 * Computes the deterministic SHA-256 hex digest for a raw password reset token.
 */
export function hashResetToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export type ResetTokenValidationResult =
  | {
      valid: true;
      tokenId: string;
      userId: string;
      userEmail: string | null;
    }
  | {
      valid: false;
      reason: "missing" | "invalid" | "used" | "expired";
    };

/**
 * Validates a raw password reset token against stored SHA-256 hashes, usage state, and expiration.
 */
export async function validateResetToken(
  rawToken: string | undefined
): Promise<ResetTokenValidationResult> {
  const trimmed = rawToken?.trim();
  if (!trimmed) {
    return { valid: false, reason: "missing" };
  }

  const tokenHash = hashResetToken(trimmed);

  const record = await db.query.passwordResetToken.findFirst({
    where: eq(passwordResetToken.tokenHash, tokenHash),
    with: {
      user: {
        columns: {
          id: true,
          email: true,
        },
      },
    },
  });

  if (!record) {
    return { valid: false, reason: "invalid" };
  }

  if (record.usedAt) {
    return { valid: false, reason: "used" };
  }

  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    return { valid: false, reason: "expired" };
  }

  return {
    valid: true,
    tokenId: record.id,
    userId: record.userId,
    userEmail: record.user?.email ?? null,
  };
}
