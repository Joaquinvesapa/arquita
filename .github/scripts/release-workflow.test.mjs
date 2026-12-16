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

/** Text of every `run:` value (single line or block) inside a job. */
function runBlocks(text) {
  const lines = text.split("\n");
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s*)(?:- )?run:(.*)$/.exec(lines[i]);
    if (!m) continue;
    const indent = m[1].length + (lines[i].trimStart().startsWith("- ") ? 2 : 0);
    const body = [m[2]];
    let j = i + 1;
    while (j < lines.length && (lines[j].trim() === "" || lines[j].search(/\S/) > indent)) {
      body.push(lines[j]);
      j++;
    }
    blocks.push(body.join("\n"));
  }
  return blocks;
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

  it("can be dispatched with an across_migrations boolean input", () => {
    assert.match(workflow, /\n {2}workflow_dispatch:\n {4}inputs:\n {6}across_migrations:\n/);
    const input = workflow.slice(workflow.indexOf("across_migrations:"));
    assert.match(input.slice(0, 300), /type: boolean/);
    assert.match(input.slice(0, 300), /default: false/);
  });

  it("runs the tag check on pushes and dispatches", () => {
    const tag = job("tag");
    assert.match(tag, /github\.event_name == 'push'/);
    assert.match(tag, /github\.event_name == 'workflow_dispatch'/);
  });

  it("deploys after tag and publish, only when AUTO_DEPLOY is on", () => {
    const deploy = job("deploy");
    assert.match(deploy, /needs: \[tag, publish\]/);
    assert.ok(
      deploy.includes(
        "if: always() && needs.tag.result == 'success' && vars.AUTO_DEPLOY == 'true' && " +
          "(needs.publish.result == 'success' || (github.event_name == 'workflow_dispatch' && " +
          "needs.publish.result == 'skipped'))",
      ),
      "deploy if",
    );
    assert.match(deploy, /environment: production/);
    assert.match(deploy, /timeout-minutes: 40/);
    assert.match(deploy, /permissions:\n\s+contents: read/);
    assert.doesNotMatch(deploy, /packages: write/);
  });

  it("runs one production deploy at a time, never cancelling one", () => {
    const deploy = job("deploy");
    assert.match(deploy, /concurrency:\n\s+group: deploy-production\n\s+cancel-in-progress: false/);
  });

  it("pins the server host key", () => {
    const deploy = job("deploy");
    assert.match(deploy, /StrictHostKeyChecking=yes/);
    assert.doesNotMatch(workflow, /StrictHostKeyChecking=(no|accept-new)/);
    assert.match(deploy, /UserKnownHostsFile=/);
    assert.match(deploy, /IdentitiesOnly=yes/);
    assert.match(deploy, /BatchMode=yes/);
    assert.match(deploy, /secrets\.DEPLOY_KNOWN_HOSTS/);
  });

  it("passes every expression to deploy run blocks through env", () => {
    const blocks = runBlocks(job("deploy"));
    assert.ok(blocks.length >= 2, "deploy has run steps");
    for (const block of blocks) assert.doesNotMatch(block, /\$\{\{/);
  });

  it("sends only the deploy command and maps exit 3 to a rollback error", () => {
    const deploy = job("deploy");
    assert.match(deploy, /"deploy \$TAG/);
    assert.match(deploy, /--across-migrations/);
    assert.match(
      deploy,
      /::error::Deploy of \$TAG failed; production was rolled back to the previous version\./,
    );
  });

  it("always removes the deploy key", () => {
    const deploy = job("deploy");
    const step = deploy.slice(deploy.lastIndexOf("- name:"));
    assert.match(step, /if: always\(\)/);
    assert.match(step, /rm -f/);
  });
});
