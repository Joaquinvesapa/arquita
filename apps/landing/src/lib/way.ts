import { Line } from "./line.ts";

/**
 * "El camino": one line that goes from the mark to the last button, with a tone at one side.
 * Each scene has its piece, in px from an anchor of the scene (its center, almost always).
 * Two pieces meet in a vertical stretch at the same x, so the height of the window only makes
 * that stretch longer.
 *
 * `drawn` says how much of a line is there at each moment of the scroll; the CSS of each scene
 * says when those moments are (way.css). The part of a piece that comes from the scene before is
 * FAR long, so a point of it is written from there.
 */
export type Ink = { part: string; d: string; drawn: (number | string)[] };
/** The 40 dots of the pile, 20 at each side: from the card outwards, `before` px and then one each `gap`. */
export type Stops = { first: string; last: string; before: number; gap: number };
export type Piece = {
  tone: string;
  inks: Ink[];
  born?: { x: number; y: number };
  stops?: Stops;
};
export type PieceName = "hero" | "pile" | "app" | "chat" | "keys" | "end" | "button";

const FAR = 3000;
/** The tone fills the left side, as far as any window goes. */
const EDGE = -2000;
/** Nothing yet: a little less than 0, so the round end of the line does not show. */
const NONE = -10;

const stops = (first: Line, last: Line, before: number): Stops => ({
  first: first.d,
  last: last.d,
  before,
  // Half a px less than what fits: a dot at the very end of a path is not drawn.
  gap: Math.round(((first.length - 0.5 - before) / 19) * 100) / 100,
});

const ink = (part: string, line: Line, ...drawn: Ink["drawn"]): Ink => ({
  part,
  d: line.d,
  drawn: drawn.map((at) => (typeof at === "number" ? Math.round(at * 10) / 10 : at)),
});

/** `base` px of the line plus what the window measures. */
const plusWindow = (base: number, window = "100vh") => `calc(${Math.round(base)}px + ${window})`;
const minusWindow = (base: number, window = "100vh") => `calc(${Math.round(base)}px - ${window})`;

type Wide = {
  /** The vertical stretches: at the sides of the pile, right of the app, under the chats, center. */
  side: number;
  right: number;
  chat: number;
  middle: number;
  hero: { from: number; r: number; y: number };
  pile: { r: number; from: number; stops: number; before: number };
  app: { from: number; r: number; turn: number };
  /** How much higher than in a common window the chats are. */
  up: number;
  end: { r: number; card: number; cardTop: number; from: number; button: number };
};

