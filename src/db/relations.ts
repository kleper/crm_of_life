import { relations } from "drizzle-orm/relations";
import { user, apiKey, tenant, tenantUser, account, session, project, budget, userReward, task, category, recurringTaskTemplate, userAchievement, achievement, contact, contactInteraction, financeCategory, transaction, contactCategory, userStats, taskCollaborator, subtask, pushSubscription, notification, recurringSubtaskTemplate, kudo, passwordResetToken } from "./schema";

export const apiKeyRelations = relations(apiKey, ({one}) => ({
	user: one(user, {
		fields: [apiKey.userId],
		references: [user.id]
	}),
	tenant: one(tenant, {
		fields: [apiKey.tenantId],
		references: [tenant.id]
	}),
}));

export const userRelations = relations(user, ({many}) => ({
	apiKeys: many(apiKey),
	tenantUsers: many(tenantUser),
	accounts: many(account),
	sessions: many(session),
	userRewards: many(userReward),
	tasks_assignedTo: many(task, {
		relationName: "task_assignedTo_user_id"
	}),
	tasks_createdByUserId: many(task, {
		relationName: "task_createdByUserId_user_id"
	}),
	userAchievements: many(userAchievement),
	contactInteractions: many(contactInteraction),
	transactions: many(transaction),
	contacts: many(contact),
	userStats: many(userStats),
	taskCollaborators: many(taskCollaborator),
	subtasks_assignedToUserId: many(subtask, {
		relationName: "subtask_assignedToUserId_user_id"
	}),
	subtasks_completedByUserId: many(subtask, {
		relationName: "subtask_completedByUserId_user_id"
	}),
	pushSubscriptions: many(pushSubscription),
	notifications: many(notification),
	kudos_fromUserId: many(kudo, {
		relationName: "kudo_fromUserId_user_id"
	}),
	kudos_toUserId: many(kudo, {
		relationName: "kudo_toUserId_user_id"
	}),
	passwordResetTokens: many(passwordResetToken),
}));

export const tenantRelations = relations(tenant, ({many}) => ({
	apiKeys: many(apiKey),
	tenantUsers: many(tenantUser),
	projects: many(project),
	tasks: many(task),
	categories: many(category),
	userAchievements: many(userAchievement),
	contactInteractions: many(contactInteraction),
	financeCategories: many(financeCategory),
	transactions: many(transaction),
	contacts: many(contact),
	userStats: many(userStats),
	contactCategories: many(contactCategory),
	kudos: many(kudo),
}));

export const tenantUserRelations = relations(tenantUser, ({one}) => ({
	tenant: one(tenant, {
		fields: [tenantUser.tenantId],
		references: [tenant.id]
	}),
	user: one(user, {
		fields: [tenantUser.userId],
		references: [user.id]
	}),
}));

export const accountRelations = relations(account, ({one}) => ({
	user: one(user, {
		fields: [account.userId],
		references: [user.id]
	}),
}));

export const sessionRelations = relations(session, ({one}) => ({
	user: one(user, {
		fields: [session.userId],
		references: [user.id]
	}),
}));

export const projectRelations = relations(project, ({one, many}) => ({
	tenant: one(tenant, {
		fields: [project.tenantId],
		references: [tenant.id]
	}),
	budgets: many(budget),
	tasks: many(task),
}));

export const budgetRelations = relations(budget, ({one}) => ({
	project: one(project, {
		fields: [budget.projectId],
		references: [project.id]
	}),
}));

export const userRewardRelations = relations(userReward, ({one}) => ({
	user: one(user, {
		fields: [userReward.userId],
		references: [user.id]
	}),
}));

export const taskRelations = relations(task, ({one, many}) => ({
	project: one(project, {
		fields: [task.projectId],
		references: [project.id]
	}),
	user_assignedTo: one(user, {
		fields: [task.assignedTo],
		references: [user.id],
		relationName: "task_assignedTo_user_id"
	}),
	tenant: one(tenant, {
		fields: [task.tenantId],
		references: [tenant.id]
	}),
	category: one(category, {
		fields: [task.categoryId],
		references: [category.id]
	}),
	user_createdByUserId: one(user, {
		fields: [task.createdByUserId],
		references: [user.id],
		relationName: "task_createdByUserId_user_id"
	}),
	recurringTaskTemplate: one(recurringTaskTemplate, {
		fields: [task.recurringTemplateId],
		references: [recurringTaskTemplate.id]
	}),
	taskCollaborators: many(taskCollaborator),
	subtasks: many(subtask),
}));

export const categoryRelations = relations(category, ({one, many}) => ({
	tasks: many(task),
	tenant: one(tenant, {
		fields: [category.tenantId],
		references: [tenant.id]
	}),
	recurringTaskTemplates: many(recurringTaskTemplate),
}));

