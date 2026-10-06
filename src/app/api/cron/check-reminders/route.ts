import { db } from "@/db";
import { contact, task, notification } from "@/db/schema";
import { isNotNull, ne, and, gte, lte } from "drizzle-orm";
import { NextResponse } from "next/server";
import { sendPushToUser } from "@/lib/push";

export async function GET(req: Request) {
  try {
    const today = new Date();
    
    // Buscar contactos que necesiten seguimiento
    const contacts = await db.query.contact.findMany({
      where: isNotNull(contact.followUpFrequencyDays)
    });

    for (const c of contacts) {
      if (!c.followUpFrequencyDays) continue;
      
      const lastContactDate = c.lastContactedAt ? new Date(c.lastContactedAt) : new Date(c.createdAt);
      const diffTime = Math.abs(today.getTime() - lastContactDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays >= c.followUpFrequencyDays) {
        if (c.createdByUserId) {
          await sendPushToUser(c.createdByUserId, {
            title: "Recordatorio de Contacto",
            body: `Es hora de contactar a ${c.name}`,
            link: `/contacts/${c.id}`
          });
        }
      }
    }

    // Check Recurring Tasks due today
    const startOfToday = new Date(today);
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(today);
    endOfToday.setHours(23, 59, 59, 999);

    const recurringTasks = await db.query.task.findMany({
      where: and(
        isNotNull(task.recurringTemplateId),
        ne(task.status, "DONE"),
        gte(task.dueDate, startOfToday.toISOString()),
        lte(task.dueDate, endOfToday.toISOString())
      ),
      with: {
        recurringTaskTemplate: true
      }
    });

    for (const t of recurringTasks) {
      if (!t.recurringTaskTemplate || !t.recurringTaskTemplate.reminderMinutesBefore) continue;
      
      const targetUserId = t.assignedTo || t.createdByUserId;
      if (!targetUserId) continue;

      await sendPushToUser(targetUserId, {
        title: "Recordatorio de Rutina",
        body: `Tu tarea recurrente "${t.title}" vence hoy.`,
        link: `/tasks`,
        soundType: "default"
      });

      await db.insert(notification).values({
        id: crypto.randomUUID(),
        userId: targetUserId,
        organizationId: t.tenantId,
        type: "RECURRING_TASK_DUE",
        title: "Recordatorio de Rutina",
        body: `Tu tarea recurrente "${t.title}" vence hoy.`,
        link: `/tasks`,
        createdAt: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      success: true,
      contactsProcessed: contacts.length,
      recurringTasksProcessed: recurringTasks.length
    });
  } catch (error) {
    console.error("Cron check failed", error);
    return NextResponse.json({ error: "Internal Error" }, { status: 500 });
  }
}
