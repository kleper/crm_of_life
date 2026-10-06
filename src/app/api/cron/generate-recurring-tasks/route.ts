import { NextResponse } from "next/server";
import { db } from "@/db";
import { recurringTaskTemplate, task, subtask } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getOccurrencesInRange } from "@/lib/recurrence";

const GENERATION_WINDOW_DAYS = 2;

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const templates = await db.query.recurringTaskTemplate.findMany({
      where: eq(recurringTaskTemplate.isActive, true),
      with: { recurringSubtaskTemplates: true }
    });

    let templatesProcessed = 0;
    let tasksCreated = 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const toDate = new Date(today);
    toDate.setDate(toDate.getDate() + GENERATION_WINDOW_DAYS);
    toDate.setHours(23, 59, 59, 999);

    for (const template of templates) {
      let fromDate = template.lastGeneratedDate ? new Date(template.lastGeneratedDate) : new Date(template.startDate);
      // Start generating from the next day after lastGeneratedDate, or from startDate if never generated
      if (template.lastGeneratedDate) {
        fromDate.setDate(fromDate.getDate() + 1);
        fromDate.setHours(0, 0, 0, 0);
      }

      if (fromDate > toDate) continue;

      const occurrences = getOccurrencesInRange(template, fromDate, toDate);

      for (const occurrenceDate of occurrences) {
        occurrenceDate.setHours(12, 0, 0, 0); // Noon to avoid timezone shift issues on rendering

        const taskId = crypto.randomUUID();
        const now = new Date().toISOString();
        const occurrenceIso = occurrenceDate.toISOString();

        await db.insert(task).values({
          id: taskId,
          title: template.title,
          description: template.description,
          categoryId: template.categoryId,
          points: template.points,
          assignedTo: template.assignedToUserId || template.createdByUserId,
          tenantId: template.organizationId,
          createdByUserId: template.createdByUserId,
          dueDate: occurrenceIso,
          dueTime: template.dueTime,
          status: "TODO",
          recurringTemplateId: template.id,
          recurrenceOccurrenceDate: occurrenceIso,
          createdAt: now,
          updatedAt: now,
        });

        if (template.recurringSubtaskTemplates && template.recurringSubtaskTemplates.length > 0) {
          await db.insert(subtask).values(
            template.recurringSubtaskTemplates.map((st) => ({
              id: crypto.randomUUID(),
              taskId,
              title: st.title,
              order: st.order,
              completed: false,
              createdAt: now,
            }))
          );
        }

        tasksCreated++;
      }

      // Update last generated date to the end of the window (toDate) so we don't regenerate
      await db
        .update(recurringTaskTemplate)
        .set({
          lastGeneratedDate: toDate.toISOString(),
          updatedAt: new Date().toISOString(),
        })
        .where(eq(recurringTaskTemplate.id, template.id));

      templatesProcessed++;
    }

    return NextResponse.json({ success: true, templatesProcessed, tasksCreated });
  } catch (error: any) {
    console.error("Error generating recurring tasks:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