export const recurringTaskTemplateRelations = relations(recurringTaskTemplate, ({one, many}) => ({
	tasks: many(task),
	category: one(category, {
		fields: [recurringTaskTemplate.categoryId],
		references: [category.id]
	}),
	recurringSubtaskTemplates: many(recurringSubtaskTemplate),
}));

export const userAchievementRelations = relations(userAchievement, ({one}) => ({
	user: one(user, {
		fields: [userAchievement.userId],
		references: [user.id]
	}),
	achievement: one(achievement, {
		fields: [userAchievement.achievementId],
		references: [achievement.id]
	}),
	tenant: one(tenant, {
		fields: [userAchievement.tenantId],
		references: [tenant.id]
	}),
}));

export const achievementRelations = relations(achievement, ({many}) => ({
	userAchievements: many(userAchievement),
}));

export const contactInteractionRelations = relations(contactInteraction, ({one}) => ({
	contact: one(contact, {
		fields: [contactInteraction.contactId],
		references: [contact.id]
	}),
	tenant: one(tenant, {
		fields: [contactInteraction.tenantId],
		references: [tenant.id]
	}),
	user: one(user, {
		fields: [contactInteraction.createdByUserId],
		references: [user.id]
	}),
}));

export const contactRelations = relations(contact, ({one, many}) => ({
	contactInteractions: many(contactInteraction),
	tenant: one(tenant, {
		fields: [contact.tenantId],
		references: [tenant.id]
	}),
	user: one(user, {
		fields: [contact.createdByUserId],
		references: [user.id]
	}),
	contactCategory: one(contactCategory, {
		fields: [contact.contactCategoryId],
		references: [contactCategory.id]
	}),
}));

export const financeCategoryRelations = relations(financeCategory, ({one, many}) => ({
	tenant: one(tenant, {
		fields: [financeCategory.tenantId],
		references: [tenant.id]
	}),
	transactions: many(transaction),
}));

export const transactionRelations = relations(transaction, ({one}) => ({
	financeCategory: one(financeCategory, {
		fields: [transaction.financeCategoryId],
		references: [financeCategory.id]
	}),
	tenant: one(tenant, {
		fields: [transaction.tenantId],
		references: [tenant.id]
	}),
	user: one(user, {
		fields: [transaction.createdByUserId],
		references: [user.id]
	}),
}));

export const contactCategoryRelations = relations(contactCategory, ({one, many}) => ({
	contacts: many(contact),
	tenant: one(tenant, {
		fields: [contactCategory.tenantId],
		references: [tenant.id]
	}),
}));

export const userStatsRelations = relations(userStats, ({one}) => ({
	user: one(user, {
		fields: [userStats.userId],
		references: [user.id]
	}),
	tenant: one(tenant, {
		fields: [userStats.tenantId],
		references: [tenant.id]
	}),
}));

export const taskCollaboratorRelations = relations(taskCollaborator, ({one}) => ({
	task: one(task, {
		fields: [taskCollaborator.taskId],
		references: [task.id]
	}),
	user: one(user, {
		fields: [taskCollaborator.userId],
		references: [user.id]
	}),
}));

export const subtaskRelations = relations(subtask, ({one}) => ({
	task: one(task, {
		fields: [subtask.taskId],
		references: [task.id]
	}),
	user_assignedToUserId: one(user, {
		fields: [subtask.assignedToUserId],
		references: [user.id],
		relationName: "subtask_assignedToUserId_user_id"
	}),
	user_completedByUserId: one(user, {
		fields: [subtask.completedByUserId],
		references: [user.id],
		relationName: "subtask_completedByUserId_user_id"
	}),
}));

export const pushSubscriptionRelations = relations(pushSubscription, ({one}) => ({
	user: one(user, {
		fields: [pushSubscription.userId],
		references: [user.id]
	}),
}));

export const notificationRelations = relations(notification, ({one}) => ({
	user: one(user, {
		fields: [notification.userId],
		references: [user.id]
	}),
}));

export const recurringSubtaskTemplateRelations = relations(recurringSubtaskTemplate, ({one}) => ({
	recurringTaskTemplate: one(recurringTaskTemplate, {
		fields: [recurringSubtaskTemplate.recurringTaskTemplateId],
		references: [recurringTaskTemplate.id]
	}),
}));

export const kudoRelations = relations(kudo, ({one}) => ({
	user_fromUserId: one(user, {
		fields: [kudo.fromUserId],
		references: [user.id],
		relationName: "kudo_fromUserId_user_id"
	}),
	user_toUserId: one(user, {
		fields: [kudo.toUserId],
		references: [user.id],
		relationName: "kudo_toUserId_user_id"
	}),
	tenant: one(tenant, {
		fields: [kudo.tenantId],
		references: [tenant.id]
	}),
}));

export const passwordResetTokenRelations = relations(passwordResetToken, ({one}) => ({
	user: one(user, {
		fields: [passwordResetToken.userId],
		references: [user.id]
	}),
}));