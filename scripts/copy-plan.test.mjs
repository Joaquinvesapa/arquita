import assert from "node:assert/strict";
import { test } from "node:test";

import { copiesFrom, copyEnv, copyPlan, ENV_MARK, firstFree } from "./copy-plan.mjs";

const plan = copyPlan(1, 5440);

test("no two copies share a port, a host or a database, nor use the ones of the main checkout", () => {
  const plans = Array.from({ length: 30 }, (_, i) => copyPlan(i + 1, 5440));
  const all = plans.flatMap((p) => [
    p.ports.app,
    p.ports.landing,
    p.database,
    p.testDatabase,
    new URL(p.appUrl).hostname,
  ]);
  assert.equal(new Set(all).size, all.length);
  for (const main of [3000, 3001, "arquita", "localhost"]) assert.ok(!all.includes(main));
  assert.ok(plans.every((p) => !p.databaseUrl.includes(":5433/")));
});

test("takes the lowest free number", () => {
  assert.equal(firstFree([]), 1);
  assert.equal(firstFree([1, 2, 4]), 3);
});

test("reads the copies from their databases, and ignores any other", () => {
  assert.deepEqual(
    copiesFrom([
      ["copy_10", "/b"],
      ["copy_2", "/a"],
      ["copy_2_test", ""],
      ["arquita", ""],
      ["postgres", ""],
    ]),
    [
      { number: 2, folder: "/a" },
      { number: 10, folder: "/b" },
    ],
  );
});

test("generates the secrets once and keeps what somebody added", () => {
  let n = 0;
  const secret = () => `secret-${(n += 1)}`;
  const first = copyEnv(null, plan, secret);
  assert.ok(first.startsWith(ENV_MARK));
  assert.match(first, /^BETTER_AUTH_SECRET=secret-1$/m);
  assert.match(first, /^CREDENTIALS_ENCRYPTION_KEY=secret-2$/m);
  assert.equal(copyEnv(first, plan, secret), first);

  const moved = copyEnv(`${first}HEADLESS=false\n`, copyPlan(2, 5500), secret);
  assert.match(moved, /^HEADLESS=false$/m);
  assert.match(moved, /^BETTER_AUTH_SECRET=secret-1$/m);
  assert.match(moved, /^DATABASE_URL=postgresql:\/\/arquita:arquita@localhost:5500\/copy_2$/m);
  assert.equal(moved.match(/DATABASE_URL/g).length, 1);
  assert.equal(n, 2);
});

test("turns the worker off once, and keeps it on for whoever turned it on", () => {
  const first = copyEnv(null, plan, () => "x");
  assert.match(first, /^ARCA_WORKER=off$/m);
  const on = first.replace("ARCA_WORKER=off", "ARCA_WORKER=on");
  assert.equal(
    copyEnv(on, plan, () => "x"),
    on,
  );
});

test("leaves alone a .env it did not write", () => {
  assert.equal(
    copyEnv("DATABASE_URL=mine\n", plan, () => "x"),
    null,
  );
  assert.equal(
    copyEnv("", plan, () => "x"),
    null,
  );
});
