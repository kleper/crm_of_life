"use server"

import { auth } from "@/auth"
import { db } from "@/db"
import {
  task,
  subtask,
  taskCollaborator,
  user,
  tenantUser,
  userStats,
  achievement,
  userAchievement,
  notification,
  category,
  TaskStatus
} from "@/db/schema"
import { eq, and, or, inArray, notInArray, sql, desc } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { calculateLevel, awardCollaborationPoints } from "@/lib/gamification"
import { sendPushToUser } from "@/lib/push"

export async function getTasksForCurrentUser() {
  const session = await auth()
  
  if (!session?.user) {
    throw new Error("Unauthorized")
  }

  const currentTenantId = (session.user as any).selectedTenantId
  const userId = session.user.id as string

  if (!currentTenantId) {
    return []
  }

  // Show tasks relevant to the current user:
  // - Assigned to them
  // - Created by them
  // - They are a collaborator on
  const collabRows = await db
    .select({ taskId: taskCollaborator.taskId })
    .from(taskCollaborator)
    .where(eq(taskCollaborator.userId, userId));
  const collabTaskIds = collabRows.map((r) => r.taskId);

  const userCondition = collabTaskIds.length > 0
    ? or(
        eq(task.assignedTo, userId),
        eq(task.createdByUserId, userId),
        inArray(task.id, collabTaskIds)
      )
    : or(
        eq(task.assignedTo, userId),
        eq(task.createdByUserId, userId)
      );

  const tasks = await db.query.task.findMany({
    where: and(eq(task.tenantId, currentTenantId), userCondition),
    with: {
      category: true,
      user_assignedTo: {
        columns: { id: true, name: true, image: true }
      },
      taskCollaborators: {
        with: { user: { columns: { id: true, name: true, image: true } } }
      },
      subtasks: {
        orderBy: (s, { asc }) => [asc(s.createdAt)]
      }
    },
    orderBy: [desc(task.createdAt)]
  });

  return tasks.map((t) => ({
    ...t,
    assignee: t.user_assignedTo,
    collaborators: (t.taskCollaborators || []).map((tc) => ({
      ...tc,
      user: tc.user
    })),
    subtasks: t.subtasks || []
  }));
}

export async function getCategories() {
  const session = await auth()
  if (!session?.user) return []
  const currentTenantId = (session.user as any).selectedTenantId
  if (!currentTenantId) return []

  return await db.query.category.findMany({
    where: eq(category.tenantId, currentTenantId)
  });
}

export async function createTask(formData: FormData) {
  const session = await auth()
  
  if (!session?.user) {
    throw new Error("Unauthorized")
  }

  const currentTenantId = (session.user as any).selectedTenantId
  const userId = session.user.id as string

  if (!currentTenantId) {
    throw new Error("No organization selected")
  }

  const title = formData.get("title") as string
  const description = formData.get("description") as string
  const points = parseInt(formData.get("points") as string) || 10
  const categoryId = formData.get("categoryId") as string
  const dueDateStr = formData.get("dueDate") as string
  const dueTime = formData.get("dueTime") as string
  const assignedToRaw = formData.get("assignedTo") as string

  if (!title) {
    throw new Error("Title is required")
  }

  let assignedTo = userId
  if (assignedToRaw && assignedToRaw !== userId) {
    const targetMember = await db.query.tenantUser.findFirst({
      where: and(
        eq(tenantUser.tenantId, currentTenantId),
        eq(tenantUser.userId, assignedToRaw)
      )
    });
    if (targetMember) {
      assignedTo = assignedToRaw
    }
  }

  const taskId = crypto.randomUUID();
  const now = new Date().toISOString();

  const [newTask] = await db.insert(task).values({
    id: taskId,
    title,
    description: description || null,
    points,
    status: "TODO",
    tenantId: currentTenantId,
    createdByUserId: userId,
    assignedTo,
    categoryId: categoryId || null,
    dueDate: dueDateStr ? new Date(dueDateStr).toISOString() : null,
    dueTime: dueTime || null,
    createdAt: now,
    updatedAt: now,
  }).returning();

  // Enviar Notificación Push e In-App si se asigna a otro usuario
  if (newTask.assignedTo && newTask.assignedTo !== userId) {
    const creator = await db.query.user.findFirst({
      where: eq(user.id, userId),
      columns: { name: true }
    });
    const creatorName = creator?.name || "Un compañero";

    await db.insert(notification).values({
      id: crypto.randomUUID(),
      userId: newTask.assignedTo,
      organizationId: currentTenantId,
      type: "TASK_DUE_SOON",
      title: "📌 Nueva Tarea Asignada",
      body: `${creatorName} te asignó: ${newTask.title}`,
      link: "/tasks",
      createdAt: now,
    }).catch(console.error);

    await sendPushToUser(newTask.assignedTo, {
      title: "📌 Nueva Tarea Asignada", 
      body: `${creatorName} te asignó: ${newTask.title}`, 
      link: "/tasks",
      soundType: "default"
    }).catch(console.error);
  }

  revalidatePath("/tasks")
  revalidatePath("/dashboard")
}

