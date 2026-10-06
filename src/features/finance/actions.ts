'use server'

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { transaction, financeCategory, userStats, userReward } from "@/db/schema";
import { eq, and, gte, lte, asc, desc, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { Decimal } from "@/lib/decimal";
export type { Decimal };

export async function createTransaction(data: {
  financeCategoryId: string;
  amount: number | Decimal | string;
  description?: string;
  transactionDate?: Date;
}) {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;
  const userId = session?.user?.id;

  if (!session || !organizationId || !userId) {
    throw new Error("Unauthorized");
  }

  const amountStr = typeof data.amount === 'object' && 'toFixed' in data.amount
    ? (data.amount as any).toFixed(2)
    : (typeof data.amount === 'number' ? data.amount.toFixed(2) : String(data.amount));

  const transactionDateIso = (data.transactionDate || new Date()).toISOString();

  const result = await db.transaction(async (tx) => {
    const [createdTx] = await tx.insert(transaction).values({
      id: crypto.randomUUID(),
      tenantId: organizationId,
      createdByUserId: userId,
      financeCategoryId: data.financeCategoryId,
      amount: amountStr,
      description: data.description || null,
      transactionDate: transactionDateIso,
      createdAt: new Date().toISOString(),
    }).returning();

    // Gamification: Give +2 points for tracking finances
    const existingStats = await tx.query.userStats.findFirst({
      where: and(eq(userStats.userId, userId), eq(userStats.tenantId, organizationId))
    });

    if (existingStats) {
      await tx.update(userStats).set({
        totalPoints: sql`${userStats.totalPoints} + 2`
      }).where(eq(userStats.id, existingStats.id));
    } else {
      await tx.insert(userStats).values({
        id: crypto.randomUUID(),
        userId,
        tenantId: organizationId,
        totalPoints: 2,
      });
    }

    await tx.insert(userReward).values({
      id: crypto.randomUUID(),
      userId,
      points: 2,
      reason: 'Registro de transacción financiera',
      createdAt: new Date().toISOString(),
    });

    return createdTx;
  });

  revalidatePath('/finance');
  revalidatePath('/dashboard');
  return {
    ...result,
    organizationId: result.tenantId,
    amount: new Decimal(result.amount),
    transactionDate: new Date(result.transactionDate)
  };
}

export async function updateTransaction(id: string, data: {
  financeCategoryId?: string;
  amount?: number | Decimal | string;
  description?: string;
  transactionDate?: Date;
}) {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;

  if (!session || !organizationId) {
    throw new Error("Unauthorized");
  }

  const existing = await db.query.transaction.findFirst({
    where: and(eq(transaction.id, id), eq(transaction.tenantId, organizationId))
  });
  if (!existing) {
    throw new Error("Transaction not found or unauthorized");
  }

  const updateData: any = {};
  if (data.financeCategoryId !== undefined) updateData.financeCategoryId = data.financeCategoryId;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.amount !== undefined) {
    updateData.amount = typeof data.amount === 'object' && 'toString' in data.amount
      ? (data.amount as any).toString()
      : (typeof data.amount === 'number' ? data.amount.toFixed(2) : String(data.amount));
  }
  if (data.transactionDate !== undefined) {
    updateData.transactionDate = data.transactionDate.toISOString();
  }

  const [updated] = await db
    .update(transaction)
    .set(updateData)
    .where(and(eq(transaction.id, id), eq(transaction.tenantId, organizationId)))
    .returning();

  revalidatePath('/finance');
  revalidatePath('/dashboard');
  return {
    ...updated,
    organizationId: updated.tenantId,
    amount: new Decimal(updated.amount),
    transactionDate: new Date(updated.transactionDate)
  };
}

export async function deleteTransaction(id: string) {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;

  if (!session || !organizationId) {
    throw new Error("Unauthorized");
  }

  await db
    .delete(transaction)
    .where(and(eq(transaction.id, id), eq(transaction.tenantId, organizationId)));

  revalidatePath('/finance');
  revalidatePath('/dashboard');
}

export async function getTransactionsForCurrentUser(filters?: {
  month?: number; // 1-12
  year?: number;
  type?: 'INGRESO' | 'GASTO';
  categoryId?: string;
}) {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;

  if (!session || !organizationId) {
    return [];
  }

  const conditions = [eq(transaction.tenantId, organizationId)];

  if (filters?.categoryId) {
    conditions.push(eq(transaction.financeCategoryId, filters.categoryId));
  }

  if (filters?.month && filters?.year) {
    const startDate = new Date(filters.year, filters.month - 1, 1).toISOString();
    const endDate = new Date(filters.year, filters.month, 0, 23, 59, 59, 999).toISOString();
    conditions.push(gte(transaction.transactionDate, startDate));
    conditions.push(lte(transaction.transactionDate, endDate));
  }

  const transactions = await db.query.transaction.findMany({
    where: and(...conditions),
    with: {
      financeCategory: true,
    },
    orderBy: [desc(transaction.transactionDate)]
  });

  let result = transactions;
  if (filters?.type) {
    result = result.filter(t => t.financeCategory?.type === filters.type);
  }

  return result.map(t => ({
    ...t,
    organizationId: t.tenantId,
    amount: new Decimal(t.amount),
    transactionDate: new Date(t.transactionDate),
    category: t.financeCategory,
  }));
}

export async function getMonthlySummary(month: number, year: number) {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;

  if (!session || !organizationId) {
    return {
      totalIncome: new Decimal(0),
      totalExpense: new Decimal(0),
      balance: new Decimal(0),
      distribution: []
    };
  }

  const startDate = new Date(year, month - 1, 1).toISOString();
  const endDate = new Date(year, month, 0, 23, 59, 59, 999).toISOString();

  const transactions = await db.query.transaction.findMany({
    where: and(
      eq(transaction.tenantId, organizationId),
      gte(transaction.transactionDate, startDate),
      lte(transaction.transactionDate, endDate)
    ),
    with: {
      financeCategory: true,
    }
  });

  let totalIncome = new Decimal(0);
  let totalExpense = new Decimal(0);
  const distributionMap = new Map<string, { name: string, color: string, amount: Decimal }>();

  for (const t of transactions) {
    const tAmount = new Decimal(t.amount);
    if (t.financeCategory?.type === 'INGRESO') {
      totalIncome = totalIncome.add(tAmount);
    } else if (t.financeCategory) {
      totalExpense = totalExpense.add(tAmount);
      
      const current = distributionMap.get(t.financeCategoryId) || {
        name: t.financeCategory.name,
        color: t.financeCategory.color,
        amount: new Decimal(0)
      };
      current.amount = current.amount.add(tAmount);
      distributionMap.set(t.financeCategoryId, current);
    }
  }

  const balance = totalIncome.sub(totalExpense);
  const distribution = Array.from(distributionMap.values()).map(d => ({
    name: d.name,
    color: d.color,
    amount: d.amount.toNumber()
  }));

  distribution.sort((a, b) => b.amount - a.amount);

  return {
    totalIncome,
    totalExpense,
    balance,
    distribution
  };
}

export async function getFinanceCategories() {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;

  if (!session || !organizationId) {
    return [];
  }

  const categories = await db.query.financeCategory.findMany({
    where: eq(financeCategory.tenantId, organizationId),
    orderBy: [asc(financeCategory.name)]
  });

  return categories.map(c => ({
    ...c,
    organizationId: c.tenantId
  }));
}
