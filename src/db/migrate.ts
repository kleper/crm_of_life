import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const rawDatabaseUrl =
  process.env.DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/crm_vida";
const cleanDatabaseUrl = rawDatabaseUrl.replace(/[?&]schema=[^&]+/, "");

async function runMigrations() {
  console.log("Applying Drizzle migrations from ./drizzle...");
  const sql = postgres(cleanDatabaseUrl, { max: 1 });
  const db = drizzle(sql);

  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
    console.log("Drizzle migrations applied successfully!");
  } catch (error) {
    console.error("Migration failed:", error);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

runMigrations();
