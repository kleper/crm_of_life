import { db } from "@/db";
import {
  task,
  userStats,
  achievement,
  userAchievement,
  contact,
  transaction,
  tenantUser,
  subtask,
  taskCollaborator,
} from "@/db/schema";
import { eq, and, or, gte, lte, ne, isNotNull, inArray, desc, asc, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { calculateLevelProgress } from "@/lib/gamification";

export async function getProductivitySummary(userId: string, organizationId: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const startOfWeek = new Date(today);
  startOfWeek.setDate(today.getDate() - today.getDay() + (today.getDay() === 0 ? -6 : 1)); // Monday
  
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

  const tasks = await db.query.task.findMany({
    where: and(
      eq(task.tenantId, organizationId),
      or(eq(task.assignedTo, userId), eq(task.createdByUserId, userId))
    )
  });

  let completedToday = 0;
  let completedThisWeek = 0;
  let completedThisMonth = 0;
  let overdue = 0;
  let pending = 0;

  tasks.forEach((t) => {
    if (t.status === "DONE" && t.completedAt) {
      const completedDate = new Date(t.completedAt);
      completedDate.setHours(0, 0, 0, 0);
      
      if (completedDate.getTime() === today.getTime()) completedToday++;
      if (completedDate >= startOfWeek) completedThisWeek++;
      if (completedDate >= startOfMonth) completedThisMonth++;
    } else {
      pending++;
      if (t.dueDate && new Date(t.dueDate) < today) {
        overdue++;
      }
    }
  });

  const activeOrCompletedThisMonth = tasks.filter((t) => 
    (t.status === "DONE" && t.completedAt && new Date(t.completedAt) >= startOfMonth) ||
    (t.status !== "DONE" && new Date(t.createdAt) >= startOfMonth)
  );

  const completionRate = activeOrCompletedThisMonth.length > 0 
    ? Math.round((completedThisMonth / activeOrCompletedThisMonth.length) * 100) 
    : 0;

  return {
    completedToday,
    completedThisWeek,
    completedThisMonth,
    pending,
    overdue,
    completionRate
  };
}

export async function getWeeklyProductivity(userId: string, organizationId: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() - (6 - i));
    return d;
  });

  const sevenDaysAgo = last7Days[0];

  const completedTasks = await db.query.task.findMany({
    where: and(
      eq(task.tenantId, organizationId),
      or(eq(task.assignedTo, userId), eq(task.createdByUserId, userId)),
      eq(task.status, "DONE"),
      gte(task.completedAt, sevenDaysAgo.toISOString())
    )
  });

  return last7Days.map((date) => {
    const count = completedTasks.filter((t) => {
      const d = new Date(t.completedAt!);
      d.setHours(0, 0, 0, 0);
      return d.getTime() === date.getTime();
    }).length;

    return {
      date: date.toISOString().split('T')[0], // YYYY-MM-DD
      dayName: date.toLocaleDateString('es-ES', { weekday: 'short' }),
      count
    };
  });
}

export async function getCategoryDistribution(userId: string, organizationId: string) {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const thirtyDaysAgoIso = thirtyDaysAgo.toISOString();

  const tasks = await db.query.task.findMany({
    where: and(
      eq(task.tenantId, organizationId),
      or(eq(task.assignedTo, userId), eq(task.createdByUserId, userId)),
      isNotNull(task.categoryId),
      or(
        ne(task.status, "DONE"),
        gte(task.completedAt, thirtyDaysAgoIso),
        gte(task.createdAt, thirtyDaysAgoIso)
      )
    ),
    with: {
      category: true
    }
  });

  const distribution: Record<string, { categoryName: string, color: string, count: number, totalPoints: number }> = {};

  tasks.forEach((t) => {
    if (!t.categoryId || !t.category) return;
    const catId = t.categoryId;
    
    if (!distribution[catId]) {
      distribution[catId] = {
        categoryName: t.category.name,
        color: t.category.color,
        count: 0,
        totalPoints: 0
      };
    }
    
    distribution[catId].count++;
    distribution[catId].totalPoints += t.points;
  });

  return Object.values(distribution).sort((a, b) => b.count - a.count);
}

