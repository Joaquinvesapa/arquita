import {
  isArcaSessionAlive,
  loginToArca,
  type ArcaError,
  type LoginThrottle,
} from "@gestion-arca/arca";
import { decryptSecret, encryptSecret } from "@gestion-arca/crypto";
import type { OperationJobStep, Prisma } from "@gestion-arca/db";
import { prisma } from "@gestion-arca/db";
import type { Browser, BrowserContext, Page } from "playwright";

export type ArcaStorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;

/**
 * A saved session is reused for at most 30 min after the login that created it:
 * a live session was observed dead ~40 min after its login (2026-12-03).
 */
export const ARCA_SESSION_TTL_MS = 30 * 60 * 1000;

/** Distinct from the clave's aad (the bare client id), so the two never swap. */
function sessionAad(clientId: string): string {
  return `arca-session:${clientId}`;
}

export function sealArcaSession(state: ArcaStorageState, key: Buffer, clientId: string): string {
  return encryptSecret(JSON.stringify(state), key, sessionAad(clientId));
}

export interface StoredArcaSession {
  sessionCiphertext: string | null;
  sessionSavedAt: Date | null;
}

/**
 * Returns the saved session when it exists, is younger than the TTL and
 * decrypts for this client; otherwise undefined (log in again).
 */
export function openArcaSession(
  stored: StoredArcaSession,
  key: Buffer,
  clientId: string,
  now: Date = new Date(),
): ArcaStorageState | undefined {
  if (!stored.sessionCiphertext || !stored.sessionSavedAt) return undefined;
  const age = now.getTime() - stored.sessionSavedAt.getTime();
  if (age < 0 || age >= ARCA_SESSION_TTL_MS) return undefined;
  try {
    const state: unknown = JSON.parse(
      decryptSecret(stored.sessionCiphertext, key, sessionAad(clientId)),
    );
    if (typeof state !== "object" || state === null || !("cookies" in state)) return undefined;
    return state as ArcaStorageState;
  } catch {
    return undefined;
  }
}

export interface ArcaCredentialRow extends StoredArcaSession {
  id: string;
  loginCuit: string;
  passwordCiphertext: string;
}

/**
 * Opens a context for one client, restoring its saved ARCA session when there
 * is a fresh one. The caller closes the context.
 */
export async function newClientContext(
  browser: Browser,
  credential: ArcaCredentialRow,
  clientId: string,
  key: Buffer,
): Promise<{ context: BrowserContext; restored: boolean }> {
  const state = openArcaSession(credential, key, clientId);
  const context = await browser.newContext(state ? { storageState: state } : {});
  return { context, restored: state !== undefined };
}

export interface EnsureSessionDeps {
  signal: AbortSignal;
  /** Spaces logins; omitted by the manual test command. */
  loginThrottle?: LoginThrottle;
  /** Reports the phase (waiting for the login turn, logging in) for the UI. */
  onStep?: (step: Extract<OperationJobStep, "WAITING" | "LOGIN">) => Promise<void>;
}

type CredentialUpdate = Prisma.ArcaCredentialUpdateInput;

/** What a successful login writes: confirmed, no pending error, new session. */
export function credentialUpdateAfterLogin(sessionCiphertext: string, now: Date) {
  return {
    lastLoginOk: true,
    lastLoginAt: now,
    lastLoginError: null,
    sessionCiphertext,
    sessionSavedAt: now,
  } satisfies CredentialUpdate;
}

/**
 * What reusing a live session writes: ARCA accepted the clave's session just
 * now, so the clave is confirmed and an older error no longer applies.
 */
export function credentialUpdateAfterReuse(now: Date) {
  return { lastLoginOk: true, lastLoginAt: now, lastLoginError: null } satisfies CredentialUpdate;
}

export interface FailureContext {
  /** "login" until ensureArcaSession resolved, "operation" afterwards. */
  phase: "login" | "operation";
  /** False when pg-boss will retry the job. */
  finalAttempt: boolean;
}

const RECORDED_AT_LOGIN: ReadonlySet<string> = new Set([
  "CAPTCHA_REQUIRED",
  "OTP_REQUIRED",
  "ACCOUNT_LOCKED",
  "UNEXPECTED_PAGE",
  "ARCA_UNAVAILABLE",
  "BROWSER_CRASHED",
]);

/**
 * What a failed job writes on the credential, or null for nothing. Only login
 * failures speak about the clave; transient ones only once retries ran out.
 */
export function credentialUpdateAfterFailure(
  error: ArcaError,
  context: FailureContext,
  now: Date,
): CredentialUpdate | null {
  const dropSession = { sessionCiphertext: null, sessionSavedAt: null };
  if (context.phase === "operation") {
    return error.code === "UNEXPECTED_PAGE" ? dropSession : null;
  }
  if (error.code === "INVALID_CREDENTIALS") {
    return { lastLoginOk: false, lastLoginAt: now, lastLoginError: null, ...dropSession };
  }
  if (!RECORDED_AT_LOGIN.has(error.code)) return null;
  if (error.retryable) return context.finalAttempt ? { lastLoginError: error.code } : null;
  return { lastLoginError: error.code, ...dropSession };
}

/**
 * Leaves `page` logged in to ARCA: reuses the restored session when ARCA
 * still accepts it, otherwise logs in with the clave (once) and saves the new
 * session encrypted. Records lastLoginOk/lastLoginAt on a successful login.
 */
export async function ensureArcaSession(
  page: Page,
  credential: ArcaCredentialRow,
  clientId: string,
  key: Buffer,
  restored: boolean,
  deps: EnsureSessionDeps,
): Promise<"reused" | "logged-in"> {
  if (restored) {
    await deps.onStep?.("LOGIN");
    if (await isArcaSessionAlive(page, deps.signal)) {
      await prisma.arcaCredential.update({
        where: { id: credential.id },
        data: credentialUpdateAfterReuse(new Date()),
      });
      return "reused";
    }
  }

  const password = decryptSecret(credential.passwordCiphertext, key, clientId);
  await deps.onStep?.("WAITING");
  await deps.loginThrottle?.waitTurn(deps.signal);
  await deps.onStep?.("LOGIN");
  await loginToArca(page, { cuit: credential.loginCuit, password }, deps.signal);
  const sealed = sealArcaSession(await page.context().storageState(), key, clientId);
  await prisma.arcaCredential.update({
    where: { id: credential.id },
    data: credentialUpdateAfterLogin(sealed, new Date()),
  });
  return "logged-in";
}

/** Applies credentialUpdateAfterFailure to the stored credential. */
export async function recordJobFailure(
  credentialId: string,
  error: ArcaError,
  context: FailureContext,
): Promise<void> {
  const data = credentialUpdateAfterFailure(error, context, new Date());
  if (data) await prisma.arcaCredential.update({ where: { id: credentialId }, data });
}
