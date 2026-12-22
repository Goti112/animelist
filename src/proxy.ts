import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { withNext } from "@/lib/next-path";

// Optimistic check only (cookie present). Real authorization happens in the server.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const { pathname, search } = request.nextUrl;
    return NextResponse.redirect(new URL(withNext("/sign-in", pathname + search), request.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/list/:path*", "/import", "/onboarding", "/feed", "/settings"] };
