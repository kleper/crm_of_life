import { auth } from "@/auth";
import { db } from "@/db";
import { contact } from "@/db/schema";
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
    const contacts = await db.query.contact.findMany({
      where: eq(contact.tenantId, tenantId),
      orderBy: [desc(contact.updatedAt)]
    });

    const mapped = contacts.map(c => ({
      ...c,
      organizationId: c.tenantId
    }));

    return NextResponse.json({ contacts: mapped });
  } catch (error) {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
