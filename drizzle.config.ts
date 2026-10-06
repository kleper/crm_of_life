import "dotenv/config";
import { defineConfig } from "drizzle-kit";

const rawUrl = process.env.DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/crm_vida";
const cleanUrl = rawUrl.replace(/[?&]schema=[^&]+/, "");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: cleanUrl,
  },
  verbose: true,
  strict: true,
});
