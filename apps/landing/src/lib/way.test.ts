import assert from "node:assert/strict";
import { test } from "node:test";

import { Line } from "./line.ts";
import { way } from "./way.ts";

const near = (got: number, want: number) =>
  assert.ok(Math.abs(got - want) < 0.5, `${got} is not ${want}`);

void test("a line knows its length and how to draw itself", () => {
  const line = new Line(0, 0).vertical(100).turn(10, 110, "left").horizontal(60);
  assert.equal(line.d, "M0,0V100A10,10 0 0 0 10,110H60");
  near(line.length, 100 + (Math.PI / 2) * 10 + 50);
  // A quarter of an ellipse of 29x60, measured by a browser (getTotalLength).
  near(new Line(0, 0).turn(29, 60, "right").length, 72.05);
});

void test("the 20 stops of a side end where their line ends", () => {
  for (const [name, { pile }] of Object.entries(way)) {
    assert.ok(pile?.stops, name);
    const { before, gap } = pile.stops;
    const out = pile.inks.find((ink) => ink.part === "out");
    near(before + 19 * gap, Number(out?.drawn[1]));
  }
});
