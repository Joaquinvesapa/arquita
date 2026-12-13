import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getAuth, type Session } from "@/lib/auth";
import { isProfileComplete } from "@/lib/profile";

export type SessionUser = Session["user"];

/** The session user, or null. Validates the session on the server (the proxy only checks the cookie). */
export async function getSessionUser(): Promise<SessionUser | null> {
  // headers() first: it marks the page dynamic, so `next build` never runs getAuth() (which
  // needs BETTER_AUTH_SECRET) while prerendering.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  return session?.user ?? null;
}

export function profileComplete(user: SessionUser): boolean {
  return isProfileComplete({
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
  });
}

/**
 * Every page under (app) calls this. Layouts do not re-render on client navigation, so the
 * onboarding redirect (S2) must live in the page. Only /perfil passes `allowIncomplete`.
 */
export async function requireUser({
  allowIncomplete = false,
}: { allowIncomplete?: boolean } = {}): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!allowIncomplete && !profileComplete(user)) redirect("/perfil");
  return user;
}
