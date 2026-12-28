"use client";

import { type MouseEvent, type PointerEvent, useEffect, useRef, useState } from "react";

import { createTraveler, isJourney, placeOf } from "../lib/traveler";
import { placeInIndex, sectionAt } from "../lib/trip";
import { Icon } from "./icon";
import type { StopName } from "./stop";

/** The stops in order. The ones with a name are the sections of the index. */
const STOPS: { stop: StopName; name?: string }[] = [
  { stop: "inicio", name: "Inicio" },
  { stop: "hoy", name: "Así es hoy" },
  { stop: "vez", name: "Una sola vez" },
  { stop: "gestion", name: "La gestión" },
  { stop: "chat-1", name: "Los mensajes" },
  { stop: "chat-2" },
  { stop: "chat-3" },
  { stop: "claves", name: "Las claves" },
  { stop: "final", name: "Empezar" },
];
const DOTS = STOPS.filter((item) => item.name !== undefined);

/** How far a pointer goes before it is a drag and not a click. */
const DRAG = 4;

const element = (stop: string) => document.getElementById(stop);
const elements = (stops: { stop: StopName }[]) => stops.flatMap(({ stop }) => element(stop) ?? []);

/**
 * The only script of the page: the trips of the links, and the index at the right. Without it, or
 * in the still page, every link is a normal anchor.
 */
export function Journey() {
  const veil = useRef<HTMLDivElement>(null);
  const traveler = useRef<ReturnType<typeof createTraveler>>(null);
  const drag = useRef<{ y: number; first: number; gap: number; stops?: number[]; over?: boolean }>(
    null,
  );
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (!veil.current) return undefined;
    const travel = createTraveler(veil.current);
    traveler.current = travel;

    // Where each section begins to be the current one.
    let starts: number[] = [];
    const update = () => setCurrent(sectionAt(window.scrollY, starts));
    const measure = () => {
      starts = elements(STOPS).map(
        (stop) =>
          placeOf(stop) - Number.parseFloat(getComputedStyle(stop).getPropertyValue("--lead")),
      );
      update();
    };

    const onClick = (event: globalThis.MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      const name = link?.getAttribute("href")?.match(/^#(.+)/)?.[1];
      const stop = name ? element(name) : null;
      if (!link || !name || !stop || !isJourney()) return;
      event.preventDefault();

      const byKeyboard = event.detail === 0;
      const inIndex = link.closest(".index") !== null;
      for (const arrow of document.querySelectorAll(".arrived")) arrow.classList.remove("arrived");
      const onArrive = () => {
        document.querySelector(`.arrow-${name}`)?.classList.add("arrived");
        // What comes next with Tab is what is there. The index keeps the focus: one goes on from it.
        if (byKeyboard && !inIndex) stop.focus({ preventScroll: true });
      };
      const here = sectionAt(window.scrollY, starts);
      const there = STOPS.findIndex((item) => item.stop === name);
      if (inIndex && there > 0 && Math.abs(there - here) > 1) travel.jump(stop, onArrive);
      else travel.travel(stop, { via: element(link.dataset.via ?? ""), onArrive });
    };

    // With Tab one reaches a link whose moment is another: the page goes there at once.
    let tab = false;
    const onKeyDown = (event: KeyboardEvent) => {
      tab = event.key === "Tab";
    };
    const onFocus = (event: FocusEvent) => {
      if (!tab) return;
      tab = false;
      const link =
        event.target instanceof Element ? event.target.closest<HTMLElement>("[data-at]") : null;
      const stop = element(link?.dataset.at ?? "");
      if (stop && isJourney()) window.scrollTo({ top: placeOf(stop), behavior: "instant" });
    };

    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", update, { passive: true });
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocus);
    return () => {
      travel.stop();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", update);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocus);
    };
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLUListElement>) => {
    drag.current = null;
    if (event.button !== 0) return;
    const [first, second] = event.currentTarget.children;
    if (!first || !second) return;
    const top = first.getBoundingClientRect();
    drag.current = {
      y: event.clientY,
      first: top.top + top.height / 2,
      gap: second.getBoundingClientRect().top - top.top,
    };
  };
  const onPointerMove = (event: PointerEvent<HTMLUListElement>) => {
    const from = drag.current;
    if (!from || from.over) return;
    if (!from.stops) {
      if (Math.abs(event.clientY - from.y) < DRAG) return;
      from.stops = elements(DOTS).map(placeOf);
      event.currentTarget.setPointerCapture(event.pointerId);
      traveler.current?.stop();
    }
    traveler.current?.follow(placeInIndex((event.clientY - from.first) / from.gap, from.stops));
  };
  const onPointerEnd = () => {
    const from = drag.current;
    if (!from) return;
    // The click that ends a drag comes right after, and has to know that it was one.
    from.over = true;
    setTimeout(() => {
      if (drag.current === from) drag.current = null;
    });
  };
  const onClickCapture = (event: MouseEvent) => {
    if (drag.current?.stops) event.preventDefault();
  };

  const dot = DOTS.findLastIndex((item) => STOPS.indexOf(item) <= current);
  const next = DOTS[dot + 1];

  return (
    <>
      <div ref={veil} className="veil" />
      <nav className="index" aria-label="Secciones">
        <ul
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onClickCapture={onClickCapture}
        >
          {DOTS.map(({ stop, name }, i) => (
            <li key={stop}>
              <a href={`#${stop}`} draggable={false} aria-current={i === dot ? "true" : undefined}>
                <span>{name}</span>
                <i />
              </a>
            </li>
          ))}
        </ul>
        <a
          className="index-next"
          href={`#${next?.stop ?? "final"}`}
          data-via={next?.stop === "gestion" ? "app" : undefined}
          aria-label="Seguir"
          hidden={!next}
        >
          <Icon name="next" />
        </a>
      </nav>
    </>
  );
}
