import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { getCurrentUser } from "@rms/auth/dal"
import { CurrentUserProvider } from "@rms/auth/current-user-context"
import { findRequiredPermission, getLandingPath, hasRoutePermission } from "@rms/auth/route-access"
import { ActiveOutletProvider } from "@rms/api-client/outlet/active-outlet-context"
import { QueryProvider } from "@rms/api-client/query-provider"
import { RealtimeInvalidationProvider } from "@rms/api-client/realtime-invalidation-provider"
import { AccessDenied } from "@rms/ui/access-denied"
import { StaffHeader } from "./staff-header"
import { StaffTabBar } from "./staff-tab-bar"
import { StaffOfflineBanner } from "./staff-offline-banner"
import { OpeningBalanceGate } from "./opening-balance-gate"
import { isStaffRouteBlockedForRole, staffRoutePermissions } from "./nav-items"
import { OperationalBreadcrumbs } from "../operational-breadcrumbs"

/**
 * Mobile-first shell for kitchen/waiter staff — separate from
 * (dashboard)'s desktop sidebar shell (see AGENTS.md audit notes). Auth
 * gating mirrors (dashboard)/layout.tsx exactly: getCurrentUser() redirects
 * to /login on an invalid session, and everything below reads the result
 * from CurrentUserProvider instead of re-fetching. Route-level permission
 * checks also mirror (dashboard)/layout.tsx — the tab bar only hides items,
 * it doesn't stop a direct URL hit.
 */
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()

  const pathname = (await headers()).get("x-pathname") ?? ""

  // Mirrors (dashboard)/layout.tsx's cross-app bounce, other direction: a
  // dashboard-only user who lands on "/operational/staff" — the entry
  // point root page.tsx redirects everyone to — belongs in dashboard-web
  // instead. A user with hasBothPortals explicitly chose this app (e.g. via
  // the operational-web login page or the portal switcher), so they stay put
  // even though getLandingPath() would otherwise collapse them to dashboard.
  // Deep links into other staff/* routes are unaffected, same as the
  // dashboard-web equivalent.
  if (pathname === "/operational/staff" && !user.hasBothPortals && getLandingPath(user) === "/dashboard") {
    redirect("/dashboard")
  }

  const requiredPermission = findRequiredPermission(pathname, staffRoutePermissions)
  const allowed = hasRoutePermission(user, requiredPermission) && !isStaffRouteBlockedForRole(pathname, user)

  return (
    <QueryProvider persist userId={user.id} pollingEnabled={false}>
      <CurrentUserProvider user={user}>
        <ActiveOutletProvider>
          <RealtimeInvalidationProvider />
          <OpeningBalanceGate required={user.permissions.includes("cash-register.opening-balance.manage")} />
          <div
            className="flex h-dvh flex-col overflow-hidden bg-background"
            style={{
              paddingLeft: "env(safe-area-inset-left)",
              paddingRight: "env(safe-area-inset-right)",
            }}
          >
            <StaffHeader />
            <StaffOfflineBanner />
            <main className={`flex min-h-0 flex-1 flex-col p-3 ${pathname.startsWith("/operational/staff/tables") || pathname.startsWith("/operational/staff/transactions") ? "overflow-hidden" : "overflow-y-auto"}`}>
              <OperationalBreadcrumbs />
              {allowed ? children : <AccessDenied />}
            </main>
            <StaffTabBar />
          </div>
        </ActiveOutletProvider>
      </CurrentUserProvider>
    </QueryProvider>
  )
}
