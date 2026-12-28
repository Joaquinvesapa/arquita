// CI scope, used by .github/workflows/ci.yml (see CONTRIBUTING.md).
//
// The scope says how much of the CI a run needs, from the files that differ
// between development and the tree under test. The highest file wins:
//   docs  documentation only: install and format;
//   code  everything except the backup and deploy script tests;
//   full  everything.
// Only a PR that lands in development can be `docs` or `code`. Whatever cannot
// be determined is `full`.
//
// Usage: node ci-scope.mjs   → writes the scope output
// Only for a throwaway checkout: the depth-1 fetch makes the clone shallow.
// No dependencies on purpose: the workflow runs it with the runner's Node.

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const TARGET = "development";
const RELEASE_BASE = "main";
const FETCH_TIMEOUT_MS = 60_000;
const FULL = /^(?:docker\/|\.github\/|(?:\.gitignore|\.nvmrc|package\.json)$)/;
const DOCS = /\.md$|^(?:docs|odd|design)\/.*\.(?:html|css|json)$/s;

/**
 * @typedef {"docs" | "code" | "full"} Scope
 * @typedef {{ scope: Scope, reason: string }} Decision
 * @typedef {{ stackBase: () => string | null, changedFiles: () => string[] }} ScopeApi
 */

/**
 * @param {unknown} value
 * @returns {value is Scope}
 */
export function isScope(value) {
  return value === "docs" || value === "code" || value === "full";
}

/**
 * @param {string} file path from the root of the repository
 * @returns {Scope}
 */
export function fileScope(file) {
  if (FULL.test(file)) return "full";
  return DOCS.test(file) ? "docs" : "code";
}

/**
 * The highest scope of the files, and the first file that asks for it.
 * @param {string[]} files
 * @returns {Decision}
 */
export function scopeOf(files) {
  if (files.length === 0)
    return { scope: "full", reason: `no hay diferencias con ${TARGET} para decidir` };
  for (const scope of /** @type {const} */ (["full", "code"])) {
    const file = files.find((candidate) => fileScope(candidate) === scope);
    // JSON keeps a name with line breaks from writing its own lines in the log.
    if (file !== undefined)
      return { scope, reason: `cambia ${JSON.stringify(file)} (archivos: ${files.length})` };
  }
  return { scope: "docs", reason: `solo cambia documentación (archivos: ${files.length})` };
}

/**
 * Files that differ between two commits. Without rename detection, a file that
 * moves counts in both places; a submodule counts even if .gitmodules ignores it.
 * @param {string} from
 * @param {string} to
 * @param {string} [cwd]
 * @returns {string[]}
 */
export function changedFiles(from, to, cwd) {
  const args = [
    "diff-tree",
    "-r",
    "-z",
    "--name-only",
    "--no-renames",
    "--ignore-submodules=none",
    from,
    to,
    "--",
  ];
  return git(args, cwd).split("\0").filter(Boolean);
}

/**
 * Branch where a stack lands, from the REST pull request resource; null when
 * the PR is not in a stack.
 * @param {{ stack?: { base?: { ref?: unknown } } | null }} pull
 * @returns {string | null}
 */
export function parseStackBase(pull) {
  const ref = pull.stack?.base?.ref;
  return typeof ref === "string" ? ref : null;
}

/**
 * @param {{ event: string | undefined, baseRef: string | undefined, api: ScopeApi }} input
 * @returns {Decision}
 */
export function decideScope({ event, baseRef, api }) {
  try {
    if (event !== "pull_request") return { scope: "full", reason: "no es la corrida de un PR" };
    // The base of an upper layer of a stack is the branch of the layer below,
    // whether the stack lands in development or in main.
    const target = baseRef === TARGET || baseRef === RELEASE_BASE ? baseRef : api.stackBase();
    if (target !== TARGET)
      return {
        scope: "full",
        reason:
          target === null
            ? "no se sabe a qué rama va el PR"
            : `el PR va a ${JSON.stringify(target)}, no a ${TARGET}`,
      };
    return scopeOf(api.changedFiles());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { scope: "full", reason: `no se pudo calcular: ${message.replace(/\s+/g, " ").trim()}` };
  }
}

/**
 * @param {string[]} args
 * @param {string} [cwd]
 */
function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: FETCH_TIMEOUT_MS,
  });
}

/** @param {string} name */
function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable de entorno ${name}`);
  return value;
}

/** @type {ScopeApi} */
const actionsApi = {
  stackBase() {
    const path = `repos/${requireEnv("GITHUB_REPOSITORY")}/pulls/${requireEnv("PR_NUMBER")}`;
    const pull = execFileSync("gh", ["api", path], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return parseStackBase(JSON.parse(pull));
  },
  // development itself and not the first parent of the merge commit: in a stack
  // that parent already has the layers below.
  changedFiles() {
    git(["fetch", "--quiet", "--no-tags", "--depth=1", "origin", `refs/heads/${TARGET}`]);
    return changedFiles("FETCH_HEAD", "HEAD");
  },
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { scope, reason } = decideScope({
    event: process.env.GITHUB_EVENT_NAME,
    baseRef: process.env.BASE_REF,
    api: actionsApi,
  });
  console.log(`Alcance ${scope}: ${reason}.`);
  appendFileSync(requireEnv("GITHUB_OUTPUT"), `scope=${scope}\n`);
}
