"use server";

import { db } from "@/db";
import { task } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function getTaskCollaborationSummary(taskId: string) {
  const foundTask = await db.query.task.findFirst({
    where: eq(task.id, taskId),
    with: {
      taskCollaborators: {
        with: { user: true }
      },
      subtasks: true
    }
  });

  if (!foundTask) return [];

  const subtasks = foundTask.subtasks || [];
  const completedSubtasksCount = subtasks.filter(s => s.completed).length;

  const summary = (foundTask.taskCollaborators || []).map(collab => {
    const userId = collab.userId;
    const assignedCount = subtasks.filter(s => s.assignedToUserId === userId).length;
    const completedCount = subtasks.filter(s => s.completedByUserId === userId).length;
    
    let percentage = 0;
    if (completedSubtasksCount > 0) {
      percentage = Math.round((completedCount / completedSubtasksCount) * 100);
    }

    return {
      userId,
      name: collab.user?.name || "Usuario",
      image: collab.user?.image || null,
      assignedCount,
      completedCount,
      percentage
    };
  });

  return summary;
}

