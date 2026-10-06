import { auth } from "@/auth";
import { db } from "@/db";
import { pushSubscription } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id as string;
  const organizationId = (session.user as any).selectedTenantId;

  if (!organizationId) {
    return NextResponse.json({ error: "No tenant selected" }, { status: 400 });
  }

  try {
    const subscription = await req.json();

    // Validate the subscription body
    if (!subscription || !subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
      return NextResponse.json({ error: "Invalid subscription format" }, { status: 400 });
    }

    const existing = await db.query.pushSubscription.findFirst({
      where: eq(pushSubscription.endpoint, subscription.endpoint)
    });

    if (existing) {
      await db
        .update(pushSubscription)
        .set({
          userId,
          organizationId,
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
        })
        .where(eq(pushSubscription.id, existing.id));
    } else {
      await db.insert(pushSubscription).values({
        id: crypto.randomUUID(),
        userId,
        organizationId,
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
        createdAt: new Date().toISOString(),
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error saving push subscription", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
