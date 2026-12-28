// Structural checks on .github/workflows/ci.yml (plain text, no YAML parser).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const workflow = readFileSync(new URL("../workflows/ci.yml", import.meta.url), "utf8");

/** Text of a top-level job under `jobs:` (2-space indented key), up to the next job. */
function job(name) {
  const lines = workflow.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  assert.notEqual(start, -1, `job ${name} not found`);
  let end = start + 1;
  while (end < lines.length && !/^ {2}\S/.test(lines[end])) end++;
  return lines.slice(start, end).join("\n");
}

/** Steps of a job, each as text that starts with its name. */
function steps(name) {
  return job(name)
    .split(/^ {6}- /m)
    .slice(1);
}

/** @param {string} jobName @param {string} stepName */
function step(jobName, stepName) {
  const found = steps(jobName).find((text) => text.startsWith(`name: ${stepName}\n`));
  assert.ok(found, `step ${stepName} not found`);
  return found;
}

/**
 * Whether a step of `checks` runs with a scope. It only understands conditions
 * of the form `scope != 'a' && scope != 'b'`: the ones that fail safe.
 */
function runs(text, scope) {
  const condition = /^ {8}if: (.*)$/m.exec(text)?.[1];
  if (condition === undefined) return true;
  const expression = /^\$\{\{ (.*) \}\}$/.exec(condition)?.[1] ?? "";
  return expression.split(" && ").every((part) => {
    const skipped = /^needs\.receipt\.outputs\.scope != '(\w+)'$/.exec(part)?.[1];
    assert.ok(skipped, `unexpected condition: ${condition}`);
    return scope !== skipped;
  });
}

function commands(scope) {
  return steps("checks")
    .filter((text) => runs(text, scope))
    .map((text) => /^ {8}run: (.*)$/m.exec(text)?.[1])
    .filter((command) => command?.includes("pnpm"));
}

const FULL = [
  "pnpm install --frozen-lockfile",
  "pnpm turbo run db:generate",
  "pnpm fmt:check",
  "pnpm lint",
  "pnpm typecheck",
  "pnpm --filter @arquita/arca exec playwright install --with-deps chromium",
  "pnpm test",
  "pnpm test:github",
  "pnpm test:backups",
  "pnpm test:deploy",
  "pnpm build",
];

describe("ci.yml scopes", () => {
  it("runs install and format for docs", () => {
    assert.deepEqual(commands("docs"), ["pnpm install --frozen-lockfile", "pnpm fmt:check"]);
  });

  it("runs everything except the backup and deploy tests for code", () => {
    const slow = new Set(["pnpm test:backups", "pnpm test:deploy"]);
    assert.deepEqual(
      commands("code"),
      FULL.filter((command) => !slow.has(command)),
    );
  });

  it("runs everything for full, and for an empty or unknown scope", () => {
    for (const scope of ["full", "", "other"]) assert.deepEqual(commands(scope), FULL, scope);
  });

  it("always sets up the tree, pnpm and Node", () => {
    for (const text of steps("checks").slice(0, 4)) assert.doesNotMatch(text, /^ {8}if:/m);
  });

  it("decides the scope only without a receipt, and hands over the one that applies", () => {
    assert.match(
      step("receipt", "Decide the scope"),
      /if: \$\{\{ steps\.verify\.outputs\.verified != 'true' \}\}\n\s+run: node \.github\/scripts\/ci-scope\.mjs\n/,
    );
    assert.ok(
      job("receipt").includes(
        "scope: ${{ steps.verify.outputs.scope || steps.scope.outputs.scope }}\n",
      ),
    );
    assert.ok(
      step("ci", "Write receipt").includes("SCOPE: ${{ needs.receipt.outputs.scope }}\n"),
      "the receipt records the scope that the steps used",
    );
  });

  it("starts on every PR and push: a required check that does not start stays pending", () => {
    assert.doesNotMatch(workflow, /^\s*paths(-ignore)?:/m);
  });
});

describe("ci.yml gate and security", () => {
  it("runs the checks when the receipt job failed", () => {
    assert.ok(
      job("checks").includes(
        "if: ${{ !cancelled() && needs.receipt.outputs.verified != 'true' }}\n",
      ),
    );
  });

  it("always reports `ci`, or `ci (push)` on pushes", () => {
    const ci = job("ci");
    assert.ok(ci.includes("name: ${{ github.event_name == 'push' && 'ci (push)' || 'ci' }}\n"));
    assert.ok(ci.includes("needs: [receipt, checks]\n"));
    assert.ok(ci.includes("if: ${{ always() }}\n"));
  });

  it("only reads", () => {
    assert.match(workflow, /^permissions:\n {2}contents: read\n\n/m);
    assert.doesNotMatch(workflow, /: write\b|write-all/);
  });

  it("pins every action by hash and keeps no credentials in a checkout", () => {
    const uses = [...workflow.matchAll(/uses: (\S+)/g)].map((match) => match[1]);
    assert.ok(uses.length > 0);
    for (const action of uses) assert.match(action, /@[0-9a-f]{40}$/);
    const checkouts = ["receipt", "checks", "ci"]
      .flatMap(steps)
      .filter((text) => text.includes("actions/checkout@"));
    assert.equal(checkouts.length, 3);
    for (const text of checkouts) assert.match(text, /persist-credentials: false/);
  });

  it("passes every expression to run through env", () => {
    for (const text of ["receipt", "checks", "ci"].flatMap(steps)) {
      const run = /^ {8}run:.*(?:\n(?: {10}.*)?)*/m.exec(text)?.[0] ?? "";
      assert.doesNotMatch(run, /\$\{\{/);
    }
  });
});
