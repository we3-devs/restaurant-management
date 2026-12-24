import { NextRequest, NextResponse } from "next/server"
import {
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  authCookieAttributes,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
} from "@/lib/auth/session"
import { isAllowedTenantHost, tenantHeaders } from "@rms/auth/tenant"
import { backendUrl, misconfiguredResponse, missingSettings } from "@rms/auth/config"
import { publicRequestUrl } from "@/lib/public-request-url"

// Routes that must be reachable without a (staff) session. /guest (QR
// ordering, its own customer-JWT auth) moved to operational-web along with
// the rest of the customer-facing flows, so only /login remains here.
const AUTH_ROUTES = ["/login"]

function isAuthRoute(pathname: string): boolean {
  return AUTH_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))
}

/** Decodes a JWT's exp claim without verifying the signature — only used to decide whether a proactive refresh is worth attempting; the backend is the real authority. */
function accessTokenExpiresAt(token: string): number | null {
  const payload = token.split(".")[1]
  if (!payload) return null
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"))
    const { exp } = JSON.parse(json) as { exp?: number }
    return typeof exp === "number" ? exp * 1000 : null
  } catch {
    return null
  }
}

interface RefreshedTokens {
  accessToken: string
  refreshToken: string
}

// Dedupes concurrent refreshes for the same refresh token within this server
// instance, so a navigation's parallel RSC/prefetch requests make one
// backend call instead of one each. The refresh token itself is a stable
// session credential (see AuthService.refresh), so a duplicate refresh that
// slips past this — from another instance, say — is harmless, just wasted.
// Keyed by token so every logged-in staff member gets their own entry.
const refreshInFlight = new Map<string, Promise<RefreshedTokens | null>>()

async function refreshTokens(refreshToken: string, tenantSlug?: string | null): Promise<RefreshedTokens | null> {
  const existing = refreshInFlight.get(refreshToken)
  if (existing) return existing
  const promise = fetch(`${backendUrl()}/api/auth/refresh`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(tenantSlug ? { "X-Tenant-Slug": tenantSlug } : {}),
    },
    body: JSON.stringify({ refreshToken }),
    cache: "no-store",
  })
    .then(async (response) => {
      if (response.ok) return (await response.json()) as RefreshedTokens
      console.warn(`[auth] proxy refresh rejected: ${response.status} ${(await response.text().catch(() => "")).slice(0, 200)}`)
      return null
    })
    .catch((error: unknown) => {
      console.warn(`[auth] proxy refresh failed: ${error instanceof Error ? error.message : String(error)}`)
      return null
    })
    .finally(() => {
      refreshInFlight.delete(refreshToken)
    })
  refreshInFlight.set(refreshToken, promise)
  return promise
}

/**
 * Optimistic-only check (cookie presence, no backend call — Proxy must stay
 * fast, per Next's docs). The real check is verifySession() in the DAL,
 * called from (dashboard)/layout.tsx.
 */
