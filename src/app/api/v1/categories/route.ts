import { authenticateApiKey, apiError, apiSuccess } from "@/lib/api-auth";
import { db } from "@/db";

export async function GET(request: Request) {
  const authRes = await authenticateApiKey(request);
  if (!authRes.success) return authRes.response;

  const { tenantId } = authRes.context;

  try {
    const categories = await db.query.category.findMany({
      where: (c, { eq }) => eq(c.tenantId, tenantId),
      columns: {
        id: true,
        name: true,
        color: true,
      },
      orderBy: (c, { asc }) => [asc(c.name)],
    });

    return apiSuccess({ categories });
  } catch (error) {
    console.error("Error listing categories via API:", error);
    return apiError("Error interno al obtener las categorías.", 500);
  }
}
