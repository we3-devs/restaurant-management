import { io, type Socket } from "socket.io-client"
import { useSyncExternalStore } from "react"
import { apiClient } from "../client"

// No fallback: proxy.ts refuses to serve the app while this is unset.
const BACKEND_WS_URL = process.env.NEXT_PUBLIC_BACKEND_WS_URL

/**
 * The browser only ever holds an httpOnly auth cookie (see
 * lib/auth/session.ts), never the JWT itself, so the socket handshake can't
 * use a normal Authorization header. Instead it redeems a short-lived
 * one-time ticket minted server-side by POST /auth/ws-ticket (proxied
 * through /api/backend, which already attaches the cookie-derived token).
 */
async function fetchWsTicket(): Promise<string> {
  const { ticket } = await apiClient<{ ticket: string }>("/auth/ws-ticket", { method: "POST" })
  return ticket
}

let sharedSocket: Socket | null = null
let refCount = 0
let connected = false
let connectionState: "idle" | "connecting" | "connected" | "disconnected" = "idle"
const statusListeners = new Set<() => void>()

function setConnectionState(
  next: "idle" | "connecting" | "connected" | "disconnected",
  reason?: string,
): void {
  if (connectionState === next) return
  connectionState = next

  if (next === "connected") {
    console.info("[realtime] kds socket connected")
  } else if (next === "disconnected") {
    console.warn(`[realtime] kds socket disconnected${reason ? `: ${reason}` : ""}`)
  } else if (next === "connecting") {
    console.info("[realtime] kds socket connecting")
  }

  const nextConnected = next === "connected"
  if (connected === nextConnected) return
  connected = nextConnected
  for (const listener of statusListeners) listener()
}

/** True only when the authenticated /kds Socket.IO connection is established. */
export function isKdsSocketConnected(): boolean {
  return connected
}

/** React hook used by query fallbacks; unlike navigator.onLine this reflects the actual realtime transport. */
export function useKdsSocketConnected(): boolean {
  return useSyncExternalStore(
    (listener) => {
      statusListeners.add(listener)
      return () => statusListeners.delete(listener)
    },
    () => connected,
    () => false,
  )
}

/**
 * One shared /kds connection per tab, ref-counted across every consumer
 * (notification bell, kitchen realtime, the global invalidation provider —
 * previously each opened its own socket independently).
 *
 * `auth` is a function, not a static `{ ticket }` object — Socket.IO calls
 * it fresh before *every* connection attempt, including automatic
 * reconnects. The ws-ticket is single-use server-side (redeemed and
 * deleted on first handshake, see kitchen-tickets.gateway.ts), so a static
 * captured ticket would make every reconnect after any transient drop
 * retry with an already-dead ticket, get disconnected, and back off
 * (Socket.IO's default reconnectionDelayMax is 5000ms) — that's what
 * produced the reported multi-second notification delays.
 */
export function acquireKdsSocket(): Socket {
  if (!sharedSocket) {
    if (!BACKEND_WS_URL) throw new Error("NEXT_PUBLIC_BACKEND_WS_URL is not set")
    sharedSocket = io(`${BACKEND_WS_URL}/kds`, {
      autoConnect: false,
      transports: ["websocket"],
      auth: (cb) => {
        fetchWsTicket()
          .then((ticket) => cb({ ticket }))
          .catch(() => cb({}))
      },
    })
    sharedSocket.on("connect", () => setConnectionState("connected"))
    sharedSocket.on("disconnect", (reason) =>
      setConnectionState("disconnected", reason),
    )
    sharedSocket.on("connect_error", (error) =>
      setConnectionState("disconnected", `connect error: ${error.message}`),
    )
  }
  refCount += 1
  if (!sharedSocket.connected && !sharedSocket.active) {
    setConnectionState("connecting")
    sharedSocket.connect()
  }
  return sharedSocket
}

/** Pairs with acquireKdsSocket() — call once per consumer on cleanup. */
export function releaseKdsSocket(): void {
  refCount = Math.max(0, refCount - 1)
  if (refCount === 0 && sharedSocket) {
    setConnectionState("disconnected", "last consumer released the socket")
    sharedSocket.disconnect()
    sharedSocket = null
  }
}
