import type { Page } from "playwright";

import { ArcaError } from "../errors.ts";
import { pause, STEP_PAUSE_MS } from "../pacing.ts";

export const ARCA_LOGIN_URL = "https://auth.afip.gob.ar/contribuyente_/login.xhtml";
const AUTH_HOST = "auth.afip.gob.ar";

export interface ArcaLoginCredentials {
  cuit: string;
  /** Clave fiscal in plain text; lives only in memory for the job. */
  password: string;
}

export interface ArcaLoginOptions {
  /** Defaults to ARCA_LOGIN_URL; tests point it at a fake. */
  loginUrl?: string;
  /** Budget for each navigation and for the final outcome. */
  timeoutMs?: number;
  /** Pause between steps; defaults to a random 1.5-4 s. */
  pauseBetweenSteps?: (signal: AbortSignal) => Promise<void>;
}

export interface ArcaLoginResult {
  /** Where ARCA landed after the login, without query string. */
  landingUrl: string;
}

const LOCATORS = {
  username: '[id="F1:username"]',
  next: '[id="F1:btnSiguiente"]',
  password: '[id="F1:password"]',
  submit: '[id="F1:btnIngresar"]',
  message: '[id="F1:msg"]',
  captcha: 'iframe[src*="recaptcha"], .g-recaptcha, [data-sitekey]',
} as const;

/**
 * Maps the text ARCA shows in F1:msg to an error. Lockouts, forced clave
 * changes and anomaly notices are stop signals; unknown texts are treated as
 * an unexpected page (never retried).
 */
export function classifyLoginMessage(text: string): ArcaError {
  const message = text.trim().replace(/\s+/g, " ").slice(0, 200);
  const locked = () =>
    new ArcaError("ACCOUNT_LOCKED", "ARCA bloqueó la clave fiscal. Revisala en ARCA.", message);
  // A lock that already happened ("fue bloqueada"), not a warning ("será bloqueada").
  if (
    /(se encuentra|fue|est[aá]|ha sido|qued[oó]) (temporalmente )?(bloquead|suspendid|inhabilitad)|bloquead[ao] temporalmente/i.test(
      message,
    )
  ) {
    return locked();
  }
  if (/an[oó]mal|inusual|blanque|vencid|cambi(ar|á) (tu|la) clave/i.test(message)) {
    return new ArcaError(
      "ACCOUNT_LOCKED",
      "ARCA pide revisar o cambiar la clave fiscal. Ingresá a ARCA manualmente.",
      message,
    );
  }
  if (/incorrect|inv[aá]lid|err[oó]ne|no (es|son) v[aá]lid/i.test(message)) {
    return new ArcaError("INVALID_CREDENTIALS", "ARCA rechazó el CUIT o la clave fiscal", message);
  }
  if (/bloquead|suspendid|inhabilitad/i.test(message)) return locked();
  // ARCA's own text stays out of the accountant-facing message.
  return new ArcaError("UNEXPECTED_PAGE", "ARCA mostró un mensaje inesperado en el login", message);
}

function captchaError(): ArcaError {
  return new ArcaError(
    "CAPTCHA_REQUIRED",
    "ARCA pidió un captcha. Ingresá a ARCA manualmente antes de volver a intentar.",
  );
}

function otpError(): ArcaError {
  return new ArcaError(
    "OTP_REQUIRED",
    "ARCA pidió el token de seguridad. Esta clave no se puede usar en gestiones automáticas.",
  );
}

/** Stop signals ARCA can show at any step. Throws the matching error. */
async function assertNoChallenge(page: Page): Promise<void> {
  const url = new URL(page.url());
  if (/loginCaptcha/i.test(url.pathname) || (await page.locator(LOCATORS.captcha).count()) > 0) {
    throw captchaError();
  }
  if (/OTP/i.test(url.pathname) || (await page.getByText(/tu token/i).count()) > 0) {
    throw otpError();
  }
}

async function messageText(page: Page): Promise<string> {
  const message = page.locator(LOCATORS.message);
  if ((await message.count()) === 0) return "";
  return (await message.first().innerText()).trim();
}

async function expectField(page: Page, selector: string, timeoutMs: number): Promise<void> {
  try {
    await page.locator(selector).waitFor({ state: "visible", timeout: timeoutMs });
  } catch (cause) {
    await assertNoChallenge(page);
    const text = await messageText(page);
    if (text) throw classifyLoginMessage(text);
    throw new ArcaError(
      "UNEXPECTED_PAGE",
      "ARCA mostró una pantalla de login desconocida",
      cause instanceof Error ? cause.name : undefined,
    );
  }
}

async function navigate(page: Page, url: string, timeoutMs: number): Promise<void> {
  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    if (response && response.status() >= 500) {
      throw new ArcaError("ARCA_UNAVAILABLE", "ARCA no está respondiendo, se va a reintentar");
    }
  } catch (error) {
    if (error instanceof ArcaError) throw error;
    throw new ArcaError(
      "ARCA_UNAVAILABLE",
      "ARCA no está respondiendo, se va a reintentar",
      error instanceof Error ? error.name : undefined,
    );
  }
}

/**
 * Logs `page` in to ARCA with the client's clave fiscal: CUIT first, then the
 * password, submitted at most once. Captcha, token, lockout and unknown pages
 * stop the login with a non-retryable ArcaError.
 *
 * Never log or include the password in errors, and do not start tracing
 * before this resolves: Playwright traces record typed values.
 */
export async function loginToArca(
  page: Page,
  credentials: ArcaLoginCredentials,
  signal: AbortSignal,
  options: ArcaLoginOptions = {},
): Promise<ArcaLoginResult> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const pauseStep =
    options.pauseBetweenSteps ??
    ((stepSignal: AbortSignal) => pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, stepSignal));
  signal.throwIfAborted();

  await navigate(page, options.loginUrl ?? ARCA_LOGIN_URL, timeoutMs);
  await assertNoChallenge(page);
  await expectField(page, LOCATORS.username, timeoutMs);
  await page.locator(LOCATORS.username).fill(credentials.cuit);
  await pauseStep(signal);
  await page.locator(LOCATORS.next).click({ timeout: timeoutMs });

  await expectField(page, LOCATORS.password, timeoutMs);
  await assertNoChallenge(page);
  await page.locator(LOCATORS.password).fill(credentials.password);
  await pauseStep(signal);
  await page.locator(LOCATORS.submit).click({ timeout: timeoutMs });

  // Outcome: ARCA leaves the auth host on success, or stays and explains why.
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    try {
      const url = new URL(page.url());
      if (url.hostname !== AUTH_HOST && url.protocol.startsWith("http")) {
        await page.waitForLoadState("domcontentloaded", { timeout: timeoutMs });
        return { landingUrl: `${url.origin}${url.pathname}` };
      }
      await assertNoChallenge(page);
      const text = await messageText(page);
      if (text) throw classifyLoginMessage(text);
    } catch (error) {
      if (error instanceof ArcaError) throw error;
      // The page is navigating: its execution context was destroyed. Look again.
    }
    await page.waitForTimeout(250);
  }
  throw new ArcaError("UNEXPECTED_PAGE", "ARCA no confirmó el ingreso a tiempo");
}