// Result interface for UI toast
export type GamificationResult = {
  unlockedAchievements: Array<{title: string, icon: string}>,
  levelUp: boolean,
  newLevel: number,
  pointsEarned: number
}

export async function updateTaskStatus(taskId: string, newStatus: TaskStatus): Promise<GamificationResult | null> {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")

  const currentTenantId = (session.user as any).selectedTenantId
  const userId = session.user.id as string

  if (!currentTenantId) throw new Error("No organization selected")

  // Find task to ensure it belongs to the tenant
  const foundTask = await db.query.task.findFirst({
    where: and(eq(task.id, taskId), eq(task.tenantId, currentTenantId))
  });

  if (!foundTask) {
    throw new Error("Task not found or unauthorized")
  }

  const isTransitioningToDone = newStatus === "DONE" && foundTask.status !== "DONE"
  const isTransitioningFromDone = foundTask.status === "DONE" && newStatus !== "DONE"

  const now = new Date().toISOString();

  // Update task
  await db.update(task).set({
    status: newStatus,
    completedAt: newStatus === "DONE" ? now : null,
    updatedAt: now,
  }).where(eq(task.id, taskId));

  let result: GamificationResult | null = null;

  if (isTransitioningToDone || isTransitioningFromDone) {
    // Get user stats
    let userStatsRecord = await db.query.userStats.findFirst({
      where: and(eq(userStats.userId, userId), eq(userStats.tenantId, currentTenantId))
    });

    if (!userStatsRecord) {
      const [newStats] = await db.insert(userStats).values({
        id: crypto.randomUUID(),
        userId,
        tenantId: currentTenantId,
      }).returning();
      userStatsRecord = newStats;
    }

    let newPoints = userStatsRecord.totalPoints;
    let newLevel = userStatsRecord.currentLevel;
    let newStreak = userStatsRecord.currentStreak;
    let longestStreak = userStatsRecord.longestStreak;
    let lastCompletionDate: string | null = userStatsRecord.lastCompletionDate;
    let levelUp = false;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (isTransitioningToDone) {
      newPoints += foundTask.points;
      
      const calcLevel = calculateLevel(newPoints);
      if (calcLevel > newLevel) {
        newLevel = calcLevel;
        levelUp = true;
      }

      // Streak logic
      if (lastCompletionDate) {
        const lastDate = new Date(lastCompletionDate);
        lastDate.setHours(0, 0, 0, 0);
        
        const diffTime = Math.abs(today.getTime() - lastDate.getTime());
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 

        if (diffDays === 1) {
          // completed yesterday
          newStreak += 1;
        } else if (diffDays > 1) {
          // missed a day
          newStreak = 1;
        }
        // if diffDays === 0, already completed a task today, streak remains same
      } else {
        newStreak = 1;
      }
      
      lastCompletionDate = new Date().toISOString();
      if (newStreak > longestStreak) {
        longestStreak = newStreak;
      }

    } else if (isTransitioningFromDone) {
      // Revert points, but do not touch streak logic (too complex to revert reliably)
      newPoints = Math.max(0, newPoints - foundTask.points);
      newLevel = calculateLevel(newPoints);
    }

    // Save stats
    await db.update(userStats).set({
      totalPoints: newPoints,
      currentLevel: newLevel,
      currentStreak: newStreak,
      longestStreak,
      lastCompletionDate,
    }).where(eq(userStats.id, userStatsRecord.id));

    // Check Achievements if transitioning to DONE
    const unlockedAchievementsList: Array<{title: string, icon: string}> = [];
    if (isTransitioningToDone) {
      // Fetch all achievements
      const allAchievements = await db.query.achievement.findMany();
      
      // Fetch user's unlocked achievements for this tenant
      const unlocked = await db.query.userAchievement.findMany({
        where: and(eq(userAchievement.userId, userId), eq(userAchievement.tenantId, currentTenantId))
      });
      const unlockedIds = new Set(unlocked.map((u) => u.achievementId));

      // Determine total completed tasks
      const [{ count: totalTasks }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(task)
        .where(
          and(
            eq(task.tenantId, currentTenantId),
            eq(task.createdByUserId, userId),
            eq(task.status, "DONE")
          )
        );

      for (const ach of allAchievements) {
        if (unlockedIds.has(ach.id)) continue;

        let thresholdMet = false;
        if (ach.thresholdType === "TOTAL_TASKS" && totalTasks >= ach.thresholdValue) thresholdMet = true;
        if (ach.thresholdType === "TOTAL_POINTS" && newPoints >= ach.thresholdValue) thresholdMet = true;
        if (ach.thresholdType === "STREAK_DAYS" && newStreak >= ach.thresholdValue) thresholdMet = true;

        if (thresholdMet) {
          await db.insert(userAchievement).values({
            id: crypto.randomUUID(),
            userId,
            tenantId: currentTenantId,
            achievementId: ach.id,
            unlockedAt: now,
          });
          unlockedAchievementsList.push({ title: ach.title, icon: ach.icon });
        }
      }
    }

    if (isTransitioningToDone) {
      result = {
        unlockedAchievements: unlockedAchievementsList,
        levelUp,
        newLevel,
        pointsEarned: foundTask.points
      };
    }
  }

  revalidatePath("/tasks")
  revalidatePath("/dashboard")

  return result;
}

export async function deleteTask(taskId: string) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")

  const currentTenantId = (session.user as any).selectedTenantId
  if (!currentTenantId) throw new Error("No organization selected")

  const foundTask = await db.query.task.findFirst({
    where: and(eq(task.id, taskId), eq(task.tenantId, currentTenantId))
  });
  if (!foundTask) {
    throw new Error("Task not found or unauthorized")
  }

  await db.delete(task).where(eq(task.id, taskId));

  revalidatePath("/tasks")
  revalidatePath("/dashboard")
}

