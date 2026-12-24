/**
 * Next's dev server can expose request.url with its internal `localhost`
 * hostname even when the browser connected through a tenant subdomain. Use
 * the incoming host for redirects so host-only auth cookies stay on the
 * tenant surface.
 */
export function publicRequestUrl(request: Pick<Request, "url" | "headers">): URL {
  const url = new URL(request.url)
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",", 1)[0]?.trim()
  const host = forwardedHost || request.headers.get("host")
  if (host) url.host = host

  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",", 1)[0]?.trim()
  if (forwardedProtocol === "http" || forwardedProtocol === "https") {
    url.protocol = `${forwardedProtocol}:`
  }
  return url
}
