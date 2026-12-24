import { NextResponse } from "next/server"
import { clearAuthCookies } from "@/lib/auth/session"
import { publicRequestUrl } from "@/lib/public-request-url"

/**
 * GET so `redirect()` from a Server Component (the DAL's verifySession) can
 * target it directly. Route Handlers can mutate cookies where Server
 * Components can't — see clearAuthCookies()'s doc comment — so this is what
 * actually clears the stale access/refresh cookies before landing on
 * /login. Without this hop, an expired refresh token left proxy.ts seeing a
 * cookie that was never cleared, which kept bouncing /login back to
 * /dashboard (ERR_TOO_MANY_REDIRECTS).
 */
export async function GET(request: Request) {
  await clearAuthCookies()
  const requestUrl = publicRequestUrl(request)
  const loginUrl = new URL("/login", requestUrl)
  // Carry the caller's reason code through, so the logout shows why.
  const reason = requestUrl.searchParams.get("reason")
  if (reason && /^[a-z_]{1,40}$/.test(reason)) loginUrl.searchParams.set("reason", reason)
  return NextResponse.redirect(loginUrl)
}
