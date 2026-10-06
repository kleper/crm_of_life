import { authenticateApiKey, apiError, apiSuccess } from "@/lib/api-auth";
import { sendPushToUser } from "@/lib/push";
import { db } from "@/db";
import { task, subtask, notification } from "@/db/schema";
import { and, eq, not, lt, gte, lte, ilike, or, count } from "drizzle-orm";

export async function GET(request: Request) {
  const authRes = await authenticateApiKey(request);
  if (!authRes.success) return authRes.response;

  const { tenantId } = authRes.context;
  const { searchParams } = new URL(request.url);

  const statusParam = searchParams.get("status");
  const categoryId = searchParams.get("categoryId");
  const assignedTo = searchParams.get("assignedTo");
  const overdueParam = searchParams.get("overdue") === "true";
  const dueDateParam = searchParams.get("dueDate");
  const search = searchParams.get("search")?.trim();

  const limit = Math.min(Math.max(1, parseInt(searchParams.get("limit") || "50", 10)), 100);
  const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10));

  const conditions = [eq(task.tenantId, tenantId)];

  if (statusParam && ["TODO", "IN_PROGRESS", "DONE"].includes(statusParam)) {
    conditions.push(eq(task.status, statusParam as any));
  }

  if (categoryId) {
    conditions.push(eq(task.categoryId, categoryId));
  }

  if (assignedTo) {
    conditions.push(eq(task.assignedTo, assignedTo));
  }

  if (overdueParam) {
    conditions.push(lt(task.dueDate, new Date().toISOString()));
    conditions.push(not(eq(task.status, "DONE")));
  } else if (dueDateParam) {
    const startOfDay = new Date(`${dueDateParam}T00:00:00.000Z`).toISOString();
    const endOfDay = new Date(`${dueDateParam}T23:59:59.999Z`).toISOString();
    conditions.push(gte(task.dueDate, startOfDay), lte(task.dueDate, endOfDay));
  }

  if (search) {
    conditions.push(or(ilike(task.title, `%${search}%`), ilike(task.description, `%${search}%`))!);
  }

  const whereClause = and(...conditions);

  try {
    const [tasksList, totalRes] = await Promise.all([
      db.query.task.findMany({
        where: whereClause,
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
        orderBy: (t, { desc }) => [desc(t.createdAt)],
        limit,
        offset,
      }),
      db.select({ count: count() }).from(task).where(whereClause),
    ]);

    const formattedTasks = tasksList.map((t) => ({
      ...t,
      assignee: t.user_assignedTo,
      creator: t.user_createdByUserId,
    }));

    return apiSuccess({
      tasks: formattedTasks,
      total: totalRes[0]?.count || 0,
      limit,
      offset,
    });
  } catch (error) {
    console.error("Error listing tasks via API:", error);
    return apiError("Error interno al obtener las tareas.", 500);
  }
}

export async function POST(request: Request) {
  const authRes = await authenticateApiKey(request);
  if (!authRes.success) return authRes.response;

  const { tenantId, userId, user } = authRes.context;

  let body: any;
  try {
    body = await request.json();
  } catch {
    return apiError("El cuerpo de la petición debe ser un JSON válido.", 400);
  }

  const { title, description, points, dueDate, dueTime, categoryId, assignedTo, subtasks } = body;

  if (!title || typeof title !== "string" || !title.trim()) {
    return apiError("El campo 'title' es obligatorio.", 400);
  }

  // Validate category if provided
  if (categoryId) {
    const categoryExists = await db.query.category.findFirst({
      where: (c, { and, eq }) => and(eq(c.id, categoryId), eq(c.tenantId, tenantId)),
    });
    if (!categoryExists) {
      return apiError("La categoría especificada no existe en la organización.", 400);
    }
  }

  // Validate assignedTo if provided
  let effectiveAssignedTo = userId;
  if (assignedTo && assignedTo !== userId) {
    const member = await db.query.tenantUser.findFirst({
      where: (tu, { and, eq }) => and(eq(tu.tenantId, tenantId), eq(tu.userId, assignedTo)),
    });

    if (!member) {
      return apiError("El usuario asignado no pertenece a esta organización.", 400);
    }
    effectiveAssignedTo = assignedTo;
  }

  const taskPoints = typeof points === "number" ? Math.max(1, Math.min(100, points)) : 10;
  let parsedDueDate: Date | null = null;
  if (dueDate) {
    parsedDueDate = new Date(dueDate);
    if (isNaN(parsedDueDate.getTime())) {
      return apiError("Formato de fecha 'dueDate' inválido. Usa formato ISO (YYYY-MM-DD).", 400);
    }
  }

  try {
    const subtaskCreateData =
      Array.isArray(subtasks) && subtasks.length > 0
        ? subtasks
            .filter((st) => typeof st === "string" && st.trim().length > 0)
            .map((st: string, idx: number) => ({
              title: st.trim(),
              order: idx,
            }))
        : [];

    const taskId = crypto.randomUUID();
    const now = new Date().toISOString();

    await db.insert(task).values({
      id: taskId,
      title: title.trim(),
      description: description?.trim() || null,
      points: taskPoints,
      dueDate: parsedDueDate ? parsedDueDate.toISOString() : null,
      dueTime: dueTime || null,
      categoryId: categoryId || null,
      assignedTo: effectiveAssignedTo,
      createdByUserId: userId,
      tenantId,
      status: "TODO",
      updatedAt: now,
      createdAt: now,
    });

    if (subtaskCreateData.length > 0) {
      await db.insert(subtask).values(
        subtaskCreateData.map((st: { title: string; order: number }) => ({
          id: crypto.randomUUID(),
          taskId,
          title: st.title,
          order: st.order,
          completed: false,
          createdAt: now,
        }))
      );
    }

    const createdTask = await db.query.task.findFirst({
      where: (t, { eq }) => eq(t.id, taskId),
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
      ...createdTask,
      assignee: createdTask?.user_assignedTo,
      creator: createdTask?.user_createdByUserId,
    };

    // Notify if assigned to another team member
    if (effectiveAssignedTo && effectiveAssignedTo !== userId) {
      try {
        const creatorName = user.name || "Un miembro del equipo";
        await db.insert(notification).values({
          id: crypto.randomUUID(),
          userId: effectiveAssignedTo,
          organizationId: tenantId,
          type: "TASK_DUE_SOON",
          title: "📌 Nueva Tarea Asignada",
          body: `${creatorName} te asignó la tarea: "${title.trim()}".`,
          link: "/tasks",
          read: false,
          createdAt: now,
        });

        await sendPushToUser(effectiveAssignedTo, {
          title: "📌 Nueva Tarea Asignada",
          body: `${creatorName} te asignó: "${title.trim()}".`,
          url: "/tasks",
        });
      } catch (notifErr) {
        console.error("Error dispatching notification for API task assignment:", notifErr);
      }
    }

    return apiSuccess({ task: formattedTask }, 201);
  } catch (error) {
    console.error("Error creating task via API:", error);
    return apiError("Error interno al crear la tarea.", 500);
  }
}
