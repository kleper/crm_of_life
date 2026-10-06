import { NextResponse } from "next/server";
import { db } from "@/db";
import { tenant, task, notification } from "@/db/schema";
import { eq, and, ne, isNotNull, isNull, gte, lte } from "drizzle-orm";
import { sendPushToUser } from "@/lib/push";

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const tenants = await db.query.tenant.findMany();
    let notificationsSent = 0;

    for (const t of tenants) {
      const now = new Date();
      const localTimeString = now.toLocaleString("en-US", { timeZone: t.timezone, hour12: false, hour: '2-digit', minute: '2-digit' });
      const localDateString = now.toLocaleString("sv-SE", { timeZone: t.timezone }).split(' ')[0]; // YYYY-MM-DD
      
      const in15Mins = new Date(now.getTime() + 15 * 60000);
      
      const localDateStart = new Date(`${localDateString}T00:00:00Z`);
      const localDateEnd = new Date(`${localDateString}T23:59:59.999Z`);

      const tasks = await db.query.task.findMany({
        where: and(
          eq(task.tenantId, t.id),
          ne(task.status, "DONE"),
          isNotNull(task.dueTime),
          isNull(task.dueTimeReminderSentAt),
          gte(task.dueDate, localDateStart.toISOString()),
          lte(task.dueDate, localDateEnd.toISOString())
        )
      });

      for (const singleTask of tasks) {
        if (!singleTask.dueTime) continue;
        
        const [taskHH, taskMM] = singleTask.dueTime.split(":").map(Number);
        const taskTotalMins = taskHH * 60 + taskMM;
        
        const [nowHH, nowMM] = localTimeString.split(":").map(Number);
        const nowTotalMins = nowHH * 60 + nowMM;
        
        const diffMins = taskTotalMins - nowTotalMins;
        
        if (diffMins >= 0 && diffMins <= 15) {
          const targetUserId = singleTask.assignedTo;
          if (targetUserId) {
            try {
              await sendPushToUser(targetUserId, {
                title: "Recordatorio de Tarea",
                body: `La tarea "${singleTask.title}" vence en menos de 1 hora.`,
                link: `/tasks`,
                soundType: "default"
              });
            } catch (e) {
              console.error("Push failed for user", targetUserId, e);
            }
            
            await db.insert(notification).values({
              id: crypto.randomUUID(),
              userId: targetUserId,
              organizationId: t.id,
              type: "TASK_DUE_SOON",
              title: `Vence pronto: ${singleTask.title}`,
              body: `A las ${singleTask.dueTime}`,
              link: "/tasks",
              createdAt: new Date().toISOString(),
            });
          }

          await db
            .update(task)
            .set({ dueTimeReminderSentAt: new Date().toISOString() })
            .where(eq(task.id, singleTask.id));
          
          notificationsSent++;
        }
      }
    }

    return NextResponse.json({ success: true, notificationsSent });
  } catch (error: any) {
    console.error("Error checking time-based reminders:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