export async function getUserStats() {
  const session = await auth()
  if (!session?.user) return null

  const currentTenantId = (session.user as any).selectedTenantId
  if (!currentTenantId) return null

  const userId = session.user.id as string

  let stats = await db.query.userStats.findFirst({
    where: and(eq(userStats.userId, userId), eq(userStats.tenantId, currentTenantId))
  });

  // Ensure default stats
  if (!stats) {
    const [newStats] = await db.insert(userStats).values({
      id: crypto.randomUUID(),
      userId,
      tenantId: currentTenantId,
    }).returning();
    stats = newStats;
  }

  return stats;
}

export async function updateTask(taskId: string, data: { title?: string; description?: string; categoryId?: string; points?: number; dueDate?: string; dueTime?: string; status?: TaskStatus; assignedTo?: string }) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")

  const currentTenantId = (session.user as any).selectedTenantId
  const currentUserId = session.user.id as string
  if (!currentTenantId) throw new Error("No organization selected")

  const foundTask = await db.query.task.findFirst({
    where: and(eq(task.id, taskId), eq(task.tenantId, currentTenantId))
  });
  if (!foundTask) {
    throw new Error("Task not found or unauthorized")
  }

  // Si cambia el estado a DONE o vuelve de DONE, usamos updateTaskStatus para aprovechar la gamificación
  if (data.status && data.status !== foundTask.status) {
    await updateTaskStatus(taskId, data.status);
    delete data.status; // Remove it so we don't double update, or just continue updating the rest
  }

  // Update rest of fields
  const updateData: any = { ...data };
  if (updateData.dueDate) {
    updateData.dueDate = new Date(updateData.dueDate).toISOString();
  }
  if (updateData.categoryId === "") {
    updateData.categoryId = null;
  }

  // Si cambia el usuario asignado
  if (data.assignedTo && data.assignedTo !== foundTask.assignedTo) {
    const targetMember = await db.query.tenantUser.findFirst({
      where: and(
        eq(tenantUser.tenantId, currentTenantId),
        eq(tenantUser.userId, data.assignedTo)
      )
    });

    if (targetMember) {
      if (data.assignedTo !== currentUserId) {
        const actor = await db.query.user.findFirst({
          where: eq(user.id, currentUserId),
          columns: { name: true }
        });
        const actorName = actor?.name || "Un compañero";

        await db.insert(notification).values({
          id: crypto.randomUUID(),
          userId: data.assignedTo,
          organizationId: currentTenantId,
          type: "TASK_DUE_SOON",
          title: "📌 Nueva Tarea Asignada",
          body: `${actorName} te asignó: ${data.title || foundTask.title}`,
          link: "/tasks",
          createdAt: new Date().toISOString(),
        }).catch(console.error);

        await sendPushToUser(data.assignedTo, {
          title: "📌 Nueva Tarea Asignada",
          body: `${actorName} te asignó: ${data.title || foundTask.title}`,
          link: "/tasks",
          soundType: "default"
        }).catch(console.error);
      }
    } else {
      delete updateData.assignedTo;
    }
  }

  if (Object.keys(updateData).length > 0) {
    updateData.updatedAt = new Date().toISOString();
    await db.update(task).set(updateData).where(eq(task.id, taskId));
  }

  revalidatePath("/tasks")
  revalidatePath("/dashboard")
}

