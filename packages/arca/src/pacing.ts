import { setTimeout as sleepFor } from "node:timers/promises";

/**
 * Pacing for ARCA, from the behavior profile in
 * docs/arca-automation-research.md (section 5).
 */

/** Random gap between two logins started by this worker. */
export const LOGIN_GAP_MS = { min: 45_000, max: 120_000 } as const;

/** Random pause between page transitions inside a session. */
export const STEP_PAUSE_MS = { min: 1_500, max: 4_000 } as const;

export type RandomSource = () => number;

/** Maps a [0, 1) random value onto [min, max]. */
export function randomBetween(
  min: number,
  max: number,
  random: RandomSource = Math.random,
): number {
  return Math.round(min + (max - min) * random());
}

/** Waits a random time in [min, max]; rejects if `signal` aborts. */
export async function pause(
  minMs: number,
  maxMs: number,
  signal: AbortSignal,
  random: RandomSource = Math.random,
): Promise<void> {
  await sleepFor(randomBetween(minMs, maxMs, random), undefined, { signal });
}

export interface LoginThrottleOptions {
  minGapMs: number;
  maxGapMs: number;
  random?: RandomSource;
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

export interface LoginThrottle {
  /** Resolves when this caller may start a login. Callers are served in order. */
  waitTurn(signal: AbortSignal): Promise<void>;
}

/**
 * Spaces logins: each one starts a random gap after the previous one started.
 * The first login goes through at once.
 */
export function createLoginThrottle(options: LoginThrottleOptions): LoginThrottle {
  const random = options.random ?? Math.random;
  const now = options.now ?? Date.now;
  const sleep =
    options.sleep ?? ((ms: number, signal: AbortSignal) => sleepFor(ms, undefined, { signal }));
  let lastStart: number | undefined;
  let queue: Promise<void> = Promise.resolve();

  return {
    waitTurn(signal) {
      const turn = queue.then(async () => {
        if (lastStart !== undefined) {
          const gap = randomBetween(options.minGapMs, options.maxGapMs, random);
          const wait = lastStart + gap - now();
          if (wait > 0) await sleep(wait, signal);
        }
        lastStart = now();
      });
      // A cancelled caller must not block the ones behind it.
      queue = turn.catch(() => undefined);
      return turn;
    },
  };
}
