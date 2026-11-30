import { NextRequest, NextResponse } from "next/server"
import { resolveTenantHost } from "@rms/auth/tenant"
import { publicApiUrl } from "@rms/auth/config"
import { customerBackendFetch, CustomerUnauthorizedError } from "@rms/auth/server/customer-backend-client"

// This proxy fronts every guest API call (menu, orders, order tracking), so
// its own region matters as much as the backend's does. Left unset, Vercel
// picked Washington D.C. for a request that originated in Mumbai and was
// headed to a backend that's nowhere near either — three long-haul hops
// stacked on top of whatever the backend itself takes, on every request.
// bom1 puts this function next to where guests actually are; if the
// backend later moves to a different region, this should move with it.
export const preferredRegion = ["bom1"]

async function proxy(request: NextRequest, params: Promise<{ path: string[] }>) {
  const tenant = resolveTenantHost(request.headers.get("host"))
  if (!tenant || tenant.surface !== "guest") {
    return new NextResponse("Unknown tenant host", { status: 421, headers: { "Cache-Control": "no-store" } })
  }

  const { path } = await params
  const hasBody = request.method !== "GET" && request.method !== "HEAD"
  const body = hasBody ? await request.text() : undefined
  const authorization = request.headers.get("authorization")
  const tokenOverride = authorization?.toLowerCase().startsWith("bearer ")
    ? authorization.slice("bearer ".length).trim()
    : undefined

  try {
    // guest-web keeps customer tokens in localStorage and sends the refresh
    // token in this request body. The cookie-backed session helper cannot see
    // that token, so forward refresh directly while retaining tenant scope.
    if (request.method === "POST" && path.join("/") === "customer-auth/refresh") {
      const response = await fetch(`${publicApiUrl()}/customer-auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Tenant-Slug": tenant.slug,
        },
        body,
        cache: "no-store",
      })
      const responseBody = response.status === 204 ? null : await response.arrayBuffer()
      return new NextResponse(responseBody, {
        status: response.status,
        headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json" },
      })
    }

    // For browser-owned sessions, the browser also owns refresh. Preserve the
    // backend's original response (including the reason for a 401) instead of
    // translating every rejected customer request into "Session expired".
    if (tokenOverride) {
      const headers = new Headers({ "X-Tenant-Slug": tenant.slug })
      if (authorization) headers.set("Authorization", authorization)
      const contentType = request.headers.get("content-type")
      if (contentType) headers.set("Content-Type", contentType)
      const response = await fetch(`${publicApiUrl()}/${path.join("/")}${request.nextUrl.search}`, {
        method: request.method,
        headers,
        body,
        cache: "no-store",
      })
      const responseBody = response.status === 204 ? null : await response.arrayBuffer()
      return new NextResponse(responseBody, {
        status: response.status,
        headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json" },
      })
    }

    const response = await customerBackendFetch(`/${path.join("/")}${request.nextUrl.search}`, {
      method: request.method,
      body: body || undefined,
      headers: { "X-Tenant-Slug": tenant.slug },
    }, tokenOverride)
    const responseBody = response.status === 204 ? null : await response.arrayBuffer()
    return new NextResponse(responseBody, {
      status: response.status,
      headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json" },
    })
  } catch (error) {
    if (error instanceof CustomerUnauthorizedError) return NextResponse.json({ message: "Session expired" }, { status: 401 })
    throw error
  }
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) { return proxy(request, context.params) }
export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) { return proxy(request, context.params) }
export async function PATCH(request: NextRequest, context: { params: Promise<{ path: string[] }> }) { return proxy(request, context.params) }
export async function DELETE(request: NextRequest, context: { params: Promise<{ path: string[] }> }) { return proxy(request, context.params) }