export async function addSubtask(taskId: string, title: string, dueDate?: string | null) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")

  const currentTenantId = (session.user as any).selectedTenantId
  if (!currentTenantId) throw new Error("No organization selected")

  const foundTask = await db.query.task.findFirst({
    where: and(eq(task.id, taskId), eq(task.tenantId, currentTenantId)),
    with: { subtasks: true }
  });
  if (!foundTask) {
    throw new Error("Task not found or unauthorized")
  }

  const order = foundTask.subtasks?.length || 0;
  await db.insert(subtask).values({
    id: crypto.randomUUID(),
    taskId,
    title,
    order,
    dueDate: dueDate ? new Date(dueDate).toISOString() : null,
    createdAt: new Date().toISOString(),
  });

  revalidatePath("/tasks")
}

export async function updateSubtaskDueDate(subtaskId: string, dueDate: string | null) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")

  const currentTenantId = (session.user as any).selectedTenantId
  const foundSubtask = await db.query.subtask.findFirst({
    where: eq(subtask.id, subtaskId),
    with: { task: true }
  });
  
  if (!foundSubtask || foundSubtask.task?.tenantId !== currentTenantId) {
    throw new Error("Subtask not found or unauthorized")
  }

  await db.update(subtask).set({
    dueDate: dueDate ? new Date(dueDate).toISOString() : null
  }).where(eq(subtask.id, subtaskId));

  revalidatePath("/tasks")
}

export async function toggleSubtask(subtaskId: string) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")

  const currentTenantId = (session.user as any).selectedTenantId
  const currentUserId = session.user.id as string

  const foundSubtask = await db.query.subtask.findFirst({
    where: eq(subtask.id, subtaskId),
    with: { task: true }
  });
  
  if (!foundSubtask || foundSubtask.task?.tenantId !== currentTenantId) {
    throw new Error("Subtask not found or unauthorized")
  }

  const newStatus = !foundSubtask.completed;

  // Reparto de puntos: Bono de colaboración de 2 puntos
  if (newStatus && !foundSubtask.completed) {
    await awardCollaborationPoints(currentUserId, currentTenantId, 2);
  } else if (!newStatus && foundSubtask.completed && foundSubtask.completedByUserId) {
    await awardCollaborationPoints(foundSubtask.completedByUserId, currentTenantId, -2);
  }

  await db.update(subtask).set({
    completed: newStatus,
    completedAt: newStatus ? new Date().toISOString() : null,
    completedByUserId: newStatus ? currentUserId : null
  }).where(eq(subtask.id, subtaskId));

  revalidatePath("/tasks")
}

