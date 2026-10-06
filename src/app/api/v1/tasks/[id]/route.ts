import { authenticateApiKey, apiError, apiSuccess } from "@/lib/api-auth";
import { calculateLevel } from "@/lib/gamification";
import { sendPushToUser } from "@/lib/push";
import { db } from "@/db";
import { task, userStats, notification } from "@/db/schema";
import { and, eq } from "drizzle-orm";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, { params }: RouteContext) {
  const authRes = await authenticateApiKey(request);
  if (!authRes.success) return authRes.response;

  const { tenantId } = authRes.context;
  const { id } = await params;

  try {
    const foundTask = await db.query.task.findFirst({
      where: (t, { and, eq }) => and(eq(t.id, id), eq(t.tenantId, tenantId)),
      with: {
        category: true,
        user_assignedTo: {
          columns: { id: true, name: true, email: true, image: true },
        },
        user_createdByUserId: {
          columns: { id: true, name: true, email: true },
        },
        taskCollaborators: {
          with: {
            user: { columns: { id: true, name: true, email: true, image: true } },
          },
        },
        subtasks: {
          orderBy: (st, { asc }) => [asc(st.order)],
        },
      },
    });

    if (!foundTask) {
      return apiError("Tarea no encontrada en la organización.", 404);
    }

    const formattedTask = {
      ...foundTask,
      assignee: foundTask.user_assignedTo,
      creator: foundTask.user_createdByUserId,
      collaborators: foundTask.taskCollaborators,
    };

    return apiSuccess({ task: formattedTask });
  } catch (error) {
    console.error("Error retrieving task via API:", error);
    return apiError("Error interno al obtener la tarea.", 500);
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const authRes = await authenticateApiKey(request);
  if (!authRes.success) return authRes.response;

  const { tenantId, userId, user } = authRes.context;
  const { id } = await params;

  let body: any;
  try {
    body = await request.json();
  } catch {
    return apiError("El cuerpo de la petición debe ser un JSON válido.", 400);
  }

  try {
    const existingTask = await db.query.task.findFirst({
      where: (t, { and, eq }) => and(eq(t.id, id), eq(t.tenantId, tenantId)),
    });

    if (!existingTask) {
      return apiError("Tarea no encontrada en la organización.", 404);
    }

    const {
      title,
      description,
      points,
      dueDate,
      dueTime,
      categoryId,
      assignedTo,
      status,
    } = body;

    const updateData: any = {
      updatedAt: new Date().toISOString(),
    };

    if (title !== undefined) {
      if (typeof title !== "string" || !title.trim()) {
        return apiError("El título no puede estar vacío.", 400);
      }
      updateData.title = title.trim();
    }

    if (description !== undefined) {
      updateData.description = description ? String(description).trim() : null;
    }

    if (points !== undefined) {
      if (typeof points !== "number" || points < 1 || points > 100) {
        return apiError("Los puntos deben ser un número entre 1 y 100.", 400);
      }
      updateData.points = points;
    }

    if (dueDate !== undefined) {
      if (dueDate === null || dueDate === "") {
        updateData.dueDate = null;
      } else {
        const d = new Date(dueDate);
        if (isNaN(d.getTime())) {
          return apiError("Formato de fecha 'dueDate' inválido.", 400);
        }
        updateData.dueDate = d.toISOString();
      }
    }

    if (dueTime !== undefined) {
      updateData.dueTime = dueTime || null;
    }

    if (categoryId !== undefined) {
      if (categoryId) {
        const cat = await db.query.category.findFirst({
          where: (c, { and, eq }) => and(eq(c.id, categoryId), eq(c.tenantId, tenantId)),
        });
        if (!cat) {
          return apiError("La categoría especificada no existe en la organización.", 400);
        }
        updateData.categoryId = categoryId;
      } else {
        updateData.categoryId = null;
      }
    }

    let reassigned = false;
    if (assignedTo !== undefined) {
      if (assignedTo) {
        const member = await db.query.tenantUser.findFirst({
          where: (tu, { and, eq }) => and(eq(tu.tenantId, tenantId), eq(tu.userId, assignedTo)),
        });
        if (!member) {
          return apiError("El usuario asignado no pertenece a la organización.", 400);
        }
        updateData.assignedTo = assignedTo;
        if (assignedTo !== existingTask.assignedTo && assignedTo !== userId) {
          reassigned = true;
        }
      } else {
        updateData.assignedTo = null;
      }
    }

    let gamificationResult: any = null;

    if (status !== undefined) {
      if (!["TODO", "IN_PROGRESS", "DONE"].includes(status)) {
        return apiError("Estado inválido. Opciones: TODO, IN_PROGRESS, DONE.", 400);
      }
      updateData.status = status;

      // When marking as DONE
      if (status === "DONE" && existingTask.status !== "DONE") {
        updateData.completedAt = new Date().toISOString();

        // Award gamification points to the assignee or the actor
        const targetUserId = existingTask.assignedTo || userId;
        try {
          let currentStats = await db.query.userStats.findFirst({
            where: (s, { and, eq }) => and(eq(s.userId, targetUserId), eq(s.tenantId, tenantId)),
          });

          if (!currentStats) {
            const [createdStats] = await db
              .insert(userStats)
              .values({
                id: crypto.randomUUID(),
                userId: targetUserId,
                tenantId,
                totalPoints: 0,
                currentLevel: 1,
                currentStreak: 0,
                collaborationPoints: 0,
              })
              .returning();
            currentStats = createdStats;
          }

          const pointsToAdd = updateData.points || existingTask.points;
          const prevTotal = currentStats.totalPoints;
          const newTotal = prevTotal + pointsToAdd;
          const prevLevel = currentStats.currentLevel;
          const newLevel = calculateLevel(newTotal);

          // Update streak
          const today = new Date();
          let newStreak = currentStats.currentStreak;
          if (currentStats.lastCompletionDate) {
            const last = new Date(currentStats.lastCompletionDate);
            const diffDays = Math.floor((today.getTime() - last.getTime()) / (1000 * 3600 * 24));
            if (diffDays === 1) {
              newStreak += 1;
            } else if (diffDays > 1) {
              newStreak = 1;
            }
          } else {
            newStreak = 1;
          }

          await db
            .update(userStats)
            .set({
              totalPoints: newTotal,
              currentLevel: newLevel,
              currentStreak: newStreak,
              lastCompletionDate: today.toISOString(),
            })
            .where(eq(userStats.id, currentStats.id));

          gamificationResult = {
            pointsEarned: pointsToAdd,
            previousLevel: prevLevel,
            currentLevel: newLevel,
            leveledUp: newLevel > prevLevel,
            streak: newStreak,
          };
        } catch (gError) {
          console.error("Error updating gamification in API:", gError);
        }
      } else if (status !== "DONE" && existingTask.status === "DONE") {
        updateData.completedAt = null;
      }
    }

    await db.update(task).set(updateData).where(eq(task.id, id));

    const updatedTask = await db.query.task.findFirst({
      where: (t, { eq }) => eq(t.id, id),
      with: {
        category: true,
        user_assignedTo: {
          columns: { id: true, name: true, email: true, image: true },
        },
        user_createdByUserId: {
          columns: { id: true, name: true, email: true },
        },
        subtasks: {
          orderBy: (st, { asc }) => [asc(st.order)],
        },
      },
    });

    const formattedTask = {
      ...updatedTask,
      assignee: updatedTask?.user_assignedTo,
      creator: updatedTask?.user_createdByUserId,
    };

    // Notify if reassigned
    if (reassigned && updateData.assignedTo) {
      try {
        const creatorName = user.name || "Un miembro del equipo";
        await db.insert(notification).values({
          id: crypto.randomUUID(),
          userId: updateData.assignedTo,
          organizationId: tenantId,
          type: "TASK_DUE_SOON",
          title: "📌 Nueva Tarea Asignada",
          body: `${creatorName} te asignó la tarea: "${formattedTask.title}".`,
          link: "/tasks",
          read: false,
          createdAt: new Date().toISOString(),
        });

        await sendPushToUser(updateData.assignedTo, {
          title: "📌 Nueva Tarea Asignada",
          body: `${creatorName} te asignó: "${formattedTask.title}".`,
          url: "/tasks",
        });
      } catch (err) {
        console.error("Error notifying task reassignment via API:", err);
      }
    }

    return apiSuccess({
      task: formattedTask,
      ...(gamificationResult ? { gamification: gamificationResult } : {}),
    });
  } catch (error) {
    console.error("Error updating task via API:", error);
    return apiError("Error interno al actualizar la tarea.", 500);
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const authRes = await authenticateApiKey(request);
  if (!authRes.success) return authRes.response;

  const { tenantId } = authRes.context;
  const { id } = await params;

  try {
    const existing = await db.query.task.findFirst({
      where: (t, { and, eq }) => and(eq(t.id, id), eq(t.tenantId, tenantId)),
    });

    if (!existing) {
      return apiError("Tarea no encontrada en la organización.", 404);
    }

    await db.delete(task).where(and(eq(task.id, id), eq(task.tenantId, tenantId)));

    return apiSuccess({
      success: true,
      message: "Tarea eliminada exitosamente.",
    });
  } catch (error) {
    console.error("Error deleting task via API:", error);
    return apiError("Error interno al eliminar la tarea.", 500);
  }
}
