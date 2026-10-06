import "dotenv/config";
import bcrypt from "bcryptjs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, and } from "drizzle-orm";
import {
  user,
  tenant,
  tenantUser,
  category,
  financeCategory,
  userStats,
  achievement,
} from "./schema";

const rawDatabaseUrl =
  process.env.DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/crm_vida";
const cleanDatabaseUrl = rawDatabaseUrl.replace(/[?&]schema=[^&]+/, "");

const client = postgres(cleanDatabaseUrl, { max: 1 });
const db = drizzle(client);

async function main() {
  const adminEmail = process.env.INITIAL_SUPERADMIN_EMAIL || "admin@crm.com";
  const adminPassword = process.env.INITIAL_SUPERADMIN_PASSWORD || "admin";

  console.log(`Checking superadmin for: ${adminEmail}`);

  let [admin] = await db.select().from(user).where(eq(user.email, adminEmail)).limit(1);

  if (!admin) {
    const hashedPassword = await bcrypt.hash(adminPassword, 10);
    const [created] = await db
      .insert(user)
      .values({
        id: crypto.randomUUID(),
        email: adminEmail,
        name: "Super Administrador",
        password: hashedPassword,
        isSuperAdmin: true,
        updatedAt: new Date().toISOString(),
      })
      .returning();
    admin = created;
    console.log("Superadmin created!");
  } else {
    console.log("Superadmin already exists.");
  }

  // Ensure a System Tenant exists
  let [systemTenant] = await db.select().from(tenant).limit(1);
  if (!systemTenant) {
    const [createdTenant] = await db
      .insert(tenant)
      .values({
        id: crypto.randomUUID(),
        name: "Sistema CRM",
        updatedAt: new Date().toISOString(),
      })
      .returning();
    systemTenant = createdTenant;
    console.log("System Tenant created.");
  }

  // Assign Super Admin to System Tenant as Admin if not already
  const [existingLink] = await db
    .select()
    .from(tenantUser)
    .where(and(eq(tenantUser.tenantId, systemTenant.id), eq(tenantUser.userId, admin.id)))
    .limit(1);

  if (!existingLink) {
    await db.insert(tenantUser).values({
      id: crypto.randomUUID(),
      tenantId: systemTenant.id,
      userId: admin.id,
      role: "TENANT_ADMIN",
      updatedAt: new Date().toISOString(),
    });
    console.log("Linked Superadmin to System Tenant.");
  }

  // Seed Categories for System Tenant
  const categories = [
    { name: "Trabajo", color: "bg-blue-500" },
    { name: "Personal", color: "bg-emerald-500" },
    { name: "Salud", color: "bg-rose-500" },
    { name: "Finanzas", color: "bg-amber-500" },
  ];

  for (const cat of categories) {
    const [existingCat] = await db
      .select()
      .from(category)
      .where(and(eq(category.name, cat.name), eq(category.tenantId, systemTenant.id)))
      .limit(1);

    if (!existingCat) {
      await db.insert(category).values({
        id: crypto.randomUUID(),
        name: cat.name,
        color: cat.color,
        tenantId: systemTenant.id,
      });
    }
  }
  console.log("Categories seeded.");

  // Seed Finance Categories for System Tenant
  const financeCategories = [
    { name: "Salario", type: "INGRESO" as const, color: "bg-emerald-500" },
    { name: "Otros Ingresos", type: "INGRESO" as const, color: "bg-teal-500" },
    { name: "Alimentación", type: "GASTO" as const, color: "bg-orange-500" },
    { name: "Transporte", type: "GASTO" as const, color: "bg-blue-500" },
    { name: "Vivienda", type: "GASTO" as const, color: "bg-indigo-500" },
    { name: "Entretenimiento", type: "GASTO" as const, color: "bg-purple-500" },
    { name: "Salud", type: "GASTO" as const, color: "bg-rose-500" },
    { name: "Otros Gastos", type: "GASTO" as const, color: "bg-slate-500" },
  ];

  for (const fCat of financeCategories) {
    const [existingFinCat] = await db
      .select()
      .from(financeCategory)
      .where(and(eq(financeCategory.name, fCat.name), eq(financeCategory.tenantId, systemTenant.id)))
      .limit(1);

    if (!existingFinCat) {
      await db.insert(financeCategory).values({
        id: crypto.randomUUID(),
        name: fCat.name,
        type: fCat.type,
        color: fCat.color,
        tenantId: systemTenant.id,
      });
    }
  }
  console.log("Finance Categories seeded.");

  // Initialize UserStats for the admin in the system tenant
  const [existingStats] = await db
    .select()
    .from(userStats)
    .where(and(eq(userStats.userId, admin.id), eq(userStats.tenantId, systemTenant.id)))
    .limit(1);

  if (!existingStats) {
    await db.insert(userStats).values({
      id: crypto.randomUUID(),
      userId: admin.id,
      tenantId: systemTenant.id,
    });
    console.log("UserStats created for Superadmin.");
  }

  // Seed Achievements
  const achievements = [
    { code: "FIRST_TASK", title: "El Primer Paso", description: "Completa tu primera tarea.", icon: "🎯", thresholdValue: 1, thresholdType: "TOTAL_TASKS" as const },
    { code: "TASKS_10", title: "En Racha", description: "Completa 10 tareas.", icon: "⚡", thresholdValue: 10, thresholdType: "TOTAL_TASKS" as const },
    { code: "TASKS_50", title: "Máquina de Productividad", description: "Completa 50 tareas.", icon: "🤖", thresholdValue: 50, thresholdType: "TOTAL_TASKS" as const },
    { code: "POINTS_100", title: "Cien Puntos", description: "Acumula 100 puntos totales.", icon: "💯", thresholdValue: 100, thresholdType: "TOTAL_POINTS" as const },
    { code: "POINTS_500", title: "Medio Millar", description: "Acumula 500 puntos totales.", icon: "💎", thresholdValue: 500, thresholdType: "TOTAL_POINTS" as const },
    { code: "STREAK_7", title: "Semana Perfecta", description: "Mantén una racha de 7 días completando tareas.", icon: "🔥", thresholdValue: 7, thresholdType: "STREAK_DAYS" as const },
  ];

  for (const ach of achievements) {
    const [existingAch] = await db
      .select()
      .from(achievement)
      .where(eq(achievement.code, ach.code))
      .limit(1);

    if (existingAch) {
      await db
        .update(achievement)
        .set({
          title: ach.title,
          description: ach.description,
          icon: ach.icon,
          thresholdValue: ach.thresholdValue,
          thresholdType: ach.thresholdType,
        })
        .where(eq(achievement.id, existingAch.id));
    } else {
      await db.insert(achievement).values({
        id: crypto.randomUUID(),
        ...ach,
      });
    }
  }
  console.log("Achievements seeded.");
}

main()
  .catch((e) => {
    console.error("Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await client.end();
  });
