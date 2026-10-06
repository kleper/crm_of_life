"use server";

import { auth } from "@/auth";
import { db } from "@/db";
import { notification, user } from "@/db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

export async function getUnreadNotificationsCount() {
  const session = await auth();
  if (!session?.user?.id) return 0;
  
  const organizationId = (session.user as any).selectedTenantId;
  if (!organizationId) return 0;

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notification)
    .where(
      and(
        eq(notification.userId, session.user.id),
        eq(notification.organizationId, organizationId),
        eq(notification.read, false)
      )
    );

  return count;
}

export async function getNotifications() {
  const session = await auth();
  if (!session?.user?.id) return [];
  
  const organizationId = (session.user as any).selectedTenantId;
  if (!organizationId) return [];

  return db.query.notification.findMany({
    where: and(
      eq(notification.userId, session.user.id),
      eq(notification.organizationId, organizationId)
    ),
    orderBy: [desc(notification.createdAt)],
    limit: 50
  });
}

export async function markAsRead(notificationId: string) {
  const session = await auth();
  if (!session?.user?.id) return;
  
  const organizationId = (session.user as any).selectedTenantId;
  if (!organizationId) return;

  await db
    .update(notification)
    .set({ read: true })
    .where(
      and(
        eq(notification.id, notificationId),
        eq(notification.userId, session.user.id),
        eq(notification.organizationId, organizationId)
      )
    );

  revalidatePath("/notifications");
}

export async function markAllAsRead() {
  const session = await auth();
  if (!session?.user?.id) return;
  
  const organizationId = (session.user as any).selectedTenantId;
  if (!organizationId) return;

  await db
    .update(notification)
    .set({ read: true })
    .where(
      and(
        eq(notification.userId, session.user.id),
        eq(notification.organizationId, organizationId),
        eq(notification.read, false)
      )
    );

  revalidatePath("/notifications");
}

export async function toggleNotificationSounds(enabled: boolean) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  
  await db
    .update(user)
    .set({ notificationSoundsEnabled: enabled })
    .where(eq(user.id, session.user.id));

  revalidatePath("/settings/notifications");
}
