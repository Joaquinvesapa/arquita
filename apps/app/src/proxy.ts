import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// Optimistic redirect only (cookie presence). Every protected page and action
// must still validate the session on the server with auth.api.getSession.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!(?:login|api/auth|_next)(?:/|$)|favicon\\.ico$|icon\\.svg$|apple-icon\\.png$).*)",
  ],
};
