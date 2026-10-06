"use server";

import { auth } from "@/auth";
import { db } from "@/db";
import { user } from "@/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

export async function updateNotificationPreferences(enabled: boolean) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  const userId = session.user.id as string;

  await db
    .update(user)
    .set({ notificationSoundsEnabled: enabled })
    .where(eq(user.id, userId));

  revalidatePath("/profile");
}
