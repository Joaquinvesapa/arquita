import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { checkReleaseTag, parseReleaseTag } from "./release-tag.mjs";

describe("parseReleaseTag", () => {
  for (const [tag, version] of [
    ["v0.0.0", "0.0.0"],
    ["v1.2.3", "1.2.3"],
    ["v0.5.0", "0.5.0"],
    ["v10.0.0", "10.0.0"],
    ["v10.20.300", "10.20.300"],
  ]) {
    it(`accepts ${tag}`, () => {
      assert.deepEqual(parseReleaseTag(tag), { tag, version });
    });
  }

  for (const tag of [
    // Leading zeros are not SemVer (S1).
    "v01.2.3",
    "v1.02.3",
    "v1.2.03",
    "v1.2",
    "1.2.3",
    "v1.2.3-rc.1",
    "v1.2.3.4",
    "V1.2.3",
    "v1.2.3 ",
    "",
    "latest",
  ]) {
    it(`rejects ${JSON.stringify(tag)}`, () => {
      assert.throws(() => parseReleaseTag(tag), {
        message: `Tag ${tag} is not a release tag (vX.Y.Z).`,
      });
    });
  }
});

describe("checkReleaseTag (git)", () => {
  /** @type {string} */
  let repo;
  const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();

  before(() => {
    repo = mkdtempSync(join(tmpdir(), "release-tag-"));
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    git("config", "commit.gpgsign", "false");
    git("config", "tag.gpgsign", "false");
    git("commit", "-q", "--allow-empty", "-m", "first");
    git("tag", "-a", "v1.0.0", "-m", "v1.0.0"); // annotated: resolved to its commit
    git("checkout", "-q", "-b", "side");
    git("commit", "-q", "--allow-empty", "-m", "side");
    git("tag", "v1.1.0");
    git("checkout", "-q", "main");
    git("tag", "bad-tag");
    // The workflow compares against origin/main: simulate the remote branch.
    git("update-ref", "refs/remotes/origin/main", "main");
  });

  after(() => rmSync(repo, { recursive: true, force: true }));

  it("passes a tag on main with its version and 7-char short sha", () => {
    const sha = git("rev-parse", "main");
    assert.deepEqual(checkReleaseTag("v1.0.0", { cwd: repo }), {
      version: "1.0.0",
      shortSha: sha.slice(0, 7),
    });
  });

  it("fails a tag whose commit is not on main", () => {
    const sha = git("rev-parse", "side");
    assert.throws(() => checkReleaseTag("v1.1.0", { cwd: repo }), {
      message: `Tag v1.1.0 points to ${sha}, which is not on main.`,
    });
  });

  it("fails a release-format tag that does not exist", () => {
    assert.throws(() => checkReleaseTag("v9.9.9", { cwd: repo }), {
      message: "Tag v9.9.9 does not exist.",
    });
  });

  it("fails a non-release tag before touching git", () => {
    assert.throws(() => checkReleaseTag("bad-tag", { cwd: repo }), {
      message: "Tag bad-tag is not a release tag (vX.Y.Z).",
    });
  });
});
