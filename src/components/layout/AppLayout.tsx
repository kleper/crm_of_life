import { auth } from "@/auth";
import NavigationClient from "./NavigationClient";
import { db } from "@/db";
import { ConnectionStatusBanner } from "../ConnectionStatusBanner";
import { getUnreadNotificationsCount } from "@/features/notifications/actions";
import NotificationSoundListener from "./NotificationSoundListener";
import { PushSubscriptionGuardian } from "../PushSubscriptionGuardian";
import { ToastContainer } from "../ui/ToastContainer";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();

  // Si no hay sesión, renderiza normal (ej: login page)
  if (!session?.user) {
    return <>{children}</>;
  }

  const isSuperAdmin = (session.user as any).isSuperAdmin;
  const currentTenantRole = (session.user as any).selectedTenantRole;
  const currentTenantId = (session.user as any).selectedTenantId;
  const canManage = isSuperAdmin || currentTenantRole === "TENANT_ADMIN";
  const userName = session.user.name || "Usuario";
  const userId = session.user.id as string;

  const dbUser = await db.query.user.findFirst({
    where: (u, { eq }) => eq(u.id, userId),
    columns: { notificationSoundsEnabled: true }
  });
  const soundsEnabled = dbUser?.notificationSoundsEnabled ?? true;

  const userTenantsData = await db.query.tenantUser.findMany({
    where: (tu, { eq }) => eq(tu.userId, userId),
    with: { tenant: true },
  });

  const userTenants = userTenantsData.map(tu => ({
    tenantId: tu.tenantId,
    name: tu.tenant.name,
    role: tu.role,
  }));

  const unreadCount = await getUnreadNotificationsCount();

  return (
    <div className="flex min-h-[100dvh] bg-slate-50 relative">
      <NavigationClient 
        canManage={canManage} 
        userName={userName} 
        userTenants={userTenants}
        activeTenantId={currentTenantId}
        isSuperAdmin={isSuperAdmin}
        unreadCount={unreadCount}
      />
      
      <main className="flex-1 pt-[104px] md:pt-0 pb-20 md:pb-0 flex flex-col relative w-full min-w-0 overflow-x-hidden">
        <ConnectionStatusBanner />
        <NotificationSoundListener soundsEnabled={soundsEnabled} />
        <PushSubscriptionGuardian />
        <ToastContainer />
        {children}
      </main>
    </div>
  );
}
