import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { clients, digits } from "./clients.ts";

const WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

function hasRightCheckDigit(cuit: string): boolean {
  const sum = WEIGHTS.reduce((total, weight, i) => total + weight * Number(cuit[i]), 0);
  const rest = (11 - (sum % 11)) % 11;
  // 10 has no digit: ARCA gives another prefix, so no CUIT of that body is right.
  return rest === Number(cuit[10]);
}

void test("the check knows a right CUIT from a wrong one", () => {
  // ARCA's own.
  assert.equal(hasRightCheckDigit("33693450239"), true);
  assert.equal(hasRightCheckDigit("33693450238"), false);
});

void test("the example has 40 clients and no CUIT that could be real", () => {
  assert.equal(clients.length, 40);
  assert.equal(new Set(clients.map((client) => client.cuit)).size, 40);
  for (const { name, cuit } of clients) {
    assert.match(cuit, /^\d{2}-\d{8}-\d$/);
    assert.equal(hasRightCheckDigit(digits(cuit)), false, `${name}: ${cuit}`);
  }
});

void test("no CUIT is written by hand anywhere else in the page", () => {
  const src = join(import.meta.dirname, "..");
  for (const file of readdirSync(src, { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(file) || /lib\/clients(\.test)?\.ts$/.test(file)) continue;
    const text = readFileSync(join(src, file), "utf8");
    assert.doesNotMatch(text, /(?<!\d)(20|2[3-7]|3[034])-?\d{8}-?\d(?!\d)/, file);
  }
});
