import { randomBytes } from "node:crypto";

import { ArcaError, type ArcaErrorCode } from "@gestion-arca/arca";
import { encryptSecret } from "@gestion-arca/crypto";
import { describe, expect, it } from "vitest";

import {
  ARCA_SESSION_TTL_MS,
  credentialUpdateAfterFailure,
  credentialUpdateAfterLogin,
  credentialUpdateAfterReuse,
  openArcaSession,
  sealArcaSession,
  type ArcaStorageState,
} from "./arca-session.ts";

const key = randomBytes(32);
const state: ArcaStorageState = {
  cookies: [
    {
      name: "AFIPSID",
      value: "secret-cookie",
      domain: "portalcf.cloud.afip.gob.ar",
      path: "/",
      expires: -1,
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
    },
  ],
  origins: [],
};
const savedAt = new Date("2026-12-03T10:00:00Z");

describe("ARCA session store", () => {
  it("round-trips a fresh session without storing it in clear", () => {
    const sessionCiphertext = sealArcaSession(state, key, "client-1");
    expect(sessionCiphertext).not.toContain("secret-cookie");
    expect(
      openArcaSession({ sessionCiphertext, sessionSavedAt: savedAt }, key, "client-1", savedAt),
    ).toEqual(state);
  });

  it("expires 30 min after the login", () => {
    const sessionCiphertext = sealArcaSession(state, key, "client-1");
    const almost = new Date(savedAt.getTime() + ARCA_SESSION_TTL_MS - 1);
    const expired = new Date(savedAt.getTime() + ARCA_SESSION_TTL_MS);
    expect(
      openArcaSession({ sessionCiphertext, sessionSavedAt: savedAt }, key, "client-1", almost),
    ).toBeDefined();
    expect(
      openArcaSession({ sessionCiphertext, sessionSavedAt: savedAt }, key, "client-1", expired),
    ).toBeUndefined();
  });

  it("does not open another client's session", () => {
    const sessionCiphertext = sealArcaSession(state, key, "client-1");
    expect(
      openArcaSession({ sessionCiphertext, sessionSavedAt: savedAt }, key, "client-2", savedAt),
    ).toBeUndefined();
  });

  it("does not accept the clave's ciphertext as a session", () => {
    const claveCiphertext = encryptSecret(JSON.stringify(state), key, "client-1");
    expect(
      openArcaSession(
        { sessionCiphertext: claveCiphertext, sessionSavedAt: savedAt },
        key,
        "client-1",
        savedAt,
      ),
    ).toBeUndefined();
  });

  it("ignores missing or broken sessions", () => {
    expect(
      openArcaSession({ sessionCiphertext: null, sessionSavedAt: null }, key, "c"),
    ).toBeUndefined();
    expect(
      openArcaSession(
        { sessionCiphertext: "v1.x.y.z", sessionSavedAt: savedAt },
        key,
        "c",
        savedAt,
      ),
    ).toBeUndefined();
  });
});

describe("credential updates after a login attempt", () => {
  const now = new Date("2026-12-03T11:00:00Z");
  const err = (code: ArcaErrorCode) => new ArcaError(code, "x");
  const noSession = { sessionCiphertext: null, sessionSavedAt: null };

  it("a successful login confirms the clave and clears the last error", () => {
    expect(credentialUpdateAfterLogin("v1.session", now)).toEqual({
      lastLoginOk: true,
      lastLoginAt: now,
      lastLoginError: null,
      sessionCiphertext: "v1.session",
      sessionSavedAt: now,
    });
  });

  it("a reused live session also confirms the clave and clears a stale error", () => {
    expect(credentialUpdateAfterReuse(now)).toEqual({
      lastLoginOk: true,
      lastLoginAt: now,
      lastLoginError: null,
    });
  });

  it("a rejected clave marks it rejected and drops the session", () => {
    expect(
      credentialUpdateAfterFailure(
        err("INVALID_CREDENTIALS"),
        { phase: "login", finalAttempt: true },
        now,
      ),
    ).toEqual({ lastLoginOk: false, lastLoginAt: now, lastLoginError: null, ...noSession });
  });

  it.each(["CAPTCHA_REQUIRED", "OTP_REQUIRED", "ACCOUNT_LOCKED", "UNEXPECTED_PAGE"] as const)(
    "%s at login is recorded and drops the session",
    (code) => {
      expect(
        credentialUpdateAfterFailure(err(code), { phase: "login", finalAttempt: true }, now),
      ).toEqual({ lastLoginError: code, ...noSession });
    },
  );

  it("ARCA down at login is recorded only once every retry failed, keeping the session", () => {
    const error = err("ARCA_UNAVAILABLE");
    expect(
      credentialUpdateAfterFailure(error, { phase: "login", finalAttempt: false }, now),
    ).toBeNull();
    expect(
      credentialUpdateAfterFailure(error, { phase: "login", finalAttempt: true }, now),
    ).toEqual({
      lastLoginError: "ARCA_UNAVAILABLE",
    });
  });

  it("failures after the login never touch the clave's state", () => {
    const after = { phase: "operation", finalAttempt: true } as const;
    expect(credentialUpdateAfterFailure(err("ARCA_UNAVAILABLE"), after, now)).toBeNull();
    // An unknown page may mean the reused session died: drop it, nothing else.
    expect(credentialUpdateAfterFailure(err("UNEXPECTED_PAGE"), after, now)).toEqual(noSession);
  });

  it("errors before ARCA is reached are not about the clave", () => {
    expect(
      credentialUpdateAfterFailure(
        err("INVALID_PARAMS"),
        { phase: "login", finalAttempt: true },
        now,
      ),
    ).toBeNull();
  });
});
