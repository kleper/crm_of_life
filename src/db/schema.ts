import { pgTable, index, uniqueIndex, foreignKey, text, timestamp, varchar, integer, doublePrecision, boolean, numeric, pgEnum } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

export const financeType = pgEnum("FinanceType", ['INGRESO', 'GASTO'])
export const interactionType = pgEnum("InteractionType", ['LLAMADA', 'MENSAJE', 'REUNION', 'EVENTO', 'OTRO'])
export const kudoType = pgEnum("KudoType", ['GREAT_JOB', 'THANK_YOU', 'TEAM_PLAYER', 'ON_FIRE', 'STAR', 'HIGH_FIVE', 'MVP', 'COFFEE'])
export const notificationType = pgEnum("NotificationType", ['FOLLOW_UP_REMINDER', 'TASK_DUE_SOON', 'ACHIEVEMENT_UNLOCKED', 'KUDO_RECEIVED', 'RECURRING_TASK_DUE'])
export const role = pgEnum("Role", ['TENANT_ADMIN', 'USER'])
export const taskStatus = pgEnum("TaskStatus", ['TODO', 'IN_PROGRESS', 'DONE'])
export const thresholdType = pgEnum("ThresholdType", ['TOTAL_TASKS', 'TOTAL_POINTS', 'STREAK_DAYS'])

export const FinanceType = { INGRESO: "INGRESO", GASTO: "GASTO" } as const;
export type FinanceType = (typeof financeType.enumValues)[number];

export const InteractionType = { LLAMADA: "LLAMADA", MENSAJE: "MENSAJE", REUNION: "REUNION", EVENTO: "EVENTO", OTRO: "OTRO" } as const;
export type InteractionType = (typeof interactionType.enumValues)[number];

export const KudoType = { GREAT_JOB: "GREAT_JOB", THANK_YOU: "THANK_YOU", TEAM_PLAYER: "TEAM_PLAYER", ON_FIRE: "ON_FIRE", STAR: "STAR", HIGH_FIVE: "HIGH_FIVE", MVP: "MVP", COFFEE: "COFFEE" } as const;
export type KudoType = (typeof kudoType.enumValues)[number];

export const NotificationType = { FOLLOW_UP_REMINDER: "FOLLOW_UP_REMINDER", TASK_DUE_SOON: "TASK_DUE_SOON", ACHIEVEMENT_UNLOCKED: "ACHIEVEMENT_UNLOCKED", KUDO_RECEIVED: "KUDO_RECEIVED", RECURRING_TASK_DUE: "RECURRING_TASK_DUE" } as const;
export type NotificationType = (typeof notificationType.enumValues)[number];

export const Role = { TENANT_ADMIN: "TENANT_ADMIN", USER: "USER" } as const;
export type Role = (typeof role.enumValues)[number];

export const TaskStatus = { TODO: "TODO", IN_PROGRESS: "IN_PROGRESS", DONE: "DONE" } as const;
export type TaskStatus = (typeof taskStatus.enumValues)[number];

export const ThresholdType = { TOTAL_TASKS: "TOTAL_TASKS", TOTAL_POINTS: "TOTAL_POINTS", STREAK_DAYS: "STREAK_DAYS" } as const;
export type ThresholdType = (typeof thresholdType.enumValues)[number];


export const apiKey = pgTable("ApiKey", {
	id: text().primaryKey().notNull(),
	name: text().notNull(),
	keyHash: text().notNull(),
	keyPrefix: text().notNull(),
	userId: text().notNull(),
	tenantId: text().notNull(),
	lastUsedAt: timestamp({ precision: 3, mode: 'string' }),
	expiresAt: timestamp({ precision: 3, mode: 'string' }),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ precision: 3, mode: 'string' }).notNull(),
}, (table) => [
	index("ApiKey_keyHash_idx").using("btree", table.keyHash.asc().nullsLast().op("text_ops")),
	uniqueIndex("ApiKey_keyHash_key").using("btree", table.keyHash.asc().nullsLast().op("text_ops")),
	index("ApiKey_tenantId_userId_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "ApiKey_userId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "ApiKey_tenantId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const verificationToken = pgTable("VerificationToken", {
	identifier: text().notNull(),
	token: text().notNull(),
	expires: timestamp({ precision: 3, mode: 'string' }).notNull(),
}, (table) => [
	uniqueIndex("VerificationToken_identifier_token_key").using("btree", table.identifier.asc().nullsLast().op("text_ops"), table.token.asc().nullsLast().op("text_ops")),
	uniqueIndex("VerificationToken_token_key").using("btree", table.token.asc().nullsLast().op("text_ops")),
]);

