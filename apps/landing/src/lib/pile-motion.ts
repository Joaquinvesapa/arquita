/**
 * When each of the 39 clients that follow the first one arrives, in px of scroll: slow at the
 * beginning, faster and faster, and slow again for the last ones. Everything in the pile follows
 * these moments: the number, the sheets and the stops of the line.
 */
export const ARRIVALS = [
  360, 530, 685, 826, 955, 1073, 1180, 1278, 1367, 1449, 1523, 1590, 1652, 1708, 1760, 1807, 1849,
  1888, 1924, 1956, 1986, 2016, 2046, 2076, 2106, 2136, 2166, 2196, 2226, 2256, 2286, 2316, 2346,
  2376, 2406, 2436, 2474, 2524, 2590,
];
/** The scroll that the whole count takes. A phone does the same in less. */
const COUNT = 2700;

const at = (px: number) => `${Math.round((px / COUNT) * 10000) / 100}%`;

/** --sheets goes from 0 to 39: how many there are behind the first one. */
const count = ARRIVALS.map((px, i) => `${at(px)}{--sheets:${i + 1}}`).join("");

/**
 * The sheets that are coming are a few that take turns, not 39: once there, a sheet is one more
 * edge of the block. The wide journey has five, so a flight never ends before its time; a phone,
 * three.
 */
export const FLIGHTS = 5;
const PHONE_FLIGHTS = 3;
const FLIGHT = 0.055 * COUNT;

/** All the flights of one of them. `y` is where a sheet begins, under its place. */
function flights(name: string, turn: number, turns: number, y: number, ease: string): string {
  let free = 0;
  const steps = ARRIVALS.flatMap((px, i) => {
    if (i % turns !== turn) return [];
    const from = Math.max(px - FLIGHT, free + 0.5);
    free = px;
    const place = `var(--edge)*${i + 1}`;
    return [
      `${at(from)}{opacity:0;transform:translateY(calc(${place} + ${y}px));${ease}}`,
      ease && `${at(from + 0.55 * (px - from))}{opacity:1}`,
      `${at(px - 0.3)}{opacity:1;transform:translateY(calc(${place}))}`,
      `${at(px)}{opacity:0;transform:translateY(calc(${place}))}`,
    ];
  });
  return `@keyframes ${name}-${turn}{0%{opacity:0}${steps.join("")}100%{opacity:0}}`;
}

const EASE = "animation-timing-function:cubic-bezier(.3,0,.25,1)";

export const pileKeyframes = [
  `@keyframes pile-count{0%{--sheets:0}${count}100%{--sheets:39}}`,
  ...Array.from({ length: FLIGHTS }, (_, i) => flights("pile-flight", i, FLIGHTS, 130, EASE)),
  ...Array.from({ length: PHONE_FLIGHTS }, (_, i) =>
    flights("pile-flight-phone", i, PHONE_FLIGHTS, 58, ""),
  ),
].join("");
