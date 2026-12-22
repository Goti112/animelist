import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { nextPath, withNext } from "@/lib/next-path";

// Optimistic check only (cookie present). Real authorization happens in the server.
export function proxy(request: NextRequest) {
  // Server actions check the session themselves, and cannot read a redirect made here.
  if (request.method === "POST") return NextResponse.next();
  if (!getSessionCookie(request)) {
    const { pathname, search } = request.nextUrl;
    const next = pathname === "/onboarding" ? nextPath(search) : pathname + search;
    return NextResponse.redirect(new URL(withNext("/sign-in", next), request.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/list/:path*", "/import", "/onboarding", "/feed", "/settings"] };
