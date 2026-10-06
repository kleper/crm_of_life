"use server"

import { auth } from "@/auth"
import { db } from "@/db"
import { category, financeCategory, contactCategory, task, transaction, contact, FinanceType } from "@/db/schema"
import { eq, and, asc } from "drizzle-orm"
import { revalidatePath } from "next/cache"

// === TAREAS (Category) ===
export async function getTaskCategories() {
  const session = await auth()
  if (!session?.user) return []
  const currentTenantId = (session.user as any).selectedTenantId
  if (!currentTenantId) return []

  const cats = await db.query.category.findMany({
    where: eq(category.tenantId, currentTenantId),
    with: {
      tasks: { columns: { id: true } }
    },
    orderBy: [asc(category.name)]
  });

  return cats.map((c) => ({
    ...c,
    _count: { tasks: c.tasks ? c.tasks.length : 0 }
  }));
}

export async function createTaskCategory(data: { name: string; color: string }) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")
  const currentTenantId = (session.user as any).selectedTenantId
  if (!currentTenantId) throw new Error("No organization selected")

  await db.insert(category).values({
    id: crypto.randomUUID(),
    tenantId: currentTenantId,
    name: data.name,
    color: data.color,
  });

  revalidatePath("/settings/categories")
}

export async function updateTaskCategory(id: string, data: { name: string; color: string }) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")
  const currentTenantId = (session.user as any).selectedTenantId
  
  const found = await db.query.category.findFirst({
    where: and(eq(category.id, id), eq(category.tenantId, currentTenantId))
  });
  if (!found) throw new Error("Unauthorized");

  await db.update(category).set({
    name: data.name,
    color: data.color
  }).where(and(eq(category.id, id), eq(category.tenantId, currentTenantId)));

  revalidatePath("/settings/categories")
  revalidatePath("/tasks")
}

export async function deleteTaskCategory(id: string, reassignToId?: string) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")
  const currentTenantId = (session.user as any).selectedTenantId

  const found = await db.query.category.findFirst({
    where: and(eq(category.id, id), eq(category.tenantId, currentTenantId)),
    with: { tasks: { columns: { id: true } } }
  });
  if (!found) throw new Error("Unauthorized");

  const taskCount = found.tasks ? found.tasks.length : 0;
  if (taskCount > 0 && !reassignToId) {
    return { error: 'CATEGORY_IN_USE', count: taskCount }
  }

  if (reassignToId) {
    await db.update(task).set({ categoryId: reassignToId }).where(eq(task.categoryId, id));
  }

  await db.delete(category).where(and(eq(category.id, id), eq(category.tenantId, currentTenantId)));

  revalidatePath("/settings/categories")
  revalidatePath("/tasks")
  return { success: true }
}

// === FINANZAS (FinanceCategory) ===
export async function getFinanceCategories() {
  const session = await auth()
  if (!session?.user) return []
  const currentTenantId = (session.user as any).selectedTenantId
  if (!currentTenantId) return []

  const cats = await db.query.financeCategory.findMany({
    where: eq(financeCategory.tenantId, currentTenantId),
    with: {
      transactions: { columns: { id: true } }
    },
    orderBy: [asc(financeCategory.name)]
  });

  return cats.map((c) => ({
    ...c,
    organizationId: c.tenantId,
    _count: { transactions: c.transactions ? c.transactions.length : 0 }
  }));
}

export async function createFinanceCategory(data: { name: string; color: string; type: FinanceType }) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")
  const currentTenantId = (session.user as any).selectedTenantId
  if (!currentTenantId) throw new Error("No organization selected")

  await db.insert(financeCategory).values({
    id: crypto.randomUUID(),
    tenantId: currentTenantId,
    name: data.name,
    color: data.color,
    type: data.type
  });

  revalidatePath("/settings/categories")
}

