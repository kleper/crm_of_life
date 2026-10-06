"use server";

import { auth } from "@/auth";
import { revalidatePath } from "next/cache";
import { generateApiKey } from "@/lib/api-auth";
import { db } from "@/db";
import { apiKey } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getApiKeysQuery } from "./queries";

export async function getApiKeys() {
  const session = await auth();
  if (!session?.user) {
    return [];
  }

  const currentTenantId = (session.user as any).selectedTenantId;
  const userId = session.user.id as string;

  if (!currentTenantId || !userId) {
    return [];
  }

  return getApiKeysQuery(userId, currentTenantId);
}

export async function createApiKeyAction(name: string, expiresDays?: number) {
  const session = await auth();
  if (!session?.user) {
    throw new Error("No autenticado");
  }

  const currentTenantId = (session.user as any).selectedTenantId;
  const userId = session.user.id as string;

  if (!currentTenantId) {
    throw new Error("No hay una organización activa seleccionada");
  }

  const trimmedName = (name || "").trim();
  if (!trimmedName) {
    throw new Error("El nombre de la clave es requerido");
  }

  if (trimmedName.length > 80) {
    throw new Error("El nombre no puede superar 80 caracteres");
  }

  const { plaintextKey, keyPrefix, keyHash } = generateApiKey();

  let expiresAt: Date | null = null;
  if (expiresDays && expiresDays > 0) {
    expiresAt = new Date(Date.now() + expiresDays * 24 * 60 * 60 * 1000);
  }

  const [newKey] = await db
    .insert(apiKey)
    .values({
      id: crypto.randomUUID(),
      name: trimmedName,
      keyPrefix,
      keyHash,
      userId,
      tenantId: currentTenantId,
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
      updatedAt: new Date().toISOString(),
    })
    .returning({
      id: apiKey.id,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      createdAt: apiKey.createdAt,
      lastUsedAt: apiKey.lastUsedAt,
      expiresAt: apiKey.expiresAt,
    });

  revalidatePath("/settings/api");

  return {
    success: true,
    plaintextKey,
    key: {
      ...newKey,
      createdAt: newKey.createdAt ? new Date(newKey.createdAt).toISOString() : new Date().toISOString(),
      lastUsedAt: newKey.lastUsedAt ? new Date(newKey.lastUsedAt).toISOString() : null,
      expiresAt: newKey.expiresAt ? new Date(newKey.expiresAt).toISOString() : null,
    },
  };
}

export async function revokeApiKeyAction(keyId: string) {
  const session = await auth();
  if (!session?.user) {
    throw new Error("No autenticado");
  }

  const currentTenantId = (session.user as any).selectedTenantId;
  const userId = session.user.id as string;

  if (!currentTenantId) {
    throw new Error("No hay una organización activa seleccionada");
  }

  // Multi-tenant check: Verify ownership before deletion
  const existing = await db.query.apiKey.findFirst({
    where: (k, { and, eq }) =>
      and(eq(k.id, keyId), eq(k.tenantId, currentTenantId), eq(k.userId, userId)),
  });

  if (!existing) {
    throw new Error("Clave API no encontrada");
  }

  await db.delete(apiKey).where(and(eq(apiKey.id, keyId), eq(apiKey.tenantId, currentTenantId)));

  revalidatePath("/settings/api");

  return { success: true };
}
