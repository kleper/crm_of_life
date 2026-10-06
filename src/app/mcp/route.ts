import { authenticateApiKey } from "@/lib/api-auth";
import { db } from "@/db";
import { task, category, tenantUser, userStats, TaskStatus } from "@/db/schema";
import { eq, and, ne, lt, gte, or, ilike, desc, asc, sql } from "drizzle-orm";
import { NextResponse } from "next/server";

const READONLY_TOOLS = [
  {
    name: "list_tasks",
    description:
      "Lista tareas de la organización activa con filtros opcionales por estado, búsqueda de texto, categoría o solo tareas vencidas.",
    inputSchema: {
      type: "object",
      properties: {
        status: {
          type: "string",
          enum: ["TODO", "IN_PROGRESS", "DONE"],
          description: "Filtrar por estado de la tarea",
        },
        search: {
          type: "string",
          description: "Búsqueda en título o descripción",
        },
        categoryId: {
          type: "string",
          description: "ID de la categoría",
        },
        overdueOnly: {
          type: "boolean",
          description: "Si es true, solo devuelve tareas pendientes que ya vencieron",
        },
        limit: {
          type: "integer",
          description: "Máximo número de tareas a retornar (default: 20, max: 50)",
          default: 20,
        },
      },
    },
  },
  {
    name: "get_task",
    description:
      "Obtiene los detalles completos de una tarea por su ID, incluyendo descripción, subtareas, categoría y asignado.",
    inputSchema: {
      type: "object",
      required: ["taskId"],
      properties: {
        taskId: {
          type: "string",
          description: "ID de la tarea a inspeccionar",
        },
      },
    },
  },
  {
    name: "list_categories",
    description: "Lista las categorías de tareas disponibles en la organización.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "list_team_members",
    description: "Lista los miembros del equipo y usuarios en la organización activa.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "get_productivity_summary",
    description:
      "Devuelve un resumen de productividad del usuario en el tenant actual: nivel, racha, puntos totales y conteo de tareas pendientes y vencidas.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

function jsonRpcResponse(id: any, result: any) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      result,
    },
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
    }
  );
}

function jsonRpcError(id: any, code: number, message: string, status = 200) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      error: {
        code,
        message,
      },
    },
    {
      status,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
    }
  );
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    },
  });
}

export async function GET(request: Request) {
  // Discovery / info endpoint
  return NextResponse.json(
    {
      name: "CRM de la Vida MCP Server",
      protocol: "mcp/http",
      version: "1.0.0",
      mode: "read-only",
      description:
        "Servidor MCP HTTP de sólo lectura para CRM de la Vida. Para interactuar, realiza peticiones POST JSON-RPC 2.0 con la cabecera 'Authorization: Bearer <API_KEY>'.",
      toolsCount: READONLY_TOOLS.length,
      availableTools: READONLY_TOOLS.map((t) => t.name),
    },
    {
      headers: {
        "Access-Control-Allow-Origin": "*",
      },
    }
  );
}

