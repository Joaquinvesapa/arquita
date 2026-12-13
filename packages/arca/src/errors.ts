/**
 * Errors an operation may raise. `code` drives retries and UI; `message` is
 * shown to the accountant, so it must never contain credentials or raw HTML.
 */
export type ArcaErrorCode =
  | "INVALID_CREDENTIALS" // ARCA rejected the clave fiscal: do not retry.
  | "CAPTCHA_REQUIRED" // ARCA asked for a captcha: stop, a person must log in.
  | "OTP_REQUIRED" // ARCA asked for a security token: stop, a person must log in.
  | "ACCOUNT_LOCKED" // Lockout, forced clave change or anomaly notice: stop.
  | "ARCA_UNAVAILABLE" // ARCA is down or slow: retry later.
  | "BROWSER_CRASHED" // Chromium crashed or disconnected mid-job: retry later.
  | "UNEXPECTED_PAGE" // ARCA changed its UI or flow: needs a code fix.
  | "SERVICE_NOT_ENABLED" // The client lacks the ARCA service the operation needs: do not retry.
  | "PERSON_NOT_AVAILABLE" // ARCA no longer lists the target person for the service: do not retry.
  | "WRONG_PERSON" // ARCA is acting on a person other than the target: stop, download nothing.
  | "NO_CCMA" // CCMA does not list the target (not monotributista nor autónomo): do not retry.
  | "EXPORT_FORMAT_CHANGED" // ARCA changed a file layout the parser knows: needs a code fix.
  | "INVALID_PARAMS" // The run params failed the operation schema.
  | "UNKNOWN_OPERATION";

const RETRYABLE: ReadonlySet<ArcaErrorCode> = new Set(["ARCA_UNAVAILABLE", "BROWSER_CRASHED"]);

/**
 * Stop signals from ARCA's protections. They are never retried: retrying a
 * captcha or a lockout is exactly what gets a clave blocked.
 */
const NEEDS_HUMAN: ReadonlySet<ArcaErrorCode> = new Set([
  "CAPTCHA_REQUIRED",
  "OTP_REQUIRED",
  "ACCOUNT_LOCKED",
]);

/**
 * Never pass a Playwright error as `cause`: its call log can contain typed
 * values (the clave), and pg-boss serializes thrown errors, causes included,
 * into its job table.
 */
export class ArcaError extends Error {
  override name = "ArcaError";
  readonly code: ArcaErrorCode;
  /**
   * Page text that helps a developer debug (e.g. an unknown ARCA message).
   * Not shown to the accountant and not serialized (non-enumerable).
   */
  declare readonly diagnostic?: string;

  constructor(code: ArcaErrorCode, message: string, diagnostic?: string) {
    super(message);
    this.code = code;
    if (diagnostic !== undefined) {
      Object.defineProperty(this, "diagnostic", { value: diagnostic, enumerable: false });
    }
  }

  get retryable(): boolean {
    return RETRYABLE.has(this.code);
  }

  get needsHuman(): boolean {
    return NEEDS_HUMAN.has(this.code);
  }
}

const BROWSER_GONE =
  /Target page, context or browser has been closed|Browser has been closed|crash/i;

/**
 * Maps any error thrown while running a job to an ArcaError when it can be
 * classified. A Chromium crash is not the job's fault, so it becomes a
 * retryable BROWSER_CRASHED. Returns undefined for unknown errors.
 */
export function classifyJobError(
  error: unknown,
  state: { browserConnected: boolean },
): ArcaError | undefined {
  if (error instanceof ArcaError) return error;
  if (!(error instanceof Error)) return undefined;
  if (!state.browserConnected || BROWSER_GONE.test(error.message)) {
    return new ArcaError("BROWSER_CRASHED", "El navegador se cerró inesperadamente");
  }
  return undefined;
}