export const prismaMigrations = pgTable("_prisma_migrations", {
	id: varchar({ length: 36 }).primaryKey().notNull(),
	checksum: varchar({ length: 64 }).notNull(),
	finishedAt: timestamp("finished_at", { withTimezone: true, mode: 'string' }),
	migrationName: varchar("migration_name", { length: 255 }).notNull(),
	logs: text(),
	rolledBackAt: timestamp("rolled_back_at", { withTimezone: true, mode: 'string' }),
	startedAt: timestamp("started_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	appliedStepsCount: integer("applied_steps_count").default(0).notNull(),
});

export const tenantUser = pgTable("TenantUser", {
	id: text().primaryKey().notNull(),
	tenantId: text().notNull(),
	userId: text().notNull(),
	role: role().default('USER').notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ precision: 3, mode: 'string' }).notNull(),
}, (table) => [
	uniqueIndex("TenantUser_tenantId_userId_key").using("btree", table.tenantId.asc().nullsLast().op("text_ops"), table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "TenantUser_tenantId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "TenantUser_userId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const account = pgTable("Account", {
	id: text().primaryKey().notNull(),
	userId: text().notNull(),
	type: text().notNull(),
	provider: text().notNull(),
	providerAccountId: text().notNull(),
	refreshToken: text("refresh_token"),
	accessToken: text("access_token"),
	expiresAt: integer("expires_at"),
	tokenType: text("token_type"),
	scope: text(),
	idToken: text("id_token"),
	sessionState: text("session_state"),
}, (table) => [
	uniqueIndex("Account_provider_providerAccountId_key").using("btree", table.provider.asc().nullsLast().op("text_ops"), table.providerAccountId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "Account_userId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const session = pgTable("Session", {
	id: text().primaryKey().notNull(),
	sessionToken: text().notNull(),
	userId: text().notNull(),
	expires: timestamp({ precision: 3, mode: 'string' }).notNull(),
}, (table) => [
	uniqueIndex("Session_sessionToken_key").using("btree", table.sessionToken.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "Session_userId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const project = pgTable("Project", {
	id: text().primaryKey().notNull(),
	name: text().notNull(),
	description: text(),
	tenantId: text().notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ precision: 3, mode: 'string' }).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "Project_tenantId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const budget = pgTable("Budget", {
	id: text().primaryKey().notNull(),
	name: text().notNull(),
	amount: doublePrecision().notNull(),
	projectId: text().notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ precision: 3, mode: 'string' }).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.projectId],
			foreignColumns: [project.id],
			name: "Budget_projectId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const userReward = pgTable("UserReward", {
	id: text().primaryKey().notNull(),
	points: integer().notNull(),
	reason: text().notNull(),
	userId: text().notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "UserReward_userId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const task = pgTable("Task", {
	id: text().primaryKey().notNull(),
	title: text().notNull(),
	description: text(),
	points: integer().default(10).notNull(),
	isRecurring: boolean().default(false).notNull(),
	cronRule: text(),
	projectId: text(),
	assignedTo: text(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ precision: 3, mode: 'string' }).notNull(),
	categoryId: text(),
	completedAt: timestamp({ precision: 3, mode: 'string' }),
	createdByUserId: text(),
	dueDate: timestamp({ precision: 3, mode: 'string' }),
	status: taskStatus().default('TODO').notNull(),
	tenantId: text().notNull(),
	dueTime: text(),
	dueTimeReminderSentAt: timestamp({ precision: 3, mode: 'string' }),
	recurrenceOccurrenceDate: timestamp({ precision: 3, mode: 'string' }),
	recurringTemplateId: text(),
}, (table) => [
	foreignKey({
			columns: [table.projectId],
			foreignColumns: [project.id],
			name: "Task_projectId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.assignedTo],
			foreignColumns: [user.id],
			name: "Task_assignedTo_fkey"
		}).onUpdate("cascade").onDelete("set null"),
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "Task_tenantId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.categoryId],
			foreignColumns: [category.id],
			name: "Task_categoryId_fkey"
		}).onUpdate("cascade").onDelete("set null"),
	foreignKey({
			columns: [table.createdByUserId],
			foreignColumns: [user.id],
			name: "Task_createdByUserId_fkey"
		}).onUpdate("cascade").onDelete("set null"),
	foreignKey({
			columns: [table.recurringTemplateId],
			foreignColumns: [recurringTaskTemplate.id],
			name: "Task_recurringTemplateId_fkey"
		}).onUpdate("cascade").onDelete("set null"),
]);

