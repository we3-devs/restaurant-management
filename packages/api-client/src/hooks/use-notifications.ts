import { useEffect, useRef } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { apiClient } from "../client"
import { acquireKdsSocket, releaseKdsSocket, useKdsSocketConnected } from "../realtime/kds-socket"
import { useQueryPollingEnabled } from "../query-provider"
import { playNewOrderSound, playNotificationChime } from "../realtime/notification-sound"
import { queryKeys } from "../query-keys"
import { toQueryString, type PaginatedResponse } from "../types"
import { useNotificationAlertPreferences } from "./use-settings"
import {
  NOTIFICATION_TOAST_VARIANT,
  TOAST_EVEN_IF_SELF,
  type NotificationPriority,
  type NotificationType,
} from "@rms/validators/notifications"

// A distinct sound plays for these — a new order arriving is the one alert
// staff need to notice over background noise, so it gets its own audio file
// instead of the generic chime every other notification type shares.
const NEW_ORDER_NOTIFICATION_TYPES: NotificationType[] = ["order_sent", "guest_order_placed"]

// A guest checking in isn't as urgent as a new order, so it shares the
// generic chime rather than getting its own audio file — but still gated by
// its own admin-configurable on/off toggle (enableCheckInSound).
const CHECK_IN_NOTIFICATION_TYPES: NotificationType[] = ["guest_checked_in"]

// Multiple API instances can emit the same persisted event during a retry.
// Keep one client-side delivery per notification id so it produces one toast.
const recentlyHandledNotificationIds = new Map<string, number>()

function isDuplicateNotificationEvent(outletId: number, id: number): boolean {
  const now = Date.now()
  for (const [key, handledAt] of recentlyHandledNotificationIds) {
    if (handledAt < now - 5 * 60_000) recentlyHandledNotificationIds.delete(key)
  }
  const key = `${outletId}:${id}`
  if (recentlyHandledNotificationIds.has(key)) return true
  recentlyHandledNotificationIds.set(key, now)
  return false
}

export interface AppNotification {
  id: number
  outletId: number
  type: NotificationType
  title: string
  body: string | null
  tableName: string | null
  orderId: number | null
  readAt: string | null
  priority: NotificationPriority
  archivedAt: string | null
  actorUserId: number | null
  createdAt: string
}

export interface NotificationsFeed extends PaginatedResponse<AppNotification> {
  unreadCount: number
}

export interface ListNotificationsParams {
  outletId?: number | null
  page?: number
  limit?: number
  type?: NotificationType
  priority?: NotificationPriority
  read?: boolean
  archived?: boolean
  search?: string
}

export function useNotifications(params: ListNotificationsParams) {
  const { outletId, ...rest } = params
  const realtimeConnected = useKdsSocketConnected()
  const pollingEnabled = useQueryPollingEnabled()

  return useQuery({
    queryKey: queryKeys.notifications.list(params),
    queryFn: () =>
      apiClient<NotificationsFeed>(
        `/notifications${toQueryString({ outletId: outletId ?? undefined, ...rest })}`,
      ),
    enabled: !!outletId && outletId > 0,
    placeholderData: keepPreviousData,
    // Safety net for the (rare) case the /kds socket in
    // useNotificationsRealtime never connects or drops silently — without
    // this, the bell only ever refreshes on mount (refetchOnWindowFocus/
    // refetchOnReconnect are both off globally, see query-provider.tsx).
    refetchInterval: pollingEnabled && !realtimeConnected ? 60_000 : false,
  })
}

export function useUnreadNotificationCount(outletId: number | null) {
  return useQuery({
    queryKey: queryKeys.notifications.unreadCount(outletId),
    queryFn: () => apiClient<{ count: number }>(`/notifications/unread-count?outletId=${outletId}`),
    enabled: !!outletId && outletId > 0,
  })
}

function useInvalidateNotifications() {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all })
  }
}

export function useMarkNotificationRead() {
  const invalidate = useInvalidateNotifications()
  return useMutation({
    mutationFn: (id: number) =>
      apiClient<AppNotification>(`/notifications/${id}/read`, { method: "POST" }),
    onSuccess: invalidate,
  })
}

export function useMarkAllNotificationsRead(outletId: number | null) {
  const invalidate = useInvalidateNotifications()
  return useMutation({
    mutationFn: () =>
      apiClient<{ count: number }>("/notifications/read-all", {
        method: "POST",
        body: JSON.stringify({ outletId }),
      }),
    onSuccess: invalidate,
  })
}