export async function proxy(request: NextRequest) {
  const publicUrl = publicRequestUrl(request)
  if (!isAllowedTenantHost(request.headers.get("host"), "staff")) {
    return new NextResponse("Unknown tenant host", { status: 421, headers: { "Cache-Control": "no-store" } })
  }
  // No fallback URLs: a missing setting is shown on every page and API
  // response rather than silently pointing the app at some other backend.
  const missing = missingSettings({
    BACKEND_INTERNAL_URL: process.env.BACKEND_INTERNAL_URL,
    NEXT_PUBLIC_BACKEND_WS_URL: process.env.NEXT_PUBLIC_BACKEND_WS_URL,
  })
  if (missing.length > 0) return misconfiguredResponse(request.nextUrl.pathname, missing)
  // PWA assets must be fetched before authentication redirects. In particular,
  // redirecting /sw.js to /login makes service-worker registration fail because
  // the browser receives HTML instead of JavaScript.
  const { pathname } = request.nextUrl
  if (pathname === "/sw.js" || pathname === "/manifest.json" || pathname === "/favicon.ico" || pathname.startsWith("/icons/")) {
    return NextResponse.next({ request: { headers: tenantHeaders(request) } })
  }
  // Access token cookie is short-lived (15min) and expires long before the
  // refresh token; checking only the access token would bounce an idle user
  // to /login even though their session is silently renewable in the DAL.
  const hasSession = Boolean(
    request.cookies.get(ACCESS_TOKEN_COOKIE)?.value ?? request.cookies.get(REFRESH_TOKEN_COOKIE)?.value,
  )
  // API proxy routes still need tenant context, but authentication is handled
  // by the backend/session wrapper instead of an edge redirect.
  if (pathname.startsWith("/api/")) {
    return NextResponse.next({ request: { headers: tenantHeaders(request) } })
  }
  const isAuth = isAuthRoute(pathname)

  // Credential query parameters are never valid login state. Strip them at
  // the edge so they cannot persist in the address bar or be rendered into a
  // page after a native/old login form submission.
  if (isAuth && (request.nextUrl.searchParams.has("email") || request.nextUrl.searchParams.has("password"))) {
    const cleanUrl = publicUrl
    cleanUrl.search = ""
    return NextResponse.redirect(cleanUrl)
  }

  if (!hasSession && !isAuth) {
    // Tag the redirect so an unexpected logout explains itself: no auth
    // cookie arrived with this request at all. site says where the
    // navigation came from (same-origin, cross-site, none for typed/bookmarked).
    const loginUrl = new URL("/login", publicUrl)
    loginUrl.searchParams.set("reason", "no_session")
    const site = request.headers.get("sec-fetch-site")
    if (site) loginUrl.searchParams.set("site", site)
    return NextResponse.redirect(loginUrl)
  }

  // "/" itself renders app/page.tsx, which does the real (backend-verified)
  // permission check and sends admins to /dashboard, everyone else to
  // /staff — proxy can't make that call itself, it only knows a cookie is
  // present.
  // Do not bounce /login merely because a cookie exists. The cookie may be
  // expired, revoked, or left over from a different cookie domain; the real
  // session check happens in the protected layout and must be recoverable.
  if (hasSession && isAuth && pathname !== "/login") {
    return NextResponse.redirect(new URL("/", publicUrl))
  }

  // Proactively refresh the access token here, before any Server Component
  // renders. Server Components can only READ cookies — the DAL's own
  // refresh-on-401 fallback (session-fetch.ts) cannot persist a renewed
  // token when it fires mid-render, so an idle tab's access token cookie
  // just kept going stale forever and the session silently died a couple of
  // navigations later when the (already-rotated) refresh token was reused.
  // Middleware is the one place that can both read the incoming request's
  // cookies and reliably write Set-Cookie for the response, so it's the
  // right place to keep this cookie alive.
  let refreshedTokens: RefreshedTokens | null = null
  if (hasSession && !isAuth) {
    const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value
    const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value
    const expiresAt = accessToken ? accessTokenExpiresAt(accessToken) : null
    const needsRefresh = Boolean(refreshToken) && (!accessToken || expiresAt === null || expiresAt < Date.now() + 10_000)
    if (needsRefresh && refreshToken) {
      refreshedTokens = await refreshTokens(refreshToken, tenantHeaders(request).get("x-tenant-slug"))
      if (refreshedTokens) {
        // Forward the new cookie to this request too, so the Server
        // Components rendered right after this middleware see a valid
        // access token instead of the stale one that triggered the refresh.
        request.cookies.set(ACCESS_TOKEN_COOKIE, refreshedTokens.accessToken)
        request.cookies.set(REFRESH_TOKEN_COOKIE, refreshedTokens.refreshToken)
      }
    }
  }

  // Forward the pathname to server components (layout.tsx route guards read
  // it via headers()) since there's no other reliable way to get it there.
  const requestHeaders = tenantHeaders(request)
  requestHeaders.set("x-pathname", pathname)
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  if (refreshedTokens) {
    response.cookies.set(ACCESS_TOKEN_COOKIE, refreshedTokens.accessToken, authCookieAttributes(ACCESS_TOKEN_MAX_AGE_SECONDS))
    response.cookies.set(REFRESH_TOKEN_COOKIE, refreshedTokens.refreshToken, authCookieAttributes(REFRESH_TOKEN_MAX_AGE_SECONDS))
  }
  return response
}

export const config = {
  // _next/webpack-hmr must stay excluded too: it's a WebSocket upgrade
  // request, and this proxy redirecting it to /login (as it would any other
  // unauthenticated non-API path) returns a redirect instead of a 101
  // response. In dev, Next's client bootstrap calls hydrate() from inside
  // its HMR-socket setup, so that failed upgrade throws before hydrateRoot()
  // ever runs — the page never becomes interactive (forms silently fall
  // back to native submission) even though it looks fully rendered.
  matcher: ["/((?!_next/static|_next/image|_next/webpack-hmr|favicon.ico).*)"],
}