export async function getGamificationProgress(userId: string, organizationId: string) {
  let stats = await db.query.userStats.findFirst({
    where: and(eq(userStats.userId, userId), eq(userStats.tenantId, organizationId))
  });

  if (!stats) {
    const [newStats] = await db.insert(userStats).values({
      id: crypto.randomUUID(),
      userId,
      tenantId: organizationId,
    }).returning();
    stats = newStats;
  }

  const progressPct = calculateLevelProgress(stats.totalPoints, stats.currentLevel);
  const pointsForNextLevel = Math.pow(stats.currentLevel, 2) * 100;
  const pointsMissing = pointsForNextLevel - stats.totalPoints;

  return {
    ...stats,
    progressPct,
    pointsMissing,
    pointsForNextLevel
  };
}

export async function getAchievementsOverview(userId: string, organizationId: string) {
  const allAchievements = await db.query.achievement.findMany();
  const unlocked = await db.query.userAchievement.findMany({
    where: and(eq(userAchievement.userId, userId), eq(userAchievement.tenantId, organizationId))
  });

  const unlockedMap = new Map(unlocked.map((u) => [u.achievementId, u.unlockedAt]));

  const overview = allAchievements.map((ach) => ({
    ...ach,
    unlocked: unlockedMap.has(ach.id),
    unlockedAt: unlockedMap.get(ach.id) || null
  }));

  return overview.sort((a, b) => {
    if (a.unlocked && !b.unlocked) return -1;
    if (!a.unlocked && b.unlocked) return 1;
    if (a.unlocked && b.unlocked) {
      return new Date(b.unlockedAt!).getTime() - new Date(a.unlockedAt!).getTime();
    }
    return a.thresholdValue - b.thresholdValue;
  });
}

export async function getContactsPendingFollowUp() {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;

  if (!session || !organizationId) {
    return [];
  }

  const contacts = await db.query.contact.findMany({
    where: and(eq(contact.tenantId, organizationId), isNotNull(contact.followUpFrequencyDays))
  });

  const now = new Date();
  const pending = contacts.filter((c) => {
    if (!c.lastContactedAt) return true;
    const diffDays = Math.ceil(Math.abs(now.getTime() - new Date(c.lastContactedAt).getTime()) / (1000 * 60 * 60 * 24));
    return diffDays > (c.followUpFrequencyDays as number);
  }).map((c) => {
    let daysOverdue = 9999;
    if (c.lastContactedAt) {
      daysOverdue = Math.ceil(Math.abs(now.getTime() - new Date(c.lastContactedAt).getTime()) / (1000 * 60 * 60 * 24)) - (c.followUpFrequencyDays as number);
    }
    return {
      ...c,
      organizationId: c.tenantId,
      daysOverdue
    };
  });

  pending.sort((a, b) => b.daysOverdue - a.daysOverdue);
  return pending.slice(0, 5);
}

export async function getFinanceMonthBalance() {
  const session = await auth();
  const organizationId = (session?.user as any)?.selectedTenantId;

  if (!session || !organizationId) {
    return { income: 0, expense: 0, balance: 0 };
  }

  const now = new Date();
  const startDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999).toISOString();

  const transactions = await db.query.transaction.findMany({
    where: and(
      eq(transaction.tenantId, organizationId),
      gte(transaction.transactionDate, startDate),
      lte(transaction.transactionDate, endDate)
    ),
    with: {
      financeCategory: true
    }
  });

  let income = 0;
  let expense = 0;

  for (const t of transactions) {
    const val = Number(t.amount) || 0;
    if (t.financeCategory?.type === 'INGRESO') {
      income += val;
    } else {
      expense += val;
    }
  }

  return { income, expense, balance: income - expense };
}

export async function getTeamRanking(organizationId: string, currentUserId: string) {
  const [{ count: userCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(tenantUser)
    .where(eq(tenantUser.tenantId, organizationId));

  if (userCount <= 1) {
    return { isMultiplayer: false, ranking: [] };
  }

  const tenantUsers = await db.query.tenantUser.findMany({
    where: eq(tenantUser.tenantId, organizationId),
    with: {
      user: {
        columns: { id: true, name: true, image: true }
      }
    }
  });

  const stats = await db.query.userStats.findMany({
    where: eq(userStats.tenantId, organizationId)
  });
  const statsMap = new Map(stats.map((s) => [s.userId, s]));

  const ranking = tenantUsers.map((tu) => {
    const s = statsMap.get(tu.userId) || { totalPoints: 0, currentLevel: 1, currentStreak: 0 };
    return {
      userId: tu.userId,
      name: tu.user.name || "Usuario Desconocido",
      image: tu.user.image,
      totalPoints: s.totalPoints,
      currentLevel: s.currentLevel,
      currentStreak: s.currentStreak,
      isCurrentUser: tu.userId === currentUserId
    };
  });

  ranking.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.currentStreak !== a.currentStreak) return b.currentStreak - a.currentStreak;
    return b.currentLevel - a.currentLevel;
  });

  const rankingWithPos = ranking.map((r, i) => ({ ...r, position: i + 1 }));

  return { isMultiplayer: true, ranking: rankingWithPos };
}

