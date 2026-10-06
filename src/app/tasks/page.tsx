import { auth } from "@/auth";
import { redirect } from "next/navigation";
import TasksClient from "./TasksClient";
import { getTasksForCurrentUser, getUserStats, getCategories } from "@/features/tasks/actions";
import { db } from "@/db";
import { tenantUser } from "@/db/schema";
import { eq } from "drizzle-orm";

export default async function TasksPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const currentTenantId = (session.user as any).selectedTenantId;
  const currentUserId = session.user.id as string;
  if (!currentTenantId) redirect("/select-tenant");

  const tasks = await getTasksForCurrentUser();
  const stats = await getUserStats();
  const categories = await getCategories();
  
  const tenantUsers = await db.query.tenantUser.findMany({
    where: eq(tenantUser.tenantId, currentTenantId),
    with: {
      user: {
        columns: { id: true, name: true, image: true }
      }
    }
  });

  return (
    <TasksClient 
      initialTasks={tasks} 
      initialStats={stats} 
      categories={categories} 
      tenantUsers={tenantUsers}
      currentTenantId={currentTenantId} 
      currentUserId={currentUserId}
    />
  );
}
