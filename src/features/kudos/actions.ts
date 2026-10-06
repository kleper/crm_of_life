"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { kudo, user, tenantUser, notification, KudoType } from "@/db/schema";
import { eq, and, or, gte, desc, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { awardCollaborationPoints } from "@/lib/gamification";
import { sendPushToUser } from "@/lib/push";
import { getKudoOptions } from "@/lib/kudos";

const KUDOS_DAILY_LIMIT = 3;
const KUDOS_POINTS_REWARD = 5;

export async function sendKudo({
  toUserId,
  type,
  message,
  isPublic = true,
  relatedTaskId,
  relatedSubtaskId,
}: {
  toUserId: string;
  type: KudoType;
  message?: string;
  isPublic?: boolean;
  relatedTaskId?: string;
  relatedSubtaskId?: string;
}) {
  const session = await auth();
  if (!session?.user) throw new Error("No autenticado");

  const currentUserId = session.user.id as string;
  const currentTenantId = (session.user as any).selectedTenantId;

  if (!currentTenantId) throw new Error("No hay organización seleccionada");
  if (currentUserId === toUserId) throw new Error("No puedes enviarte un Kudo a ti mismo");

  // Validate that recipient belongs to the same tenant
  const recipientMember = await db.query.tenantUser.findFirst({
    where: and(
      eq(tenantUser.tenantId, currentTenantId),
      eq(tenantUser.userId, toUserId)
    )
  });

  if (!recipientMember) {
    throw new Error("El destinatario no pertenece a tu organización");
  }

  // Check Daily Limit
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [{ count: sentTodayCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(kudo)
    .where(
      and(
        eq(kudo.tenantId, currentTenantId),
        eq(kudo.fromUserId, currentUserId),
        gte(kudo.createdAt, today.toISOString())
      )
    );

  if (sentTodayCount >= KUDOS_DAILY_LIMIT) {
    return { error: "DAILY_LIMIT_REACHED" };
  }

  // Check for duplicates on the same resource
  if (relatedTaskId || relatedSubtaskId) {
    const resourceConditions = [];
    if (relatedTaskId) resourceConditions.push(eq(kudo.relatedTaskId, relatedTaskId));
    if (relatedSubtaskId) resourceConditions.push(eq(kudo.relatedSubtaskId, relatedSubtaskId));

    const existingKudo = await db.query.kudo.findFirst({
      where: and(
        eq(kudo.tenantId, currentTenantId),
        eq(kudo.fromUserId, currentUserId),
        eq(kudo.toUserId, toUserId),
        or(...resourceConditions)
      )
    });

    if (existingKudo) {
      return { error: "ALREADY_ACKNOWLEDGED" };
    }
  }

  const now = new Date().toISOString();

  // Create Kudo
  const [createdKudo] = await db.insert(kudo).values({
    id: crypto.randomUUID(),
    tenantId: currentTenantId,
    fromUserId: currentUserId,
    toUserId,
    type,
    message: message || null,
    isPublic,
    relatedTaskId: relatedTaskId || null,
    relatedSubtaskId: relatedSubtaskId || null,
    createdAt: now,
  }).returning();

  // Award Points
  await awardCollaborationPoints(toUserId, currentTenantId, KUDOS_POINTS_REWARD);

  // Send Notification
  await db.insert(notification).values({
    id: crypto.randomUUID(),
    userId: toUserId,
    organizationId: currentTenantId,
    type: "KUDO_RECEIVED",
    title: "🏆 ¡Nuevo reconocimiento!",
    body: `Alguien de tu equipo te ha enviado un Kudo.`,
    link: `/kudos`,
    createdAt: now,
  }).catch(console.error);

  const senderUser = await db.query.user.findFirst({
    where: eq(user.id, currentUserId),
    columns: { name: true }
  });
  const senderName = senderUser?.name || "Un compañero";
  const options = getKudoOptions();
  const kudoMeta = options.find((o) => o.type === type);
  const kudoLabel = kudoMeta ? kudoMeta.label : "Reconocimiento";

  await sendPushToUser(toUserId, {
    title: "🏆 ¡Nuevo reconocimiento!",
    body: `${senderName} te envió: ${kudoLabel} ${kudoMeta?.icon || ""}`,
    link: "/kudos",
    soundType: "kudo"
  }).catch(console.error);

  revalidatePath("/kudos");
  revalidatePath("/dashboard");
  if (relatedTaskId) revalidatePath("/tasks");

  return {
    success: true,
    kudo: {
      ...createdKudo,
      organizationId: createdKudo.tenantId
    }
  };
}

export async function getReceivedKudos(userId: string, tenantId: string) {
  const kudos = await db.query.kudo.findMany({
    where: and(eq(kudo.tenantId, tenantId), eq(kudo.toUserId, userId)),
    with: {
      user_fromUserId: {
        columns: { name: true, image: true, email: true }
      }
    },
    orderBy: [desc(kudo.createdAt)]
  });

  return kudos.map((k) => ({
    ...k,
    organizationId: k.tenantId,
    fromUser: k.user_fromUserId
  }));
}

export async function getSentKudos(userId: string, tenantId: string) {
  const kudos = await db.query.kudo.findMany({
    where: and(eq(kudo.tenantId, tenantId), eq(kudo.fromUserId, userId)),
    with: {
      user_toUserId: {
        columns: { name: true, image: true, email: true }
      }
    },
    orderBy: [desc(kudo.createdAt)]
  });

  return kudos.map((k) => ({
    ...k,
    organizationId: k.tenantId,
    toUser: k.user_toUserId
  }));
}

export async function getKudoSummary(userId: string, tenantId: string) {
  const received = await db
    .select({
      type: kudo.type,
      count: sql<number>`count(*)::int`
    })
    .from(kudo)
    .where(and(eq(kudo.tenantId, tenantId), eq(kudo.toUserId, userId)))
    .groupBy(kudo.type);

  const [{ count: sentCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(kudo)
    .where(and(eq(kudo.tenantId, tenantId), eq(kudo.fromUserId, userId)));

  return {
    received: received.reduce((acc, curr) => ({ ...acc, [curr.type]: curr.count }), {} as Record<string, number>),
    totalSent: sentCount
  };
}

export async function getPublicKudoWall(tenantId: string, limit: number = 10) {
  const kudos = await db.query.kudo.findMany({
    where: and(eq(kudo.tenantId, tenantId), eq(kudo.isPublic, true)),
    with: {
      user_fromUserId: {
        columns: { name: true, image: true, email: true }
      },
      user_toUserId: {
        columns: { name: true, image: true, email: true }
      }
    },
    orderBy: [desc(kudo.createdAt)],
    limit
  });

  return kudos.map((k) => ({
    ...k,
    organizationId: k.tenantId,
    fromUser: k.user_fromUserId,
    toUser: k.user_toUserId
  }));
}
