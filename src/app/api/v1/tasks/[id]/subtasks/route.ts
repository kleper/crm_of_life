import { authenticateApiKey, apiError, apiSuccess } from "@/lib/api-auth";
import { db } from "@/db";
import { subtask } from "@/db/schema";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, { params }: RouteContext) {
  const authRes = await authenticateApiKey(request);
  if (!authRes.success) return authRes.response;

  const { tenantId } = authRes.context;
  const { id } = await params;

  try {
    const foundTask = await db.query.task.findFirst({
      where: (t, { and, eq }) => and(eq(t.id, id), eq(t.tenantId, tenantId)),
      with: { subtasks: true },
    });

    if (!foundTask) {
      return apiError("Tarea no encontrada en la organización.", 404);
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return apiError("El cuerpo de la petición debe ser un JSON válido.", 400);
    }

    const { title, dueDate } = body;

    if (!title || typeof title !== "string" || !title.trim()) {
      return apiError("El campo 'title' de la subtarea es obligatorio.", 400);
    }

    let parsedDueDate: Date | null = null;
    if (dueDate) {
      parsedDueDate = new Date(dueDate);
      if (isNaN(parsedDueDate.getTime())) {
        return apiError("Formato de fecha 'dueDate' inválido.", 400);
      }
    }

    const subtaskId = crypto.randomUUID();
    const now = new Date().toISOString();

    const [createdSubtask] = await db
      .insert(subtask)
      .values({
        id: subtaskId,
        taskId: id,
        title: title.trim(),
        dueDate: parsedDueDate ? parsedDueDate.toISOString() : null,
        order: (foundTask.subtasks || []).length,
        completed: false,
        createdAt: now,
      })
      .returning();

    return apiSuccess({ subtask: createdSubtask }, 201);
  } catch (error) {
    console.error("Error creating subtask via API:", error);
    return apiError("Error interno al crear la subtarea.", 500);
  }
}
