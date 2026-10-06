"use server"

import { auth, signOut } from "@/auth"
import { db } from "@/db"
import { tenant, user, tenantUser } from "@/db/schema"
import { eq, and } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import bcrypt from "bcryptjs"

export async function createTenantAction(formData: FormData) {
  const session = await auth()
  
  if (!(session?.user as any)?.isSuperAdmin) {
    throw new Error("Unauthorized")
  }

  const name = formData.get("name") as string
  const adminName = formData.get("adminName") as string
  const adminEmail = formData.get("adminEmail") as string
  const adminPassword = formData.get("adminPassword") as string

  if (!name || !adminEmail || !adminPassword) {
    throw new Error("Faltan campos obligatorios para crear la organización o el administrador")
  }

  const now = new Date().toISOString()
  const tenantId = crypto.randomUUID()

  // Create the tenant
  const [createdTenant] = await db.insert(tenant).values({
    id: tenantId,
    name,
    createdAt: now,
    updatedAt: now,
  }).returning();

  const hashedPassword = await bcrypt.hash(adminPassword, 10)

  // Find or create the user
  let existingUser = await db.query.user.findFirst({
    where: eq(user.email, adminEmail)
  });

  if (!existingUser) {
    const [newUser] = await db.insert(user).values({
      id: crypto.randomUUID(),
      email: adminEmail,
      name: adminName || null,
      password: hashedPassword,
      createdAt: now,
      updatedAt: now,
    }).returning();
    existingUser = newUser;
  }

  // Link user to tenant as TENANT_ADMIN
  await db.insert(tenantUser).values({
    id: crypto.randomUUID(),
    tenantId: createdTenant.id,
    userId: existingUser.id,
    role: "TENANT_ADMIN",
    createdAt: now,
    updatedAt: now,
  });

  revalidatePath("/admin/tenants")
  revalidatePath("/admin")
}

export async function logoutAction() {
  await signOut()
}

export async function updateTenantAction(id: string, name: string) {
  const session = await auth()
  if (!(session?.user as any)?.isSuperAdmin) {
    throw new Error("Unauthorized")
  }

  await db
    .update(tenant)
    .set({
      name,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(tenant.id, id));

  revalidatePath("/admin/tenants")
  revalidatePath("/admin")
}

export async function deleteTenantAction(id: string) {
  const session = await auth()
  if (!(session?.user as any)?.isSuperAdmin) {
    throw new Error("Unauthorized")
  }

  await db.delete(tenantUser).where(eq(tenantUser.tenantId, id));
  await db.delete(tenant).where(eq(tenant.id, id));

  revalidatePath("/admin/tenants")
  revalidatePath("/admin")
}

export async function createUserAction(formData: FormData) {
  const session = await auth()
  
  if (!session?.user) {
    throw new Error("Unauthorized")
  }

  const isSuperAdmin = (session.user as any).isSuperAdmin
  const currentTenantRole = (session.user as any).selectedTenantRole
  const currentTenantId = (session.user as any).selectedTenantId

  if (!isSuperAdmin && currentTenantRole !== "TENANT_ADMIN") {
    throw new Error("Unauthorized")
  }

  const name = formData.get("name") as string
  const email = formData.get("email") as string
  const password = formData.get("password") as string
  const role = formData.get("role") as "USER" | "TENANT_ADMIN"
  
  let targetTenantId = formData.get("tenantId") as string
  
  if (!targetTenantId) {
    targetTenantId = currentTenantId
  }

  if (!isSuperAdmin && targetTenantId !== currentTenantId) {
    throw new Error("Cannot create user for another tenant")
  }

  if (!email || !password || !targetTenantId) {
    throw new Error("Missing required fields")
  }

  const hashedPassword = await bcrypt.hash(password, 10)
  const now = new Date().toISOString()

  let targetUser = await db.query.user.findFirst({
    where: eq(user.email, email)
  });

  if (!targetUser) {
    const [newUser] = await db.insert(user).values({
      id: crypto.randomUUID(),
      email,
      name: name || null,
      password: hashedPassword,
      createdAt: now,
      updatedAt: now,
    }).returning();
    targetUser = newUser;
  }

  // Check if link exists
  const existingLink = await db.query.tenantUser.findFirst({
    where: and(
      eq(tenantUser.tenantId, targetTenantId),
      eq(tenantUser.userId, targetUser.id)
    )
  });

  if (!existingLink) {
    await db.insert(tenantUser).values({
      id: crypto.randomUUID(),
      tenantId: targetTenantId,
      userId: targetUser.id,
      role: role || "USER",
      createdAt: now,
      updatedAt: now,
    });
  } else {
    await db
      .update(tenantUser)
      .set({
        role: role || "USER",
        updatedAt: now,
      })
      .where(eq(tenantUser.id, existingLink.id));
  }

  revalidatePath("/admin/users")
  revalidatePath("/admin")
}
