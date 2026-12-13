import { describe, expect, it } from "vitest";

import { createLoginThrottle, pause, randomBetween } from "./pacing.ts";

describe("randomBetween", () => {
  it("maps the random source onto [min, max]", () => {
    expect(randomBetween(1_500, 4_000, () => 0)).toBe(1_500);
    expect(randomBetween(1_500, 4_000, () => 0.5)).toBe(2_750);
    expect(randomBetween(1_500, 4_000, () => 0.999_999)).toBeLessThanOrEqual(4_000);
  });
});

describe("pause", () => {
  it("rejects when the signal is aborted", async () => {
    const controller = new AbortController();
    const pending = pause(10_000, 10_000, controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow(/aborted/i);
  });
});

describe("createLoginThrottle", () => {
  function fakeClock() {
    let now = 0;
    const sleeps: number[] = [];
    return {
      sleeps,
      now: () => now,
      sleep: async (ms: number) => {
        sleeps.push(ms);
        now += ms;
      },
      advance: (ms: number) => {
        now += ms;
      },
    };
  }

  it("lets the first login through and spaces the next ones by a random gap", async () => {
    const clock = fakeClock();
    const throttle = createLoginThrottle({
      minGapMs: 45_000,
      maxGapMs: 120_000,
      random: () => 0,
      now: clock.now,
      sleep: clock.sleep,
    });
    await throttle.waitTurn(new AbortController().signal);
    expect(clock.sleeps).toEqual([]);
    clock.advance(10_000);
    await throttle.waitTurn(new AbortController().signal);
    expect(clock.sleeps).toEqual([35_000]);
  });

  it("does not wait when the gap already passed", async () => {
    const clock = fakeClock();
    const throttle = createLoginThrottle({
      minGapMs: 45_000,
      maxGapMs: 120_000,
      random: () => 1,
      now: clock.now,
      sleep: clock.sleep,
    });
    await throttle.waitTurn(new AbortController().signal);
    clock.advance(200_000);
    await throttle.waitTurn(new AbortController().signal);
    expect(clock.sleeps).toEqual([]);
  });

  it("serializes concurrent callers", async () => {
    const clock = fakeClock();
    const throttle = createLoginThrottle({
      minGapMs: 45_000,
      maxGapMs: 45_000,
      random: () => 0,
      now: clock.now,
      sleep: clock.sleep,
    });
    const signal = new AbortController().signal;
    await Promise.all([
      throttle.waitTurn(signal),
      throttle.waitTurn(signal),
      throttle.waitTurn(signal),
    ]);
    expect(clock.sleeps).toEqual([45_000, 45_000]);
  });
});
