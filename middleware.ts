import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken } from "@/lib/auth";

// Paths that must stay public no matter what:
// - /monitor.js, /monitor-early.html: fetched directly by every monitored
//   site's own visitors' browsers, not by an admin
// - /api/ingest: authenticated separately, per-site, via the api_key in
//   the request body — that's a different, legitimate machine-to-machine
//   auth mechanism, not something this session cookie should replace
// - /login, /api/auth/*: the login flow itself has to be reachable before
//   anyone has a session
// - Next.js internals and static assets
const PUBLIC_PATH_PREFIXES = [
  "/monitor.js",
  "/monitor-early.html",
  "/api/ingest",
  "/login",
  "/api/auth/",
  "/_next/",
  "/favicon.ico"
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (PUBLIC_PATH_PREFIXES.some((p) => pathname === p || pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const token = req.cookies.get("ga4fix_session")?.value;
  const valid = await verifySessionToken(token);

  if (valid) {
    return NextResponse.next();
  }

  // API routes get a JSON 401, not a redirect — a fetch() call redirecting
  // to an HTML login page is not a usable error for client-side code to
  // handle, and would show up as a confusing parse error instead of a
  // clear "you're not logged in."
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized — please log in" }, { status: 401 });
  }

  const loginUrl = new URL("/login", req.url);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"]
};
