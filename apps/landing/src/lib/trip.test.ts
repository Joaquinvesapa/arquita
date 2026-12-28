import assert from "node:assert/strict";
import { test } from "node:test";

import { bezier, placeInIndex, placeInTrip, sectionAt } from "./trip.ts";

void test("an easing begins at 0, ends at 1 and never goes back", () => {
  const ease = bezier(0.25, 0.15, 0.45, 1);
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  let last = 0;
  for (let time = 0; time <= 1; time += 0.01) {
    assert.ok(ease(time) >= last);
    last = ease(time);
  }
  // The straight line is its own answer.
  assert.ok(Math.abs(bezier(0, 0, 1, 1)(0.3) - 0.3) < 0.001);
});

void test("a trip leaves from where the page is and arrives where the link says", () => {
  const trip = { from: 900, to: 4200 };
  assert.equal(placeInTrip(trip, 0), 900);
  assert.equal(placeInTrip(trip, 1), 4200);
  assert.equal(placeInTrip({ from: 4200, to: 0 }, 1), 0);
});

void test("a launch gets to the app before the 40 run", () => {
  const trip = { from: 4200, to: 7900, via: 5360 };
  assert.equal(placeInTrip(trip, 0), 4200);
  assert.ok(Math.abs(placeInTrip(trip, 0.27) - 5360) < 1);
  assert.equal(placeInTrip(trip, 1), 7900);
  // From after the app there is nothing to pass by.
  assert.ok(placeInTrip({ ...trip, from: 6000 }, 0.01) >= 6000);
});

void test("the current section is the last one that has begun", () => {
  const starts = [0, 450, 3900];
  assert.equal(sectionAt(-10, starts), 0);
  assert.equal(sectionAt(449, starts), 0);
  assert.equal(sectionAt(450, starts), 1);
  assert.equal(sectionAt(99999, starts), 2);
});

void test("dragging the index goes through the page and stays in it", () => {
  const stops = [0, 900, 4200];
  assert.equal(placeInIndex(0, stops), 0);
  assert.equal(placeInIndex(1.5, stops), 2550);
  assert.equal(placeInIndex(2, stops), 4200);
  assert.equal(placeInIndex(-3, stops), 0);
  assert.equal(placeInIndex(9, stops), 4200);
});