export async function getOrgCollaborationStats(organizationId: string) {
  const tenantUsers = await db.query.tenantUser.findMany({
    where: eq(tenantUser.tenantId, organizationId),
    with: {
      user: {
        columns: { id: true, name: true, image: true }
      }
    }
  });

  const stats = await db.query.userStats.findMany({
    where: eq(userStats.tenantId, organizationId)
  });
  const statsMap = new Map(stats.map((s) => [s.userId, s]));

  const completedSubtasks = await db
    .select({
      completedByUserId: subtask.completedByUserId,
      count: sql<number>`count(*)::int`
    })
    .from(subtask)
    .innerJoin(task, eq(subtask.taskId, task.id))
    .where(
      and(
        eq(task.tenantId, organizationId),
        eq(subtask.completed, true),
        isNotNull(subtask.completedByUserId)
      )
    )
    .groupBy(subtask.completedByUserId);

  const subtasksMap = new Map(completedSubtasks.map((c) => [c.completedByUserId, c.count]));

  const collaborations = await db
    .select({
      userId: taskCollaborator.userId,
      count: sql<number>`count(*)::int`
    })
    .from(taskCollaborator)
    .innerJoin(task, eq(taskCollaborator.taskId, task.id))
    .where(eq(task.tenantId, organizationId))
    .groupBy(taskCollaborator.userId);

  const collabMap = new Map(collaborations.map((c) => [c.userId, c.count]));

  const results = tenantUsers.map((tu) => {
    const s = statsMap.get(tu.userId);
    return {
      userId: tu.userId,
      name: tu.user.name || "Usuario",
      image: tu.user.image,
      completedSubtasks: subtasksMap.get(tu.userId) || 0,
      tasksCollaborated: collabMap.get(tu.userId) || 0,
      collaborationPoints: s?.collaborationPoints || 0
    };
  });

  results.sort((a, b) => b.collaborationPoints - a.collaborationPoints);

  return results;
}

export async function getAssignedPendingTasks(userId: string, organizationId: string, limit = 10) {
  const collabRows = await db
    .select({ taskId: taskCollaborator.taskId })
    .from(taskCollaborator)
    .where(eq(taskCollaborator.userId, userId));
  const collabTaskIds = collabRows.map((r) => r.taskId);

  const userCondition = collabTaskIds.length > 0
    ? or(eq(task.assignedTo, userId), inArray(task.id, collabTaskIds))
    : eq(task.assignedTo, userId);

  const tasks = await db.query.task.findMany({
    where: and(
      eq(task.tenantId, organizationId),
      ne(task.status, "DONE"),
      userCondition
    ),
    with: {
      category: true,
      user_createdByUserId: {
        columns: { id: true, name: true, image: true }
      },
      subtasks: {
        columns: { id: true, completed: true }
      }
    },
    orderBy: [asc(task.dueDate), desc(task.createdAt)],
    limit
  });

  return tasks.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    points: t.points,
    status: t.status,
    dueDate: t.dueDate ? String(t.dueDate) : null,
    dueTime: t.dueTime,
    categoryId: t.categoryId,
    categoryName: t.category?.name || null,
    categoryColor: t.category?.color || null,
    assignedTo: t.assignedTo,
    isCreatedByMe: t.createdByUserId === userId,
    creatorName: t.user_createdByUserId?.name || "Compañero",
    creatorImage: t.user_createdByUserId?.image || null,
    totalSubtasks: t.subtasks.length,
    completedSubtasks: t.subtasks.filter((st) => st.completed).length
  }));
}

export async function getTenantMembers(organizationId: string) {
  const tenantUsers = await db.query.tenantUser.findMany({
    where: eq(tenantUser.tenantId, organizationId),
    with: {
      user: {
        columns: { id: true, name: true, email: true, image: true }
      }
    }
  });

  return tenantUsers.map((tu) => ({
    id: tu.user.id,
    name: tu.user.name || tu.user.email || "Usuario",
    email: tu.user.email,
    image: tu.user.image,
    role: tu.role
  }));
}
