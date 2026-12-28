import { type PieceName, way } from "../lib/way";

const LAYOUTS = { wide: ["wide", "compact", "tall"], phone: ["phone", "phone-tall"] } as const;

/**
 * One piece of "El camino". It goes in the scene once for each layout, because each one hangs it
 * from another place; way.css shows the shape that the window needs.
 */
export function Way({ piece, layout }: { piece: PieceName; layout: keyof typeof LAYOUTS }) {
  const shapes = LAYOUTS[layout].flatMap((shape) => {
    const found = way[shape]?.[piece];
    return found ? [{ shape, ...found }] : [];
  });
  const only = shapes.length === 1;

  const drawings = shapes.map(({ shape, tone, inks, born, stops }) => (
    <svg
      key={shape}
      className={`way way-${piece}${layout === "phone" ? " lg:hidden" : ""}`}
      data-shape={only ? undefined : shape}
      style={stops && { "--stop-gap": `${stops.gap}px`, "--stop-from": `-${stops.before}px` }}
      aria-hidden="true"
    >
      <path className="way-tone" d={tone} fill={piece === "hero" ? "url(#dawn)" : undefined} />
      {inks.map(({ part, d, drawn }) => (
        <path
          key={part}
          className={`way-ink way-ink-${part}`}
          d={d}
          style={Object.fromEntries(
            drawn.map((at, i) => [`--ink-${i}`, typeof at === "number" ? `${at}px` : at]),
          )}
        />
      ))}
      {born && (
        <circle className="way-born" cx={born.x} cy={born.y} r={layout === "phone" ? 4.5 : 5} />
      )}
      {stops &&
        ["open", "hole", "full"].map((state) => (
          <g key={state} className={`way-stops way-stops-${state}`}>
            <path className="way-stops-first" d={stops.first} />
            <path className="way-stops-last" d={stops.last} />
          </g>
        ))}
    </svg>
  ));

  return layout === "wide" ? (
    <div className={`way-box way-box-${piece} max-lg:hidden`}>{drawings}</div>
  ) : (
    drawings
  );
}

/** The tone of the first screen is born with the line. */
export function WayDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <linearGradient id="dawn" gradientUnits="userSpaceOnUse" x1="0" y1="-330" x2="0" y2="100">
        <stop className="way-dawn-from" />
        <stop className="way-dawn-to" offset="1" />
      </linearGradient>
    </svg>
  );
}