export async function updateFinanceCategory(id: string, data: { name: string; color: string }) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")
  const currentTenantId = (session.user as any).selectedTenantId
  
  const found = await db.query.financeCategory.findFirst({
    where: and(eq(financeCategory.id, id), eq(financeCategory.tenantId, currentTenantId))
  });
  if (!found) throw new Error("Unauthorized");

  await db.update(financeCategory).set({
    name: data.name,
    color: data.color
  }).where(and(eq(financeCategory.id, id), eq(financeCategory.tenantId, currentTenantId)));

  revalidatePath("/settings/categories")
  revalidatePath("/finance")
}

export async function deleteFinanceCategory(id: string, reassignToId?: string) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")
  const currentTenantId = (session.user as any).selectedTenantId

  const found = await db.query.financeCategory.findFirst({
    where: and(eq(financeCategory.id, id), eq(financeCategory.tenantId, currentTenantId)),
    with: { transactions: { columns: { id: true } } }
  });
  if (!found) throw new Error("Unauthorized");

  const txCount = found.transactions ? found.transactions.length : 0;
  if (txCount > 0 && !reassignToId) {
    return { error: 'CATEGORY_IN_USE', count: txCount }
  }

  if (reassignToId) {
    await db.update(transaction).set({ financeCategoryId: reassignToId }).where(eq(transaction.financeCategoryId, id));
  }

  await db.delete(financeCategory).where(and(eq(financeCategory.id, id), eq(financeCategory.tenantId, currentTenantId)));

  revalidatePath("/settings/categories")
  revalidatePath("/finance")
  return { success: true }
}

// === CONTACTOS (ContactCategory) ===
export async function getContactCategories() {
  const session = await auth()
  if (!session?.user) return []
  const currentTenantId = (session.user as any).selectedTenantId
  if (!currentTenantId) return []

  const cats = await db.query.contactCategory.findMany({
    where: eq(contactCategory.tenantId, currentTenantId),
    with: {
      contacts: { columns: { id: true } }
    },
    orderBy: [asc(contactCategory.name)]
  });

  return cats.map((c) => ({
    ...c,
    organizationId: c.tenantId,
    _count: { contacts: c.contacts ? c.contacts.length : 0 }
  }));
}

export async function createContactCategory(data: { name: string; color: string }) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")
  const currentTenantId = (session.user as any).selectedTenantId
  if (!currentTenantId) throw new Error("No organization selected")

  await db.insert(contactCategory).values({
    id: crypto.randomUUID(),
    tenantId: currentTenantId,
    name: data.name,
    color: data.color,
  });

  revalidatePath("/settings/categories")
}

export async function updateContactCategory(id: string, data: { name: string; color: string }) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")
  const currentTenantId = (session.user as any).selectedTenantId
  
  const found = await db.query.contactCategory.findFirst({
    where: and(eq(contactCategory.id, id), eq(contactCategory.tenantId, currentTenantId))
  });
  if (!found) throw new Error("Unauthorized");

  await db.update(contactCategory).set({
    name: data.name,
    color: data.color
  }).where(and(eq(contactCategory.id, id), eq(contactCategory.tenantId, currentTenantId)));

  revalidatePath("/settings/categories")
  revalidatePath("/contacts")
}

export async function deleteContactCategory(id: string, reassignToId?: string) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")
  const currentTenantId = (session.user as any).selectedTenantId

  const found = await db.query.contactCategory.findFirst({
    where: and(eq(contactCategory.id, id), eq(contactCategory.tenantId, currentTenantId)),
    with: { contacts: { columns: { id: true } } }
  });
  if (!found) throw new Error("Unauthorized");

  const contactCount = found.contacts ? found.contacts.length : 0;
  if (contactCount > 0 && !reassignToId) {
    return { error: 'CATEGORY_IN_USE', count: contactCount }
  }

  if (reassignToId) {
    await db.update(contact).set({ contactCategoryId: reassignToId }).where(eq(contact.contactCategoryId, id));
  }

  await db.delete(contactCategory).where(and(eq(contactCategory.id, id), eq(contactCategory.tenantId, currentTenantId)));

  revalidatePath("/settings/categories")
  revalidatePath("/contacts")
  return { success: true }
}
