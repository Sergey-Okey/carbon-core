export type ReminderSource =
  | { scope: 'personal'; taskId: string }
  | { scope: 'shared'; boardId: string; taskId: string }

export interface ReminderSubscription {
  id: string
  source: ReminderSource
  enabled: boolean
  revision: number
}

export interface ReminderSubscriptionUpdate {
  source: ReminderSource
  enabled: boolean
  expectedRevision: number
}

export interface NotificationPreferences {
  enabled: boolean
  revision: number
}

export interface NotificationPreferencesUpdate {
  enabled: boolean
  expectedRevision: number
}

export type ReminderSchedule =
  | { kind: 'once'; date: string; time: string; timezone: string }
  | { kind: 'daily'; time: string; timezone: string }

export type ReminderStage = 'before' | 'due'
export type ReminderEventStatus = 'pending' | 'leased' | 'retry' | 'delivered' | 'cancelled' | 'expired' | 'failed'

export interface ReminderOccurrence {
  occurrenceDate: string
  dueAt: number
  beforeAt: number
}

export interface ReminderCompletion {
  taskId: string
  at: number
  dateKey?: string
}

export interface StoredReminderSubscription extends ReminderSubscription {
  userId: string
  scheduleFingerprint: string | null
  scheduleRevision: number
  membershipJoinedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ReminderEvent {
  id: string
  subscriptionId: string
  userId: string
  source: ReminderSource
  occurrenceDate: string
  stage: ReminderStage
  fireAt: string
  scheduleFingerprint: string
  scheduleRevision: number
  subscriptionRevision: number
  preferenceRevision: number
  status: ReminderEventStatus
  attempts: number
  nextRetryAt: string | null
  leaseUntil: string | null
  leaseToken: string | null
  deliveredAt: string | null
  createdAt: string
  updatedAt: string
}
