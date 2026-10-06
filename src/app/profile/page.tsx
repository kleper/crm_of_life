import { auth } from "@/auth";
import { db } from "@/db";
import { user } from "@/db/schema";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import ProfileClient from "./ProfileClient";
import { PageHeader } from "@/components/ui/PageHeader";

export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const userId = session.user.id as string;
  const foundUser = await db.query.user.findFirst({
    where: eq(user.id, userId),
    columns: { name: true, email: true, notificationSoundsEnabled: true }
  });

  if (!foundUser) redirect("/login");

  return (
    <div className="p-4 md:p-8 max-w-2xl mx-auto w-full">
      <PageHeader 
        title="Mi Perfil" 
        description="Administra tus preferencias y cuenta"
      />
      <div className="mt-8">
        <ProfileClient 
          initialName={foundUser.name || ""}
          initialEmail={foundUser.email || ""}
          initialSoundsEnabled={foundUser.notificationSoundsEnabled}
        />
      </div>
    </div>
  );
}