export function useArchiveNotification() {
  const invalidate = useInvalidateNotifications()
  return useMutation({
    mutationFn: (id: number) =>
      apiClient<AppNotification>(`/notifications/${id}/archive`, { method: "POST" }),
    onSuccess: invalidate,
  })
}

export function useUnarchiveNotification() {
  const invalidate = useInvalidateNotifications()
  return useMutation({
    mutationFn: (id: number) =>
      apiClient<AppNotification>(`/notifications/${id}/unarchive`, { method: "POST" }),
    onSuccess: invalidate,
  })
}

export function useDeleteNotification() {
  const invalidate = useInvalidateNotifications()
  return useMutation({
    mutationFn: (id: number) => apiClient<void>(`/notifications/${id}`, { method: "DELETE" }),
    onSuccess: invalidate,
  })
}

export interface NotificationPreferences {
  emailEnabled: boolean
  smsEnabled: boolean
  pushEnabled: boolean
  mutedTypes: NotificationType[]
}

export function useNotificationPreferences() {
  return useQuery({
    queryKey: queryKeys.notifications.preferences(),
    queryFn: () => apiClient<NotificationPreferences>("/notifications/preferences"),
  })
}

export function useUpdateNotificationPreferences() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Partial<NotificationPreferences>) =>
      apiClient<NotificationPreferences>("/notifications/preferences", {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => queryClient.setQueryData(queryKeys.notifications.preferences(), data),
  })
}

export function usePushPublicKey() {
  return useQuery({
    queryKey: queryKeys.notifications.pushPublicKey(),
    queryFn: () => apiClient<{ publicKey: string | null; configured: boolean }>("/notifications/push/public-key"),
    staleTime: Infinity,
  })
}

export function useSubscribePush() {
  return useMutation({
    mutationFn: (input: { endpoint: string; p256dh: string; auth: string; app: "operational" | "dashboard" }) =>
      apiClient<void>("/notifications/push/subscribe", { method: "POST", body: JSON.stringify(input) }),
  })
}

export function useUnsubscribePush() {
  return useMutation({
    mutationFn: (endpoint: string) =>
      apiClient<void>("/notifications/push/subscribe", { method: "DELETE", body: JSON.stringify({ endpoint }) }),
  })
}

/**
 * Keeps the notification feed fresh via the shared /kds websocket and pops a
 * toast for realtime events — the persistent history lives in the
 * Notification Center; this is just the "immediate feedback" half described
 * in the toast-flow requirement. Self-triggered events are skipped (the
 * mutation that caused them already shows its own success/error toast)
 * except for the explicit allowlist (e.g. payment_received).
 */
export function useNotificationsRealtime(
  outletId: number | null,
  currentUserId?: number,
  showToast = true,
): void {
  const invalidate = useInvalidateNotifications()

  // Admin-configurable (Settings > Notifications) sound on/off toggles. Read
  // via a ref inside the socket handler below so a settings change doesn't
  // force the socket subscription to tear down and reconnect.
  const { data: alertPreferences } = useNotificationAlertPreferences()
  const alertPreferencesRef = useRef(alertPreferences)
  alertPreferencesRef.current = alertPreferences

  useEffect(() => {
    if (!outletId) return

    const socket = acquireKdsSocket()
    const onNotificationCreated = (notification: AppNotification) => {
      if (isDuplicateNotificationEvent(notification.outletId, notification.id)) return
      invalidate()
      const isSelf = currentUserId !== undefined && notification.actorUserId === currentUserId
      if (!showToast || (isSelf && !TOAST_EVEN_IF_SELF.includes(notification.type))) {
        return
      }
      const prefs = alertPreferencesRef.current
      if (NEW_ORDER_NOTIFICATION_TYPES.includes(notification.type)) {
        if (prefs?.enableNewOrderSound !== false) playNewOrderSound()
      } else if (CHECK_IN_NOTIFICATION_TYPES.includes(notification.type)) {
        if (prefs?.enableCheckInSound !== false) playNotificationChime()
      } else {
        playNotificationChime()
      }
      const variant = NOTIFICATION_TOAST_VARIANT[notification.type] ?? "info"
      toast[variant](notification.title, { description: notification.body ?? undefined })
    }

    socket.on("notification.created", onNotificationCreated)

    return () => {
      socket.off("notification.created", onNotificationCreated)
      releaseKdsSocket()
    }
    // invalidate's identity changes every render (useInvalidateNotifications
    // isn't memoized) — omitted deliberately so this effect only re-runs on
    // an actual outlet/user change, not every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId, currentUserId])
}