export const tenant = pgTable("Tenant", {
	id: text().primaryKey().notNull(),
	name: text().notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ precision: 3, mode: 'string' }).notNull(),
	country: text(),
	currency: text().default('USD').notNull(),
	timezone: text().default('America/Bogota').notNull(),
});

export const user = pgTable("User", {
	id: text().primaryKey().notNull(),
	name: text(),
	email: text(),
	emailVerified: timestamp({ precision: 3, mode: 'string' }),
	image: text(),
	password: text(),
	isSuperAdmin: boolean().default(false).notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ precision: 3, mode: 'string' }).notNull(),
	notificationSoundsEnabled: boolean().default(true).notNull(),
}, (table) => [
	uniqueIndex("User_email_key").using("btree", table.email.asc().nullsLast().op("text_ops")),
]);

export const category = pgTable("Category", {
	id: text().primaryKey().notNull(),
	name: text().notNull(),
	color: text().notNull(),
	tenantId: text().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "Category_tenantId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const userAchievement = pgTable("UserAchievement", {
	id: text().primaryKey().notNull(),
	userId: text().notNull(),
	achievementId: text().notNull(),
	tenantId: text().notNull(),
	unlockedAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	uniqueIndex("UserAchievement_userId_achievementId_tenantId_key").using("btree", table.userId.asc().nullsLast().op("text_ops"), table.achievementId.asc().nullsLast().op("text_ops"), table.tenantId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "UserAchievement_userId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.achievementId],
			foreignColumns: [achievement.id],
			name: "UserAchievement_achievementId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "UserAchievement_tenantId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const achievement = pgTable("Achievement", {
	id: text().primaryKey().notNull(),
	code: text().notNull(),
	title: text().notNull(),
	description: text().notNull(),
	icon: text().notNull(),
	thresholdValue: integer().notNull(),
	thresholdType: thresholdType().notNull(),
}, (table) => [
	uniqueIndex("Achievement_code_key").using("btree", table.code.asc().nullsLast().op("text_ops")),
]);

export const contactInteraction = pgTable("ContactInteraction", {
	id: text().primaryKey().notNull(),
	contactId: text().notNull(),
	tenantId: text("tenant_id").notNull(),
	createdByUserId: text().notNull(),
	type: interactionType().notNull(),
	notes: text(),
	interactionDate: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	index("ContactInteraction_contactId_idx").using("btree", table.contactId.asc().nullsLast().op("text_ops")),
	index("ContactInteraction_tenant_id_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.contactId],
			foreignColumns: [contact.id],
			name: "ContactInteraction_contactId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "ContactInteraction_tenant_id_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.createdByUserId],
			foreignColumns: [user.id],
			name: "ContactInteraction_createdByUserId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const financeCategory = pgTable("FinanceCategory", {
	id: text().primaryKey().notNull(),
	tenantId: text("tenant_id").notNull(),
	name: text().notNull(),
	type: financeType().notNull(),
	color: text().notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	index("FinanceCategory_tenant_id_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "FinanceCategory_tenant_id_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const transaction = pgTable("Transaction", {
	id: text().primaryKey().notNull(),
	tenantId: text("tenant_id").notNull(),
	createdByUserId: text().notNull(),
	financeCategoryId: text().notNull(),
	amount: numeric({ precision: 12, scale:  2 }).notNull(),
	description: text(),
	transactionDate: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	index("Transaction_financeCategoryId_idx").using("btree", table.financeCategoryId.asc().nullsLast().op("text_ops")),
	index("Transaction_tenant_id_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.financeCategoryId],
			foreignColumns: [financeCategory.id],
			name: "Transaction_financeCategoryId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "Transaction_tenant_id_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.createdByUserId],
			foreignColumns: [user.id],
			name: "Transaction_createdByUserId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const contact = pgTable("Contact", {
	id: text().primaryKey().notNull(),
	tenantId: text("tenant_id").notNull(),
	createdByUserId: text().notNull(),
	name: text().notNull(),
	relationshipType: text().notNull(),
	phone: text(),
	email: text(),
	notes: text(),
	lastContactedAt: timestamp({ precision: 3, mode: 'string' }),
	followUpFrequencyDays: integer(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ precision: 3, mode: 'string' }).notNull(),
	contactCategoryId: text(),
}, (table) => [
	index("Contact_createdByUserId_idx").using("btree", table.createdByUserId.asc().nullsLast().op("text_ops")),
	index("Contact_tenant_id_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "Contact_tenant_id_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.createdByUserId],
			foreignColumns: [user.id],
			name: "Contact_createdByUserId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.contactCategoryId],
			foreignColumns: [contactCategory.id],
			name: "Contact_contactCategoryId_fkey"
		}).onUpdate("cascade").onDelete("set null"),
]);

export const userStats = pgTable("UserStats", {
	id: text().primaryKey().notNull(),
	userId: text().notNull(),
	tenantId: text().notNull(),
	totalPoints: integer().default(0).notNull(),
	currentLevel: integer().default(1).notNull(),
	currentStreak: integer().default(0).notNull(),
	longestStreak: integer().default(0).notNull(),
	lastCompletionDate: timestamp({ precision: 3, mode: 'string' }),
	collaborationPoints: integer().default(0).notNull(),
}, (table) => [
	uniqueIndex("UserStats_userId_tenantId_key").using("btree", table.userId.asc().nullsLast().op("text_ops"), table.tenantId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "UserStats_userId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "UserStats_tenantId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const recurringTaskTemplate = pgTable("RecurringTaskTemplate", {
	id: text().primaryKey().notNull(),
	organizationId: text().notNull(),
	createdByUserId: text().notNull(),
	title: text().notNull(),
	description: text(),
	categoryId: text(),
	points: integer().default(10).notNull(),
	assignedToUserId: text(),
	rrule: text().notNull(),
	startDate: timestamp({ precision: 3, mode: 'string' }).notNull(),
	endDate: timestamp({ precision: 3, mode: 'string' }),
	maxOccurrences: integer(),
	dueTime: text(),
	reminderMinutesBefore: integer(),
	isActive: boolean().default(true).notNull(),
	lastGeneratedDate: timestamp({ precision: 3, mode: 'string' }),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: timestamp({ precision: 3, mode: 'string' }).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.categoryId],
			foreignColumns: [category.id],
			name: "RecurringTaskTemplate_categoryId_fkey"
		}).onUpdate("cascade").onDelete("set null"),
]);

export const taskCollaborator = pgTable("TaskCollaborator", {
	id: text().primaryKey().notNull(),
	taskId: text().notNull(),
	userId: text().notNull(),
	addedAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	uniqueIndex("TaskCollaborator_taskId_userId_key").using("btree", table.taskId.asc().nullsLast().op("text_ops"), table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.taskId],
			foreignColumns: [task.id],
			name: "TaskCollaborator_taskId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "TaskCollaborator_userId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const subtask = pgTable("Subtask", {
	id: text().primaryKey().notNull(),
	taskId: text().notNull(),
	title: text().notNull(),
	completed: boolean().default(false).notNull(),
	completedAt: timestamp({ precision: 3, mode: 'string' }),
	order: integer().default(0).notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
	dueDate: timestamp({ precision: 3, mode: 'string' }),
	assignedToUserId: text(),
	completedByUserId: text(),
}, (table) => [
	foreignKey({
			columns: [table.taskId],
			foreignColumns: [task.id],
			name: "Subtask_taskId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.assignedToUserId],
			foreignColumns: [user.id],
			name: "Subtask_assignedToUserId_fkey"
		}).onUpdate("cascade").onDelete("set null"),
	foreignKey({
			columns: [table.completedByUserId],
			foreignColumns: [user.id],
			name: "Subtask_completedByUserId_fkey"
		}).onUpdate("cascade").onDelete("set null"),
]);

export const contactCategory = pgTable("ContactCategory", {
	id: text().primaryKey().notNull(),
	tenantId: text("tenant_id").notNull(),
	name: text().notNull(),
	color: text().notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	index("ContactCategory_tenant_id_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "ContactCategory_tenant_id_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const pushSubscription = pgTable("PushSubscription", {
	id: text().primaryKey().notNull(),
	userId: text().notNull(),
	organizationId: text().default('legacy').notNull(),
	endpoint: text().notNull(),
	p256dh: text("p256dh").notNull(),
	auth: text().notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	uniqueIndex("PushSubscription_endpoint_key").using("btree", table.endpoint.asc().nullsLast().op("text_ops")),
	index("PushSubscription_userId_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "PushSubscription_userId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const notification = pgTable("Notification", {
	id: text().primaryKey().notNull(),
	userId: text().notNull(),
	organizationId: text().notNull(),
	type: notificationType().notNull(),
	title: text().notNull(),
	body: text().notNull(),
	link: text(),
	read: boolean().default(false).notNull(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "Notification_userId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const recurringSubtaskTemplate = pgTable("RecurringSubtaskTemplate", {
	id: text().primaryKey().notNull(),
	recurringTaskTemplateId: text().notNull(),
	title: text().notNull(),
	order: integer().default(0).notNull(),
}, (table) => [
	foreignKey({
			columns: [table.recurringTaskTemplateId],
			foreignColumns: [recurringTaskTemplate.id],
			name: "RecurringSubtaskTemplate_recurringTaskTemplateId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const kudo = pgTable("Kudo", {
	id: text().primaryKey().notNull(),
	tenantId: text("tenant_id").notNull(),
	fromUserId: text().notNull(),
	toUserId: text().notNull(),
	type: kudoType().notNull(),
	message: text(),
	isPublic: boolean().default(true).notNull(),
	relatedTaskId: text(),
	relatedSubtaskId: text(),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	index("Kudo_tenant_id_idx").using("btree", table.tenantId.asc().nullsLast().op("text_ops")),
	index("Kudo_toUserId_idx").using("btree", table.toUserId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.fromUserId],
			foreignColumns: [user.id],
			name: "Kudo_fromUserId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.toUserId],
			foreignColumns: [user.id],
			name: "Kudo_toUserId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
	foreignKey({
			columns: [table.tenantId],
			foreignColumns: [tenant.id],
			name: "Kudo_tenant_id_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);

export const passwordResetToken = pgTable("PasswordResetToken", {
	id: text().primaryKey().notNull(),
	userId: text().notNull(),
	tokenHash: text().notNull(),
	expiresAt: timestamp({ precision: 3, mode: 'string' }).notNull(),
	usedAt: timestamp({ precision: 3, mode: 'string' }),
	createdAt: timestamp({ precision: 3, mode: 'string' }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
	uniqueIndex("PasswordResetToken_tokenHash_key").using("btree", table.tokenHash.asc().nullsLast().op("text_ops")),
	index("PasswordResetToken_userId_idx").using("btree", table.userId.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: "PasswordResetToken_userId_fkey"
		}).onUpdate("cascade").onDelete("cascade"),
]);
