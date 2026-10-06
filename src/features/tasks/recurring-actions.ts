"use server";

import { auth } from "@/auth";
import { db } from "@/db";
import { recurringTaskTemplate, recurringSubtaskTemplate, task } from "@/db/schema";
import { eq, and, ne, desc } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { humanizeRRule } from "@/lib/recurrence";

export async function createRecurringTaskTemplate(data: {
  title: string;
  description?: string;
  categoryId?: string;
  points: number;
  assignedToUserId?: string;
  rrule: string;
  startDate: Date;
  endDate?: Date;
  dueTime?: string;
  reminderMinutesBefore?: number;
  subtasks: { title: string; order: number }[];
}) {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.selectedTenantId) throw new Error("Unauthorized");

  const templateId = crypto.randomUUID();
  const now = new Date().toISOString();

  const [template] = await db.insert(recurringTaskTemplate).values({
    id: templateId,
    organizationId: user.selectedTenantId,
    createdByUserId: user.id!,
    title: data.title,
    description: data.description || null,
    categoryId: data.categoryId || null,
    points: data.points,
    assignedToUserId: data.assignedToUserId || null,
    rrule: data.rrule,
    startDate: data.startDate.toISOString(),
    endDate: data.endDate ? data.endDate.toISOString() : null,
    dueTime: data.dueTime || null,
    reminderMinutesBefore: data.reminderMinutesBefore || null,
    createdAt: now,
    updatedAt: now,
  }).returning();

  if (data.subtasks && data.subtasks.length > 0) {
    await db.insert(recurringSubtaskTemplate).values(
      data.subtasks.map((st) => ({
        id: crypto.randomUUID(),
        recurringTaskTemplateId: templateId,
        title: st.title,
        order: st.order,
      }))
    );
  }

  // Call the cron logic specifically for this template to generate initial tasks immediately
  await fetch(`${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/cron/generate-recurring-tasks`, {
    headers: {
      "Authorization": `Bearer ${process.env.CRON_SECRET}`
    }
  }).catch(console.error);

  revalidatePath("/tasks");
  revalidatePath("/tasks/recurring");
  return template;
}

/**
 * Converts an existing one-off task into a recurring template.
 * - Creates a RecurringTaskTemplate using the task's current data.
 * - Links the original task as the first generated instance.
 * - Triggers the cron to generate future instances.
 */
export async function convertTaskToRecurring(taskId: string, rrule: string) {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.selectedTenantId) throw new Error("Unauthorized");

  // Fetch the task and verify tenant ownership
  const foundTask = await db.query.task.findFirst({
    where: and(eq(task.id, taskId), eq(task.tenantId, user.selectedTenantId)),
    with: {
      subtasks: {
        orderBy: (s, { asc }) => [asc(s.order)]
      }
    }
  });

  if (!foundTask) {
    throw new Error("Task not found or unauthorized");
  }

  if (foundTask.recurringTemplateId) {
    throw new Error("Task is already part of a recurring series");
  }

  const templateId = crypto.randomUUID();
  const now = new Date().toISOString();

  // Create the recurring template from the task's data
  const [template] = await db.insert(recurringTaskTemplate).values({
    id: templateId,
    organizationId: foundTask.tenantId,
    createdByUserId: foundTask.createdByUserId || user.id!,
    title: foundTask.title,
    description: foundTask.description || null,
    categoryId: foundTask.categoryId || null,
    points: foundTask.points,
    assignedToUserId: foundTask.assignedTo || null,
    rrule,
    startDate: now,
    dueTime: foundTask.dueTime || null,
    createdAt: now,
    updatedAt: now,
  }).returning();

  if (foundTask.subtasks && foundTask.subtasks.length > 0) {
    await db.insert(recurringSubtaskTemplate).values(
      foundTask.subtasks.map((st, idx) => ({
        id: crypto.randomUUID(),
        recurringTaskTemplateId: templateId,
        title: st.title,
        order: st.order ?? idx,
      }))
    );
  }

  // Link the original task as the first generated instance
  await db.update(task).set({
    recurringTemplateId: template.id,
    recurrenceOccurrenceDate: foundTask.dueDate || now,
    isRecurring: true,
    updatedAt: now,
  }).where(eq(task.id, taskId));

  // Trigger cron to generate future instances
  await fetch(`${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/cron/generate-recurring-tasks`, {
    headers: {
      "Authorization": `Bearer ${process.env.CRON_SECRET}`
    }
  }).catch(console.error);

  revalidatePath("/tasks");
  revalidatePath("/tasks/recurring");
  return template;
}

