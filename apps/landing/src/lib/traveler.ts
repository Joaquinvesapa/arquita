import { placeInTrip } from "./trip";

/** What a visitor does to take the page back. The scrollbar has no event: see `moved`. */
const INTERRUPTIONS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
/** To a far section there is nothing to see on the way: the page goes, and is there. */
const FADE = 900;
const FADE_OUT = 0.42;
/** How fast the page follows a finger on the index: the ms that two thirds of the way take. */
const FOLLOW = 80;

/** If the page moves with the scroll. styles/stops.css says it, with the same conditions. */
export const isJourney = () =>
  getComputedStyle(document.documentElement).getPropertyValue("--journey") !== "";

/** Where the page is when it arrives to a stop. */
export function placeOf(stop: Element): number {
  const top = stop.getBoundingClientRect().top + window.scrollY;
  const last = document.documentElement.scrollHeight - window.innerHeight;
  return Math.round(Math.min(Math.max(top, 0), last));
}

/** Moves the page by itself, until it arrives or the visitor does anything. */
export function createTraveler(veil: HTMLElement) {
  let frame = 0;
  let fade: Animation | undefined;
  let place = 0;
  let target = 0;

  const put = (top: number) => {
    window.scrollTo({ top, behavior: "instant" });
    place = window.scrollY;
  };
  /** Somebody else moved the page since the last frame. */
  const moved = () => Math.abs(window.scrollY - place) > 2;

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    fade?.cancel();
    fade = undefined;
    for (const type of INTERRUPTIONS) window.removeEventListener(type, interrupt);
  }
  function interrupt(event: Event) {
    // Whoever holds down the key that started the trip did not ask for anything else.
    if (event instanceof KeyboardEvent && event.repeat) return;
    stop();
  }
  function start() {
    stop();
    place = window.scrollY;
    for (const type of INTERRUPTIONS) window.addEventListener(type, interrupt, { passive: true });
  }

  return {
    stop,
    isTravelling: () => frame !== 0 || fade !== undefined,

    travel(stopAt: Element, { via, onArrive }: { via?: Element | null; onArrive: () => void }) {
      start();
      const trip = {
        from: window.scrollY,
        to: placeOf(stopAt),
        via: via ? placeOf(via) : undefined,
      };
      const time = seconds(via ?? stopAt) * 1000;
      let began: number | undefined;
      const step = (now: number) => {
        if (moved()) return stop();
        began ??= now;
        const part = Math.min((now - began) / time, 1);
        put(placeInTrip(trip, part));
        if (part < 1) {
          frame = requestAnimationFrame(step);
          return;
        }
        stop();
        onArrive();
      };
      frame = requestAnimationFrame(step);
    },

    jump(stopAt: Element, onArrive: () => void) {
      start();
      const out = veil.animate(
        { opacity: [0, 1] },
        { duration: FADE * FADE_OUT, fill: "forwards" },
      );
      fade = out;
      out.onfinish = () => {
        put(placeOf(stopAt));
        const back = veil.animate(
          { opacity: [1, 1, 0], offset: [0, 0.14, 1] },
          { duration: FADE * (1 - FADE_OUT) },
        );
        fade = back;
        out.cancel();
        back.onfinish = () => {
          stop();
          onArrive();
        };
      };
    },

    /** Goes after a place that changes, softly. The one who drags it says when to let go. */
    follow(top: number) {
      target = top;
      if (frame !== 0) return;
      let last: number | undefined;
      // Its own count: the page only stops at whole px, and a slow end would never arrive.
      let exact = window.scrollY;
      place = window.scrollY;
      const step = (now: number) => {
        if (moved()) return stop();
        exact += (target - exact) * (1 - Math.exp(-(now - (last ?? now - 16)) / FOLLOW));
        last = now;
        const near = Math.abs(target - exact) < 0.5;
        put(near ? target : exact);
        frame = near ? 0 : requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    },
  };
}

function seconds(stop: Element): number {
  const trip = getComputedStyle(stop).getPropertyValue("--trip");
  return trip.endsWith("ms") ? Number.parseFloat(trip) / 1000 : Number.parseFloat(trip);
}
