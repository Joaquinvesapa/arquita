const curve = (a: number, b: number, t: number) =>
  3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;

/** A CSS cubic-bezier(): where it is (0 to 1) when a part (0 to 1) of the time has passed. */
export function bezier(x1: number, y1: number, x2: number, y2: number) {
  return (time: number): number => {
    if (time <= 0) return 0;
    if (time >= 1) return 1;
    let low = 0;
    let high = 1;
    // x grows with t, so halving finds it. 20 times leave less than a thousandth of a px.
    for (let i = 0; i < 20; i++) {
      const middle = (low + high) / 2;
      if (curve(x1, x2, middle) < time) low = middle;
      else high = middle;
    }
    return curve(y1, y2, low);
  };
}

const travel = bezier(0.25, 0.15, 0.45, 1);
/** Back to the top: softer at both ends, because it goes through everything. */
const climb = bezier(0.45, 0, 0.25, 1);
const enter = bezier(0.45, 0, 0.5, 1);

/** The part of a launch that takes to get to the app. In the rest of it the 40 run. */
const ARRIVAL = 0.27;

/**
 * Where the page is in a trip `from` one px of the scroll `to` another, at a part (0 to 1) of its
 * time. A trip with `via` is the launch: it stops there for an instant, and goes on.
 */
export function placeInTrip(
  { from, to, via }: { from: number; to: number; via?: number },
  time: number,
): number {
  if (via !== undefined && from < via) {
    return time < ARRIVAL
      ? from + (via - from) * enter(time / ARRIVAL)
      : via + (to - via) * travel((time - ARRIVAL) / (1 - ARRIVAL));
  }
  const ease = to === 0 ? climb : travel;
  return from + (to - from) * ease(time);
}

/** The last section that begins before a place of the page. */
export function sectionAt(place: number, starts: number[]): number {
  return Math.max(
    0,
    starts.findLastIndex((start) => start <= place),
  );
}

/**
 * The place of the page for a point of the index: the dots are at one distance from each other,
 * their sections are not. `at` is in dots: 2.5 is half way from the third to the fourth.
 */
export function placeInIndex(at: number, stops: number[]): number {
  const point = Math.min(Math.max(at, 0), stops.length - 1);
  const before = Math.floor(point);
  const from = stops[before] ?? 0;
  const to = stops[before + 1] ?? from;
  return from + (to - from) * (point - before);
}
