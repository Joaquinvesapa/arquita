// Release tag check, used by .github/workflows/release.yml (see CONTRIBUTING.md).
//
// Only a tag `vX.Y.Z` whose commit is on main publishes images. Anything else
// fails the workflow before any build, with a message naming the reason.
//
// Usage: TAG=vX.Y.Z node release-tag.mjs   → prints the version and short sha
// No dependencies on purpose: the workflow runs it with the runner's Node.

import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

// SemVer core, no leading zeros (S1).
const RELEASE_TAG = /^v((0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*))$/;
const MAIN_REF = "origin/main";

/**
 * @param {string} tag
 * @returns {{ tag: string, version: string }}
 */
export function parseReleaseTag(tag) {
  const match = RELEASE_TAG.exec(tag);
  if (!match) throw new Error(`Tag ${tag} is not a release tag (vX.Y.Z).`);
  return { tag, version: match[1] };
}

/**
 * Checks the tag format and that its commit is reachable from origin/main.
 * @param {string} tag
 * @param {{ cwd?: string }} [options]
 * @returns {{ version: string, shortSha: string }}
 */
export function checkReleaseTag(tag, { cwd } = {}) {
  const { version } = parseReleaseTag(tag);
  const git = (/** @type {string[]} */ ...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  let sha;
  try {
    sha = git("rev-parse", "--verify", "--quiet", `refs/tags/${tag}^{commit}`);
  } catch {
    throw new Error(`Tag ${tag} does not exist.`);
  }
  try {
    git("merge-base", "--is-ancestor", sha, MAIN_REF);
  } catch {
    throw new Error(`Tag ${tag} points to ${sha}, which is not on main.`);
  }
  return { version, shortSha: sha.slice(0, 7) };
}

function main() {
  try {
    const { version, shortSha } = checkReleaseTag(process.env.TAG ?? "");
    console.log(`Release ${process.env.TAG}: version ${version}, commit ${shortSha}.`);
  } catch (error) {
    console.log(`::error::${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
