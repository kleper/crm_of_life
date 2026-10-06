'use server'

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { contact, contactInteraction, userStats, userReward, InteractionType } from "@/db/schema";
import { eq, and, asc, sql } from "drizzle-orm";
import { auth } from "@/auth";

export async function createContact(data: {
  name: string;
  contactCategoryId?: string;
  relationshipType?: string; // legacy fallback
  phone?: string;
  email?: string;
  notes?: string;
  followUpFrequencyDays?: number;
}) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  const currentTenantId = (session.user as any).selectedTenantId;
  if (!currentTenantId) throw new Error("No organization selected");

  const now = new Date().toISOString();
  const contactId = crypto.randomUUID();

  const [newContact] = await db.insert(contact).values({
    id: contactId,
    tenantId: currentTenantId,
    createdByUserId: session.user.id!,
    name: data.name,
    contactCategoryId: data.contactCategoryId || null,
    relationshipType: data.relationshipType || "General",
    phone: data.phone || null,
    email: data.email || null,
    notes: data.notes || null,
    followUpFrequencyDays: data.followUpFrequencyDays || null,
    createdAt: now,
    updatedAt: now,
  }).returning();

  revalidatePath('/contacts');
  return { ...newContact, organizationId: newContact.tenantId };
}

export async function updateContact(id: string, data: {
  name?: string;
  contactCategoryId?: string;
  relationshipType?: string; // legacy fallback
  phone?: string;
  email?: string;
  notes?: string;
  followUpFrequencyDays?: number;
}) {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;

  if (!session || !organizationId) {
    throw new Error("Unauthorized");
  }

  const existing = await db.query.contact.findFirst({
    where: and(eq(contact.id, id), eq(contact.tenantId, organizationId))
  });
  if (!existing) {
    throw new Error("Contact not found or unauthorized");
  }

  const updateData: any = { ...data };
  if (updateData.contactCategoryId === "") {
    updateData.contactCategoryId = null;
  }
  updateData.updatedAt = new Date().toISOString();

  const [updated] = await db
    .update(contact)
    .set(updateData)
    .where(and(eq(contact.id, id), eq(contact.tenantId, organizationId)))
    .returning();

  revalidatePath('/contacts');
  revalidatePath(`/contacts/${id}`);
  return { ...updated, organizationId: updated.tenantId };
}

export async function deleteContact(id: string) {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;

  if (!session || !organizationId) {
    throw new Error("Unauthorized");
  }

  await db.delete(contact).where(and(eq(contact.id, id), eq(contact.tenantId, organizationId)));

  revalidatePath('/contacts');
}

export async function logInteraction(contactId: string, data: {
  type: InteractionType;
  notes?: string;
  interactionDate?: Date;
}) {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;
  const userId = session?.user?.id;

  if (!session || !organizationId || !userId) {
    throw new Error("Unauthorized");
  }

  const existing = await db.query.contact.findFirst({
    where: and(eq(contact.id, contactId), eq(contact.tenantId, organizationId))
  });
  if (!existing) {
    throw new Error("Contact not found or unauthorized");
  }

  const interactionDateIso = (data.interactionDate || new Date()).toISOString();

  const result = await db.transaction(async (tx) => {
    const [interaction] = await tx.insert(contactInteraction).values({
      id: crypto.randomUUID(),
      contactId,
      tenantId: organizationId,
      createdByUserId: userId,
      type: data.type,
      notes: data.notes || null,
      interactionDate: interactionDateIso,
    }).returning();

    await tx.update(contact).set({
      lastContactedAt: interactionDateIso,
      updatedAt: new Date().toISOString(),
    }).where(eq(contact.id, contactId));

    // Gamification: Give +5 points for nurturing relations
    const existingStats = await tx.query.userStats.findFirst({
      where: and(eq(userStats.userId, userId), eq(userStats.tenantId, organizationId))
    });

    if (existingStats) {
      await tx.update(userStats).set({
        totalPoints: sql`${userStats.totalPoints} + 5`
      }).where(eq(userStats.id, existingStats.id));
    } else {
      await tx.insert(userStats).values({
        id: crypto.randomUUID(),
        userId,
        tenantId: organizationId,
        totalPoints: 5,
      });
    }

    await tx.insert(userReward).values({
      id: crypto.randomUUID(),
      userId,
      points: 5,
      reason: 'Registro de interacción de contacto',
      createdAt: new Date().toISOString(),
    });

    return interaction;
  });

  revalidatePath('/contacts');
  revalidatePath(`/contacts/${contactId}`);
  revalidatePath('/dashboard');
  return result;
}

export async function getContactsForCurrentUser() {
  const session = await auth();
  if (!session?.user) return [];

  const currentTenantId = (session.user as any).selectedTenantId;
  if (!currentTenantId) return [];

  const contacts = await db.query.contact.findMany({
    where: eq(contact.tenantId, currentTenantId),
    with: { contactCategory: true },
    orderBy: [asc(contact.name)]
  });

  const now = new Date();

  const enrichedContacts = contacts.map(c => {
    let needsFollowUp = false;
    let daysOverdue = 0;

    if (c.followUpFrequencyDays) {
      if (!c.lastContactedAt) {
        needsFollowUp = true;
        daysOverdue = 9999; // New contacts with followUp requirement
      } else {
        const lastContactDate = new Date(c.lastContactedAt);
        const diffTime = Math.abs(now.getTime() - lastContactDate.getTime());
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        if (diffDays > c.followUpFrequencyDays) {
          needsFollowUp = true;
          daysOverdue = diffDays - c.followUpFrequencyDays;
        }
      }
    }

    return {
      ...c,
      organizationId: c.tenantId,
      category: c.contactCategory,
      needsFollowUp,
      daysOverdue
    };
  });

  // Sort: Needs follow up first, then alphabetical
  enrichedContacts.sort((a, b) => {
    if (a.needsFollowUp && !b.needsFollowUp) return -1;
    if (!a.needsFollowUp && b.needsFollowUp) return 1;
    if (a.needsFollowUp && b.needsFollowUp) {
      return b.daysOverdue - a.daysOverdue;
    }
    return a.name.localeCompare(b.name);
  });

  return enrichedContacts;
}

export async function getContactDetail(contactId: string) {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;

  if (!session || !organizationId) {
    return null;
  }

  const foundContact = await db.query.contact.findFirst({
    where: and(eq(contact.id, contactId), eq(contact.tenantId, organizationId)),
    with: {
      contactCategory: true,
      contactInteractions: {
        orderBy: (ci, { desc }) => [desc(ci.interactionDate)]
      }
    }
  });

  if (!foundContact) return null;

  return {
    ...foundContact,
    organizationId: foundContact.tenantId,
    category: foundContact.contactCategory,
    interactions: foundContact.contactInteractions
  };
}