function wide(c: Wide): Record<Exclude<PieceName, "button">, Piece> {
  const { side, right, chat, middle } = c;

  const { from, r, y } = c.hero;
  const hero = () =>
    new Line(-side, from)
      .vertical(y - r)
      .turn(-side + r, y, "left")
      .horizontal(side - r)
      .turn(side, y + r, "right");
  const heroMiddle = hero().length - (Math.PI / 2) * r - (side - r);
  const stopsTop = -c.pile.stops;

  const pileIn = () =>
    new Line(side, -FAR)
      .vertical(-c.pile.r)
      .turn(side - c.pile.r, 0, "right")
      .horizontal(c.pile.from);
  const pileOut = () =>
    new Line(-c.pile.from, 0).horizontal(-side + c.pile.r).turn(-side, c.pile.r, "left");

  const app = () =>
    new Line(-side, -FAR).vertical(c.app.from).turn(-side + c.app.r, c.app.from + c.app.r, "left");
  const appY = c.app.from + c.app.r;
  const appTurned = () =>
    app()
      .horizontal(right - c.app.turn)
      .turn(right, appY + c.app.turn, "right");

  const chatLine = () =>
    new Line(right, -FAR)
      .vertical(-63 - c.up)
      .turn(right - 100, 37 - c.up, "right")
      .horizontal(chat + 60)
      .turn(chat, 97 - c.up, "left");

  const keys = () =>
    new Line(chat, -2)
      .vertical(95)
      .turn(chat + 100, 195, "left")
      .horizontal(middle - 100)
      .turn(middle, 295, "right");

  const { end } = c;
  const endLine = () =>
    new Line(-c.pile.from - 10, end.card)
      .horizontal(-side + end.r)
      .turn(-side, end.card + end.r, "left")
      .vertical(end.button - 100)
      .turn(-side + 100, end.button, "left");

  return {
    hero: {
      tone: `${hero().vertical(FAR).d}H${EDGE}V-1000H${-side}Z`,
      inks: [
        ink(
          "line",
          hero().vertical(FAR),
          heroMiddle,
          hero().length,
          plusWindow(hero().length + stopsTop - (y + r)),
        ),
      ],
      born: { x: -side, y: from },
    },
    pile: {
      tone: `${pileIn().horizontal(-side + c.pile.r).d}A${c.pile.r},${c.pile.r} 0 0 0 ${-side},${c.pile.r}V${FAR}H${EDGE}V${-FAR}Z`,
      inks: [
        ink(
          "in",
          pileIn(),
          minusWindow(FAR + y + r),
          FAR + stopsTop,
          pileIn().length - c.pile.before,
          pileIn().length + 2,
        ),
        ink(
          "out",
          pileOut().vertical(FAR),
          NONE,
          pileOut().length + c.pile.stops - c.pile.r,
          plusWindow(pileOut().length + c.app.from - c.pile.r),
        ),
      ],
      stops: stops(
        new Line(c.pile.from, 0)
          .horizontal(side - c.pile.r)
          .turn(side, -c.pile.r, "left")
          .vertical(stopsTop),
        pileOut().vertical(c.pile.stops),
        c.pile.before,
      ),
    },
    app: {
      tone: `${appTurned().vertical(FAR).d}H${EDGE}V${-FAR}Z`,
      inks: [
        ink(
          "line",
          appTurned().vertical(FAR),
          minusWindow(FAR + c.pile.stops),
          FAR + c.app.from,
          app().length + 240,
          appTurned().length,
          plusWindow(appTurned().length),
        ),
      ],
    },
    chat: {
      tone: `${chatLine().vertical(FAR).d}H${EDGE}V${-FAR}Z`,
      inks: [
        // Down to where the line of the app is when the window goes up, and no further.
        ink(
          "to",
          new Line(right, appY + c.app.turn - FAR).vertical(appY + c.app.turn),
          minusWindow(FAR),
          FAR,
        ),
        ink(
          "off",
          new Line(chat, 278 + (c.up ? 572 : 0)).vertical(FAR),
          NONE,
          `calc(50vh - ${278 + (c.up ? 572 : 0)}px)`,
        ),
      ],
    },
    keys: {
      tone: `${keys().vertical(642).d}H${EDGE}V-2Z`,
      inks: [ink("line", keys().vertical(642), NONE, keys().length + 155, keys().length + 347)],
    },
    end: {
      tone: `M${middle},-1600V${end.card - 60}A60,60 0 0 1 ${middle - 60},${end.card}H${-side + end.r}A${end.r},${end.r} 0 0 0 ${-side},${end.card + end.r}V${end.button - 100}A100,100 0 0 0 ${-side + 100},${end.button}H${-EDGE}V1600H${EDGE}V-1600Z`,
      inks: [
        ink(
          "to",
          new Line(middle, -1600).vertical(end.cardTop),
          "calc(1648px - 50vh)",
          1600 + end.cardTop,
        ),
        ink("off", endLine().horizontal(end.from), NONE, endLine().horizontal(end.from).length),
      ],
    },
  };
}

const common = { right: 560, chat: -300, middle: 20, up: 0 };

const phoneHero = () => new Line(-165, -390).vertical(-60).turn(-105, 0, "left").horizontal(105);
const phonePileIn = (from = -FAR) =>
  new Line(165, from).vertical(-60).turn(136, 0, "right").horizontal(100);
const phonePileOut = () => new Line(-100, 0).horizontal(-136).turn(-165, 60, "left");
const phoneApp = () =>
  new Line(-165, -FAR).vertical(-80).turn(-85, 0, "left").horizontal(85).turn(165, 80, "right");
const phoneChat = () =>
  new Line(165, -FAR).vertical(-80).turn(85, 0, "right").horizontal(-85).turn(-165, 80, "left");
/** In a tall phone the line passes between the chat and the operation, one under the other. */
const phoneTallChat = () =>
  new Line(165, -FAR)
    .vertical(-330)
    .turn(85, -250, "right")
    .horizontal(80)
    .turn(0, -170, "left")
    .vertical(70)
    .turn(-80, 150, "right")
    .horizontal(-85)
    .turn(-165, 230, "left");
const phoneKeys = () =>
  new Line(-165, -FAR).vertical(-40).turn(-125, 0, "left").horizontal(125).turn(165, 40, "right");
const phoneButton = () => new Line(-165, -150).vertical(-50).turn(-115, 0, "left").horizontal(-107);

const leftOf = (line: Line) => `${line.vertical(FAR).d}H${EDGE}V${-FAR}Z`;
const phonePileTone = `${phonePileIn().horizontal(-136).d}A29,60 0 0 0 -165,60V${FAR}H${EDGE}V${-FAR}Z`;

