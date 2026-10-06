import { auth } from "@/auth";
import { db } from "@/db";
import { task } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tenantId = (session.user as any).selectedTenantId;

  if (!tenantId) {
    return NextResponse.json({ error: "No tenant selected" }, { status: 400 });
  }

  try {
    const tasks = await db.query.task.findMany({
      where: eq(task.tenantId, tenantId),
      with: {
        category: true,
      },
      orderBy: [desc(task.createdAt)]
    });

    return NextResponse.json({ tasks });
  } catch (error) {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
