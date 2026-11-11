export type NotificationType = 'info' | 'success' | 'warning' | 'error'
export type NotificationCategory = 'system' | 'user'
export type InboxActionKind = 'accept-friend' | 'open-board'

export interface NotificationAction {
  label: string
  handler: () => void
}

export type ToastStepStatus = 'done' | 'current' | 'upcoming'

export interface ToastState {
  steps: ToastStepStatus[]
  status?: string
}

export interface ToastNotification {
  id: string
  type: NotificationType
  message: string
  title?: string
  state?: ToastState
  duration: number
  createdAt: string
  action?: NotificationAction
}


export interface InboxNotification {
  id: string
  type: NotificationType
  category: NotificationCategory
  message: string
  createdAt: string
  read: boolean
  important: boolean
  title?: string
  detail?: string
  actionKind?: InboxActionKind
  actionId?: string
  actionLabel?: string
}

export type ToastOptions = {
  type?: NotificationType
  message: string
  title?: string
  state?: ToastState
  duration?: number
  action?: NotificationAction
}

export type PushOptions = {
  type?: NotificationType
  message: string
  category?: NotificationCategory
  title?: string
  detail?: string
  important?: boolean
  toast?: boolean
  duration?: number
  action?: NotificationAction
  actionKind?: InboxActionKind
  actionId?: string
  actionLabel?: string
  silent?: boolean
}

export type NotifyOptions = {
  persist?: boolean
  important?: boolean
  silent?: boolean
  category?: NotificationCategory
  title?: string
  detail?: string
  duration?: number
  action?: NotificationAction
}