export async function assignTaskCollaborators(taskId: string, userIds: string[]) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")

  const currentTenantId = (session.user as any).selectedTenantId
  const currentUserId = session.user.id as string

  const foundTask = await db.query.task.findFirst({
    where: and(eq(task.id, taskId), eq(task.tenantId, currentTenantId))
  });
  if (!foundTask) {
    throw new Error("Task not found or unauthorized")
  }

  const tenantUserRow = await db.query.tenantUser.findFirst({
    where: and(
      eq(tenantUser.tenantId, currentTenantId),
      eq(tenantUser.userId, currentUserId)
    )
  });
  const isTenantAdmin = tenantUserRow?.role === "TENANT_ADMIN" || (session.user as any).isSuperAdmin;
  const isOwner = foundTask.createdByUserId === currentUserId || foundTask.assignedTo === currentUserId;

  if (!isTenantAdmin && !isOwner) {
    throw new Error("No tienes permisos para modificar los colaboradores de esta tarea");
  }

  const validUsers = userIds.length > 0
    ? await db.query.tenantUser.findMany({
        where: and(
          eq(tenantUser.tenantId, currentTenantId),
          inArray(tenantUser.userId, userIds)
        )
      })
    : [];

  if (validUsers.length !== userIds.length) {
    throw new Error("Algunos usuarios no pertenecen a la organización actual");
  }

  if (userIds.length === 0) {
    await db.delete(taskCollaborator).where(eq(taskCollaborator.taskId, taskId));
  } else {
    await db.delete(taskCollaborator).where(
      and(
        eq(taskCollaborator.taskId, taskId),
        notInArray(taskCollaborator.userId, userIds)
      )
    );
  }

  const existingCollaborators = await db.query.taskCollaborator.findMany({
    where: eq(taskCollaborator.taskId, taskId)
  });
  const existingIds = existingCollaborators.map((c) => c.userId);

  const toAdd = userIds.filter((id) => !existingIds.includes(id));

  if (toAdd.length > 0) {
    const now = new Date().toISOString();
    await db.insert(taskCollaborator).values(
      toAdd.map((userId) => ({
        id: crypto.randomUUID(),
        taskId,
        userId,
        addedAt: now,
      }))
    );

    const actor = await db.query.user.findFirst({
      where: eq(user.id, currentUserId),
      columns: { name: true }
    });
    const actorName = actor?.name || "Un compañero";

    for (const newUserId of toAdd) {
      if (newUserId !== currentUserId) {
        await db.insert(notification).values({
          id: crypto.randomUUID(),
          userId: newUserId,
          organizationId: currentTenantId,
          type: "TASK_DUE_SOON",
          title: "👥 Asignado como Colaborador",
          body: `${actorName} te añadió como colaborador en: ${foundTask.title}`,
          link: "/tasks",
          createdAt: now,
        }).catch(console.error);

        await sendPushToUser(newUserId, {
          title: "👥 Asignado como Colaborador",
          body: `${actorName} te añadió como colaborador en: ${foundTask.title}`,
          link: "/tasks",
          soundType: "default"
        }).catch(console.error);
      }
    }
  }

  revalidatePath("/tasks");
  revalidatePath("/dashboard");
}

export async function assignSubtask(subtaskId: string, userId: string | null) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")

  const currentTenantId = (session.user as any).selectedTenantId
  const foundSubtask = await db.query.subtask.findFirst({
    where: eq(subtask.id, subtaskId),
    with: { task: true }
  });
  
  if (!foundSubtask || foundSubtask.task?.tenantId !== currentTenantId) {
    throw new Error("Subtask not found or unauthorized")
  }

  if (userId) {
    const isCollaborator = await db.query.taskCollaborator.findFirst({
      where: and(
        eq(taskCollaborator.taskId, foundSubtask.taskId),
        eq(taskCollaborator.userId, userId)
      )
    });
    if (!isCollaborator && foundSubtask.task?.assignedTo !== userId) {
      throw new Error("El usuario debe ser colaborador de la tarea");
    }
  }

  await db.update(subtask).set({
    assignedToUserId: userId
  }).where(eq(subtask.id, subtaskId));

  revalidatePath("/tasks");
}

export async function deleteSubtask(subtaskId: string) {
  const session = await auth()
  if (!session?.user) throw new Error("Unauthorized")

  const currentTenantId = (session.user as any).selectedTenantId
  const foundSubtask = await db.query.subtask.findFirst({
    where: eq(subtask.id, subtaskId),
    with: { task: true }
  });
  
  if (!foundSubtask || foundSubtask.task?.tenantId !== currentTenantId) {
    throw new Error("Subtask not found or unauthorized")
  }

  await db.delete(subtask).where(eq(subtask.id, subtaskId));

  revalidatePath("/tasks")
}