export async function updateRecurringTaskTemplate(id: string, data: any) {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.selectedTenantId) throw new Error("Unauthorized");

  // Verify ownership/tenant
  const template = await db.query.recurringTaskTemplate.findFirst({
    where: and(
      eq(recurringTaskTemplate.id, id),
      eq(recurringTaskTemplate.organizationId, user.selectedTenantId)
    )
  });
  if (!template) throw new Error("Unauthorized");

  await db.update(recurringTaskTemplate).set({
    title: data.title,
    description: data.description,
    categoryId: data.categoryId,
    points: data.points,
    assignedToUserId: data.assignedToUserId,
    dueTime: data.dueTime,
    reminderMinutesBefore: data.reminderMinutesBefore,
    updatedAt: new Date().toISOString(),
  }).where(eq(recurringTaskTemplate.id, id));
  
  revalidatePath("/tasks");
  revalidatePath("/tasks/recurring");
}

export async function pauseRecurringTaskTemplate(id: string) {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.selectedTenantId) throw new Error("Unauthorized");

  const template = await db.query.recurringTaskTemplate.findFirst({
    where: and(
      eq(recurringTaskTemplate.id, id),
      eq(recurringTaskTemplate.organizationId, user.selectedTenantId)
    )
  });
  if (!template) throw new Error("Unauthorized");

  await db.update(recurringTaskTemplate).set({
    isActive: false,
    updatedAt: new Date().toISOString(),
  }).where(eq(recurringTaskTemplate.id, id));

  revalidatePath("/tasks/recurring");
}

export async function resumeRecurringTaskTemplate(id: string) {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.selectedTenantId) throw new Error("Unauthorized");

  const template = await db.query.recurringTaskTemplate.findFirst({
    where: and(
      eq(recurringTaskTemplate.id, id),
      eq(recurringTaskTemplate.organizationId, user.selectedTenantId)
    )
  });
  if (!template) throw new Error("Unauthorized");

  await db.update(recurringTaskTemplate).set({
    isActive: true,
    updatedAt: new Date().toISOString(),
  }).where(eq(recurringTaskTemplate.id, id));

  revalidatePath("/tasks/recurring");
}

export async function deleteRecurringTaskTemplate(id: string) {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.selectedTenantId) throw new Error("Unauthorized");

  const template = await db.query.recurringTaskTemplate.findFirst({
    where: and(
      eq(recurringTaskTemplate.id, id),
      eq(recurringTaskTemplate.organizationId, user.selectedTenantId)
    )
  });
  if (!template) throw new Error("Unauthorized");

  await db.delete(recurringTaskTemplate).where(eq(recurringTaskTemplate.id, id));

  revalidatePath("/tasks/recurring");
}

export async function getRecurringTaskTemplates() {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.selectedTenantId) return [];

  const templates = await db.query.recurringTaskTemplate.findMany({
    where: eq(recurringTaskTemplate.organizationId, user.selectedTenantId),
    with: {
      category: true,
      tasks: {
        where: ne(task.status, "DONE"),
        columns: { id: true }
      }
    },
    orderBy: [desc(recurringTaskTemplate.createdAt)]
  });

  return templates.map((t) => ({
    ...t,
    _count: {
      generatedTasks: t.tasks ? t.tasks.length : 0
    },
    humanizedRRule: humanizeRRule(t.rrule)
  }));
}
