// Structural checks on .github/workflows/release.yml (plain text, no YAML parser).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const workflow = readFileSync(new URL("../workflows/release.yml", import.meta.url), "utf8");

/** Text of a top-level job under `jobs:` (2-space indented key), up to the next job. */
function job(name) {
  const lines = workflow.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  assert.notEqual(start, -1, `job ${name} not found`);
  let end = start + 1;
  while (end < lines.length && !/^ {2}\S/.test(lines[end]) && !/^\S/.test(lines[end])) end++;
  return lines.slice(start, end).join("\n");
}

describe("release.yml", () => {
  it("never falls back from a production variable to a placeholder", () => {
    assert.doesNotMatch(workflow, /vars\.NEXT_PUBLIC_\w+\s*\|\|/);
  });

  it("never tags latest", () => {
    assert.match(workflow, /latest=false/);
    assert.doesNotMatch(workflow, /type=raw,value=latest/);
  });

  it("builds PRs without publish rights, login or push", () => {
    const build = job("build");
    assert.match(build, /if: \$\{\{ github\.event_name == 'pull_request' \}\}/);
    assert.doesNotMatch(build, /packages: write/);
    assert.doesNotMatch(build, /docker\/login-action/);
    assert.doesNotMatch(build, /environment:/);
    assert.match(build, /push: false/);
  });

  it("publishes only on tag pushes, from the production environment", () => {
    const publish = job("publish");
    assert.match(publish, /if: \$\{\{ github\.event_name == 'push' \}\}/);
    assert.match(publish, /needs: tag/);
    assert.match(publish, /environment: production/);
    assert.match(publish, /packages: write/);
    assert.match(publish, /APP_URL: \$\{\{ vars\.NEXT_PUBLIC_APP_URL \}\}/);
    assert.match(publish, /LANDING_URL: \$\{\{ vars\.NEXT_PUBLIC_LANDING_URL \}\}/);
    assert.match(publish, /push: true/);
  });

  it("uses no GHA cache", () => {
    assert.doesNotMatch(workflow, /type=gha/);
  });
});
