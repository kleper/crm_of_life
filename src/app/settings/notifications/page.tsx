import { auth } from "@/auth";
import { db } from "@/db";
import { user, pushSubscription } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import NotificationsClient from "./NotificationsClient";

export default async function NotificationsSettingsPage() {
  const session = await auth();
  if (!session?.user) return null;

  const userId = session.user.id as string;
  const foundUser = await db.query.user.findFirst({
    where: eq(user.id, userId),
    columns: { notificationSoundsEnabled: true }
  });

  const [{ count: pushSubscriptions }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(pushSubscription)
    .where(eq(pushSubscription.userId, userId));

  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Notificaciones</h1>
        <p className="text-slate-500 mt-1">Configura cómo y cuándo quieres recibir alertas.</p>
      </div>
      
      <NotificationsClient 
        initialSoundsEnabled={foundUser?.notificationSoundsEnabled ?? true} 
        activeSubscriptionsCount={pushSubscriptions} 
      />
    </div>
  );
}