export async function POST(request: Request) {
  const authRes = await authenticateApiKey(request);
  if (!authRes.success) {
    return jsonRpcError(
      null,
      -32000,
      "No autorizado. Cabecera 'Authorization: Bearer <API_KEY>' requerida o inválida.",
      401
    );
  }

  const { tenantId, userId, user } = authRes.context;

  let rpcBody: any;
  try {
    rpcBody = await request.json();
  } catch {
    return jsonRpcError(null, -32700, "Parse error: JSON inválido.", 400);
  }

  const { jsonrpc, id, method, params } = rpcBody;

  if (jsonrpc !== "2.0") {
    return jsonRpcError(id, -32600, "Invalid Request: Se requiere jsonrpc 2.0.");
  }

  // --- MCP Method: initialize ---
  if (method === "initialize") {
    return jsonRpcResponse(id, {
      protocolVersion: "2024-11-05",
      capabilities: {
        tools: {
          listChanged: false,
        },
      },
      serverInfo: {
        name: "crm-of-life-mcp",
        version: "1.0.0",
      },
    });
  }

  // --- MCP Method: notifications/initialized ---
  if (method === "notifications/initialized") {
    return jsonRpcResponse(id, {});
  }

  // --- MCP Method: ping ---
  if (method === "ping") {
    return jsonRpcResponse(id, {});
  }

  // --- MCP Method: tools/list ---
  if (method === "tools/list") {
    return jsonRpcResponse(id, {
      tools: READONLY_TOOLS,
    });
  }

  // --- MCP Method: tools/call ---
  if (method === "tools/call") {
    const toolName = params?.name;
    const args = params?.arguments || {};

    // Validate that the tool exists in our strictly read-only whitelist
    const isAllowed = READONLY_TOOLS.some((t) => t.name === toolName);
    if (!isAllowed) {
      return jsonRpcError(
        id,
        -32601,
        `Herramienta '${toolName}' no encontrada o no permitida. Este servidor MCP es estrictamente de SÓLO LECTURA.`
      );
    }

    try {
      let outputText = "";

      if (toolName === "list_tasks") {
        const conditions = [eq(task.tenantId, tenantId)];

        if (args.status && (args.status === "TODO" || args.status === "IN_PROGRESS" || args.status === "DONE")) {
          conditions.push(eq(task.status, args.status));
        }

        if (args.categoryId) {
          conditions.push(eq(task.categoryId, args.categoryId));
        }

        if (args.overdueOnly) {
          conditions.push(lt(task.dueDate, new Date().toISOString()));
          conditions.push(ne(task.status, "DONE"));
        }

        if (args.search) {
          const searchPattern = `%${args.search}%`;
          conditions.push(
            or(
              ilike(task.title, searchPattern),
              ilike(task.description, searchPattern)
            )!
          );
        }

        const limit = Math.min(Math.max(1, parseInt(args.limit || "20", 10)), 50);

        const tasks = await db.query.task.findMany({
          where: and(...conditions),
          with: {
            category: { columns: { name: true, color: true } },
            user_assignedTo: { columns: { id: true, name: true, email: true } },
            subtasks: { columns: { id: true, title: true, completed: true } },
          },
          orderBy: [desc(task.createdAt)],
          limit,
        });

        outputText = JSON.stringify(
          {
            count: tasks.length,
            tasks: tasks.map((t) => ({
              id: t.id,
              title: t.title,
              description: t.description,
              status: t.status,
              points: t.points,
              dueDate: t.dueDate ? String(t.dueDate).split("T")[0] : null,
              dueTime: t.dueTime,
              category: t.category?.name || "Sin categoría",
              assignee: t.user_assignedTo?.name || "Sin asignar",
              subtasksCount: t.subtasks?.length || 0,
              completedSubtasks: t.subtasks?.filter((s) => s.completed).length || 0,
            })),
          },
          null,
          2
        );
      } else if (toolName === "get_task") {
        const taskId = args.taskId;
        if (!taskId) {
          return jsonRpcError(id, -32602, "El parámetro 'taskId' es obligatorio.");
        }

        const foundTask = await db.query.task.findFirst({
          where: and(eq(task.id, taskId), eq(task.tenantId, tenantId)),
          with: {
            category: true,
            user_assignedTo: { columns: { id: true, name: true, email: true } },
            user_createdByUserId: { columns: { id: true, name: true, email: true } },
            subtasks: { orderBy: (st, { asc }) => [asc(st.order)] },
          },
        });

        if (!foundTask) {
          outputText = JSON.stringify({ error: "Tarea no encontrada en la organización." });
        } else {
          const formatted = {
            ...foundTask,
            assignee: foundTask.user_assignedTo,
            creator: foundTask.user_createdByUserId,
          };
          outputText = JSON.stringify(formatted, null, 2);
        }
      } else if (toolName === "list_categories") {
        const categories = await db.query.category.findMany({
          where: eq(category.tenantId, tenantId),
          columns: { id: true, name: true, color: true },
          orderBy: [asc(category.name)],
        });

        outputText = JSON.stringify({ categories }, null, 2);
      } else if (toolName === "list_team_members") {
        const members = await db.query.tenantUser.findMany({
          where: eq(tenantUser.tenantId, tenantId),
          with: {
            user: { columns: { id: true, name: true, email: true } },
          },
          orderBy: [asc(tenantUser.createdAt)],
        });

        outputText = JSON.stringify(
          {
            members: members.map((m) => ({
              id: m.user?.id,
              name: m.user?.name,
              email: m.user?.email,
              role: m.role,
            })),
          },
          null,
          2
        );
      } else if (toolName === "get_productivity_summary") {
        const todayMidnight = new Date();
        todayMidnight.setHours(0, 0, 0, 0);

        const [statsRow, pendingRows, overdueRows, completedTodayRows] = await Promise.all([
          db.query.userStats.findFirst({
            where: and(eq(userStats.userId, userId), eq(userStats.tenantId, tenantId)),
          }),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(task)
            .where(
              and(
                eq(task.tenantId, tenantId),
                ne(task.status, "DONE"),
                or(eq(task.assignedTo, userId), eq(task.createdByUserId, userId))
              )
            ),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(task)
            .where(
              and(
                eq(task.tenantId, tenantId),
                lt(task.dueDate, new Date().toISOString()),
                ne(task.status, "DONE"),
                or(eq(task.assignedTo, userId), eq(task.createdByUserId, userId))
              )
            ),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(task)
            .where(
              and(
                eq(task.tenantId, tenantId),
                eq(task.status, "DONE"),
                gte(task.completedAt, todayMidnight.toISOString()),
                or(eq(task.assignedTo, userId), eq(task.createdByUserId, userId))
              )
            ),
        ]);

        const pendingCount = pendingRows[0]?.count ?? 0;
        const overdueCount = overdueRows[0]?.count ?? 0;
        const completedTodayCount = completedTodayRows[0]?.count ?? 0;

        outputText = JSON.stringify(
          {
            user: { id: userId, name: user.name },
            stats: {
              currentLevel: statsRow?.currentLevel || 1,
              currentStreak: statsRow?.currentStreak || 0,
              totalPoints: statsRow?.totalPoints || 0,
              tasksPending: pendingCount,
              tasksOverdue: overdueCount,
              tasksCompletedToday: completedTodayCount,
            },
          },
          null,
          2
        );
      }

      return jsonRpcResponse(id, {
        content: [
          {
            type: "text",
            text: outputText,
          },
        ],
      });
    } catch (toolError) {
      console.error("Error executing MCP tool:", toolError);
      return jsonRpcError(id, -32603, "Internal tool execution error.");
    }
  }

  return jsonRpcError(id, -32601, `Método '${method}' no soportado.`);
}
