import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { requestOrigin } from "@/lib/oauth";

// node:crypto is used to verify the session cookie; the default edge runtime
// cannot load it.
export const runtime = "nodejs";

const PUBLIC_PAGES = ["/login", "/forgot-password", "/reset-password", "/oauth/consent"];
const PUBLIC_API = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/registration",
  "/api/auth/wallet/challenge",
  "/api/auth/wallet/login",
  // /api/mcp and the OAuth endpoints handle their own auth in the route
  // handler (bearer OAuth token, MCP_API_KEY, or session cookie).
  "/api/mcp",
  "/oauth/authorize",
  "/oauth/token",
  "/oauth/register",
  "/oauth/revoke",
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/.well-known/") || pathname.startsWith("/api/mcp/.well-known/")) {
    return NextResponse.next();
  }
  if (PUBLIC_PAGES.includes(pathname) || PUBLIC_API.includes(pathname)) {
    return NextResponse.next();
  }
  const session = verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) {
    // Enforce revocation: the cookie embeds tokenVersion; a password reset or
    // logout bumps it in the DB, which invalidates the cookie here.
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { tokenVersion: true },
    });
    if (user && user.tokenVersion === session.tokenVersion) {
      return NextResponse.next();
    }
  }
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  // Canonical origin (APP_URL) so the redirect can never be poisoned via Host.
  const loginUrl = new URL("/login", requestOrigin(req));
  loginUrl.searchParams.set("redirect", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|logo.svg|logo-192.png|logo-512.png).*)",
  ],
};