const PHONE_BEFORE = 44;
function phonePile(end: number): Piece {
  return {
    tone: phonePileTone,
    inks: [
      ink(
        "in",
        phonePileIn(),
        minusWindow(FAR + 250, "100lvh"),
        FAR - end,
        phonePileIn().length - PHONE_BEFORE,
        phonePileIn().length,
      ),
      ink(
        "out",
        phonePileOut().vertical(FAR),
        NONE,
        phonePileOut().length + end - 60,
        plusWindow(-122, "100lvh"),
      ),
    ],
    stops: stops(
      new Line(100, 0).horizontal(136).turn(165, -60, "left").vertical(-end),
      phonePileOut().vertical(end),
      PHONE_BEFORE,
    ),
  };
}

/** `from`: where the pile left the line. */
const phoneAppPiece = (from: number): Piece => ({
  tone: leftOf(phoneApp()),
  inks: [
    ink(
      "line",
      phoneApp().vertical(FAR),
      minusWindow(FAR + from, "100lvh"),
      FAR - 170,
      FAR - 80,
      phoneApp().length + 70,
      plusWindow(phoneApp().length + 70, "100lvh"),
    ),
  ],
});

const phone: Record<PieceName, Piece> = {
  hero: {
    tone: `${phoneHero().turn(165, 60, "right").vertical(FAR).d}H${EDGE}V-900H-165Z`,
    inks: [
      ink(
        "line",
        phoneHero().turn(165, 60, "right").vertical(FAR),
        phoneHero().length - 105,
        phoneHero().turn(165, 60, "right").length,
        plusWindow(265, "100lvh"),
      ),
    ],
    born: { x: -165, y: -390 },
  },
  pile: phonePile(243),
  app: phoneAppPiece(243),
  chat: {
    tone: leftOf(phoneChat()),
    inks: [
      ink(
        "line",
        phoneChat().vertical(FAR),
        minusWindow(FAR + 150, "100lvh"),
        FAR - 80,
        phoneChat().length,
        plusWindow(phoneChat().length - 45, "100lvh"),
      ),
    ],
  },
  keys: {
    tone: leftOf(phoneKeys()),
    inks: [
      ink(
        "line",
        phoneKeys().vertical(FAR),
        minusWindow(FAR - 175, "100lvh"),
        FAR - 40,
        phoneKeys().length,
        plusWindow(phoneKeys().length - 343, "100lvh"),
      ),
    ],
  },
  end: {
    tone: phonePileTone,
    inks: [
      ink("to", phonePileIn(), minusWindow(FAR + 283, "100lvh"), FAR - 60, phonePileIn().length),
      ink("off", phonePileOut().vertical(130), NONE, phonePileOut().vertical(130).length),
    ],
  },
  button: {
    tone: `M-165,-50A50,50 0 0 0 -115,0H${-EDGE}V${FAR}H${EDGE}V-50Z`,
    inks: [ink("line", phoneButton(), NONE, phoneButton().length)],
  },
};

/** The shapes of the way: for each width of the wide layout, and for each height of a phone. */
export const way: Record<string, Partial<Record<PieceName, Piece>>> = {
  wide: wide({
    ...common,
    side: 585,
    hero: { from: -150, r: 160, y: 150 },
    pile: { r: 150, from: 370, stops: 302, before: 34 },
    app: { from: -342, r: 90, turn: 120 },
    end: { r: 150, card: -96, cardTop: -235, from: -176, button: 211.5 },
  }),
  compact: wide({
    ...common,
    right: 430,
    side: 450,
    hero: { from: -150, r: 120, y: 150 },
    pile: { r: 80, from: 340, stops: 306, before: 34 },
    app: { from: -342, r: 90, turn: 120 },
    end: { r: 100, card: -91, cardTop: -230, from: -176, button: 206 },
  }),
  tall: wide({
    ...common,
    side: 628,
    up: 572,
    hero: { from: -420, r: 230, y: 250 },
    pile: { r: 100, from: 480, stops: 707.4, before: 52 },
    app: { from: -944, r: 120, turn: 120 },
    end: { r: 100, card: -98, cardTop: -294, from: -176, button: 270.5 },
  }),
  phone,
  "phone-tall": {
    pile: phonePile(376.4),
    app: phoneAppPiece(376),
    chat: {
      tone: leftOf(phoneTallChat()),
      inks: [
        ink(
          "line",
          phoneTallChat().vertical(FAR),
          minusWindow(FAR + 97, "100lvh"),
          FAR + 40,
          FAR + 150,
          plusWindow(FAR + 175, "100lvh"),
        ),
      ],
    },
  },
};
