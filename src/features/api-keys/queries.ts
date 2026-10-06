import { db } from "@/db";

export interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

export async function getApiKeysQuery(userId: string, tenantId: string): Promise<ApiKeyItem[]> {
  if (!userId || !tenantId) {
    return [];
  }

  try {
    const keys = await db.query.apiKey.findMany({
      where: (k, { and, eq }) => and(eq(k.tenantId, tenantId), eq(k.userId, userId)),
      columns: {
        id: true,
        name: true,
        keyPrefix: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
      },
      orderBy: (k, { desc }) => [desc(k.createdAt)],
    });

    return keys.map((k) => ({
      id: k.id,
      name: k.name,
      keyPrefix: k.keyPrefix,
      createdAt: k.createdAt ? new Date(k.createdAt).toISOString() : new Date().toISOString(),
      lastUsedAt: k.lastUsedAt ? new Date(k.lastUsedAt).toISOString() : null,
      expiresAt: k.expiresAt ? new Date(k.expiresAt).toISOString() : null,
    }));
  } catch (error) {
    console.error("[getApiKeysQuery] Failed to fetch API keys:", error);
    return [];
  }
}
