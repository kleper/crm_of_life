import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import * as relations from "./relations";

const rawDatabaseUrl =
  process.env.DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/crm_vida";

// Remove unsupported connection parameters like ?schema=public
const cleanDatabaseUrl = rawDatabaseUrl.replace(/[?&]schema=[^&]+/, "");

declare global {
  // Prevent multiple connections in development mode with Next.js HMR
  var __drizzleClient: postgres.Sql | undefined;
}

const client =
  globalThis.__drizzleClient ||
  postgres(cleanDatabaseUrl, {
    max: process.env.NODE_ENV === "production" ? 10 : 3,
    idle_timeout: 20,
    connect_timeout: 10,
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__drizzleClient = client;
}

export const db = drizzle(client, {
  schema: { ...schema, ...relations },
});

export { client };
export * from "./schema";
