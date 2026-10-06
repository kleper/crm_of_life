import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { apiKey } from "@/db/schema";
import { eq } from "drizzle-orm";

export interface ApiAuthContext {
  userId: string;
  tenantId: string;
  user: {
    id: string;
    name: string | null;
    email: string | null;
  };
  apiKeyId: string;
}

export type ApiAuthResult =
  | { success: true; context: ApiAuthContext }
  | { success: false; response: NextResponse };

/**
 * Generates a new secure API key with prefix and hash
 */
export function generateApiKey(): {
  plaintextKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const randomBytes = crypto.randomBytes(32).toString("hex");
  const plaintextKey = `crol_live_${randomBytes}`;
  const keyPrefix = `crol_live_${randomBytes.slice(0, 6)}...${randomBytes.slice(-4)}`;
  const keyHash = hashApiKey(plaintextKey);

  return { plaintextKey, keyPrefix, keyHash };
}

/**
 * Calculates SHA-256 hash of an API key
 */
export function hashApiKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

/**
 * Standard API Error Response
 */
export function apiError(message: string, status = 400, details?: any) {
  return NextResponse.json(
    {
      error: {
        message,
        status,
        ...(details ? { details } : {}),
      },
    },
    { status }
  );
}

/**
 * Standard API Success Response
 */
export function apiSuccess<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

/**
 * Validates Bearer token from Request Authorization header.
 * Enforces strict multi-tenant isolation by extracting tenantId from the validated API key.
 */
export async function authenticateApiKey(request: Request): Promise<ApiAuthResult> {
  const authHeader = request.headers.get("authorization") || request.headers.get("Authorization");

  if (!authHeader) {
    return {
      success: false,
      response: apiError(
        "Falta la cabecera 'Authorization'. Debes incluir 'Authorization: Bearer <API_KEY>'.",
        401
      ),
    };
  }

  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    return {
      success: false,
      response: apiError(
        "Formato de cabecera inválido. Formato esperado: 'Authorization: Bearer <API_KEY>'.",
        401
      ),
    };
  }

  const token = parts[1];
  const keyHash = hashApiKey(token);

  try {
    const foundKey = await db.query.apiKey.findFirst({
      where: (k, { eq }) => eq(k.keyHash, keyHash),
      with: {
        user: {
          columns: { id: true, name: true, email: true },
        },
        tenant: {
          columns: { id: true, name: true },
        },
      },
    });

    if (!foundKey) {
      return {
        success: false,
        response: apiError("Clave API inválida o no reconocida.", 401),
      };
    }

    if (foundKey.expiresAt && new Date(foundKey.expiresAt) < new Date()) {
      return {
        success: false,
        response: apiError("La clave API ha expirado. Por favor genera una nueva.", 401),
      };
    }

    // Fire-and-forget lastUsedAt update
    db.update(apiKey)
      .set({ lastUsedAt: new Date().toISOString() })
      .where(eq(apiKey.id, foundKey.id))
      .catch((err) => {
        console.error("Error updating lastUsedAt for apiKey:", err);
      });

    return {
      success: true,
      context: {
        userId: foundKey.userId,
        tenantId: foundKey.tenantId,
        user: foundKey.user,
        apiKeyId: foundKey.id,
      },
    };
  } catch (error) {
    console.error("Error authenticating API key:", error);
    return {
      success: false,
      response: apiError("Error interno durante la autenticación de la clave API.", 500),
    };
  }
}
