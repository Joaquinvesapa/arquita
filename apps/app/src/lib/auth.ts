import "server-only";
import { prisma } from "@gestion-arca/db";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";

import { isUsernameAllowed, USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from "./user-accounts.ts";

/**
 * Accountant authentication: username + password, sessions stored in Postgres.
 * There is no public sign-up: accounts are created by an operator with
 * `pnpm --filter @gestion-arca/app user:create` (see src/scripts/create-user.ts).
 */
function requireSecret(): string | undefined {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (process.env.NODE_ENV === "production" && (!secret || secret.length < 32)) {
    throw new Error("BETTER_AUTH_SECRET must be at least 32 characters in production");
  }
  return secret;
}

function createAuth() {
  return betterAuth({
    secret: requireSecret(),
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    // Login is by username only. /sign-in/email would be a second route with the
    // same credentials (placeholder emails), and /is-username-available would let
    // anyone probe which usernames exist. /update-user would let a signed-in user set
    // name, image, username and displayUsername bypassing the validation of the
    // updateProfile server action (the only writer of those fields). All answer 404.
    disabledPaths: ["/sign-in/email", "/is-username-available", "/update-user"],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      // Blocks /sign-up/email, including server-side auth.api.signUpEmail calls.
      disableSignUp: true,
    },
    // Profile fields (S1). input:false: they are never accepted from the auth API itself;
    // only the updateProfile server action writes them.
    user: {
      additionalFields: {
        firstName: { type: "string", required: false, input: false },
        lastName: { type: "string", required: false, input: false },
      },
    },
    plugins: [
      username({
        minUsernameLength: USERNAME_MIN_LENGTH,
        maxUsernameLength: USERNAME_MAX_LENGTH,
        usernameValidator: isUsernameAllowed,
      }),
      // nextCookies must stay last so server actions can set auth cookies.
      nextCookies(),
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;

let instance: Auth | undefined;

/**
 * Created on first use so importing this module (e.g. during `next build`)
 * needs neither DATABASE_URL nor BETTER_AUTH_SECRET.
 */
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}

export type Session = Auth["$Infer"]["Session"];
