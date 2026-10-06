// Fórmula base: Nivel = floor(sqrt(totalPoints / 100)) + 1
export const POINTS_PER_LEVEL_FACTOR = 100;

export function calculateLevel(totalPoints: number): number {
  return Math.floor(Math.sqrt(totalPoints / POINTS_PER_LEVEL_FACTOR)) + 1;
}

export function getPointsForNextLevel(currentLevel: number): number {
  // Puntos necesarios para alcanzar el nivel N: (N - 1)^2 * 100
  return Math.pow(currentLevel, 2) * POINTS_PER_LEVEL_FACTOR;
}

export function getPointsForCurrentLevel(currentLevel: number): number {
  return Math.pow(currentLevel - 1, 2) * POINTS_PER_LEVEL_FACTOR;
}

export function calculateLevelProgress(totalPoints: number, currentLevel: number): number {
  const pointsCurrentLevel = getPointsForCurrentLevel(currentLevel);
  const pointsNextLevel = getPointsForNextLevel(currentLevel);
  const progress = ((totalPoints - pointsCurrentLevel) / (pointsNextLevel - pointsCurrentLevel)) * 100;
  return Math.min(Math.max(progress, 0), 100);
}

// Helper para otorgar puntos por colaboración (ej. al completar una microtarea)
export async function awardCollaborationPoints(userId: string, tenantId: string, points: number) {
  const { db } = await import('@/db');
  const { userStats } = await import('@/db/schema');
  const { eq, and } = await import('drizzle-orm');

  let stats = await db.query.userStats.findFirst({
    where: and(eq(userStats.userId, userId), eq(userStats.tenantId, tenantId))
  });

  if (!stats) {
    const [created] = await db.insert(userStats).values({
      id: crypto.randomUUID(),
      userId,
      tenantId,
    }).returning();
    stats = created;
  }

  const newTotalPoints = Math.max(0, stats.totalPoints + points);
  const newCollaborationPoints = Math.max(0, stats.collaborationPoints + points);
  const newLevel = calculateLevel(newTotalPoints);

  await db.update(userStats).set({
    totalPoints: newTotalPoints,
    collaborationPoints: newCollaborationPoints,
    currentLevel: newLevel,
  }).where(eq(userStats.id, stats.id));

  return { newLevel, newTotalPoints };
}
