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

/** In a phone the sheets that are coming are three that take turns, not 39. */
const TURNS = 3;
const FLIGHT = 0.055 * COUNT;
function flight(turn: number): string {
  let free = 0;
  const steps = ARRIVALS.flatMap((px, i) => {
    if (i % TURNS !== turn) return [];
    const y = (i + 1) * 3;
    const from = Math.max(px - FLIGHT, free + 0.5);
    free = px;
    return [
      `${at(from)}{opacity:0;transform:translateY(${y + 58}px)}`,
      `${at(px - 0.3)}{opacity:1;transform:translateY(${y}px)}`,
      `${at(px)}{opacity:0;transform:translateY(${y}px)}`,
    ];
  });
  return `@keyframes pile-flight-${turn + 1}{0%{opacity:0}${steps.join("")}100%{opacity:0}}`;
}

export const pileKeyframes = [
  `@keyframes pile-count{0%{--sheets:0}${count}100%{--sheets:39}}`,
  ...Array.from({ length: TURNS }, (_, turn) => flight(turn)),
].join("");
