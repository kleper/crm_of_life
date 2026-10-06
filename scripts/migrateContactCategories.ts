import "dotenv/config";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, and, isNull } from "drizzle-orm";
import { tenant, contact, contactCategory } from "../src/db/schema";

const rawDatabaseUrl =
  process.env.DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/crm_vida";
const cleanDatabaseUrl = rawDatabaseUrl.replace(/[?&]schema=[^&]+/, "");

const client = postgres(cleanDatabaseUrl, { max: 1 });
const db = drizzle(client);

async function main() {
  console.log("Starting contact categories migration...");

  // Find all tenants
  const allTenants = await db.select().from(tenant);

  for (const t of allTenants) {
    const tenantContacts = await db
      .select()
      .from(contact)
      .where(eq(contact.tenantId, t.id));

    if (tenantContacts.length === 0) continue;

    console.log(`Processing tenant: ${t.name} (${t.id})`);

    // Get unique relationship types
    const uniqueTypes = [...new Set(tenantContacts.map((c) => c.relationshipType))];

    for (const type of uniqueTypes) {
      if (!type) continue;

      // Check if category already exists for this type
      let [existingCat] = await db
        .select()
        .from(contactCategory)
        .where(
          and(
            eq(contactCategory.tenantId, t.id),
            eq(contactCategory.name, type)
          )
        )
        .limit(1);

      let categoryId = existingCat?.id;

      if (!existingCat) {
        // Create category
        const [created] = await db
          .insert(contactCategory)
          .values({
            id: crypto.randomUUID(),
            tenantId: t.id,
            name: type,
            color: "#94a3b8", // Default slate-400 color
          })
          .returning();
        categoryId = created.id;
        console.log(`Created category: ${type} (${categoryId})`);
      } else {
        console.log(`Category ${type} already exists. Skipping creation.`);
      }

      // Update contacts
      if (categoryId) {
        const updated = await db
          .update(contact)
          .set({ contactCategoryId: categoryId })
          .where(
            and(
              eq(contact.tenantId, t.id),
              eq(contact.relationshipType, type),
              isNull(contact.contactCategoryId)
            )
          )
          .returning();

        console.log(`Updated ${updated.length} contacts for category ${type}`);
      }
    }
  }

  console.log("Migration finished.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await client.end();
  });
