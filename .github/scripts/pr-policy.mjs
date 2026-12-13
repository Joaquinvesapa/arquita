// Pull request policy, run by .github/workflows/pr-policy.yml.
// Rules (see CONTRIBUTING.md):
//   1. The PR description closes at least one open issue of this repository.
//   2. PRs into main come only from development of this repository, and the
//      closed issue carries the `release` label.
//   3. A PR in a stack below the top (stack.position < stack.size) instead
//      references an open issue with `Refs #N` and uses no closing keyword; the
//      top PR and PRs outside a stack follow rule 1. The stack is read from the
//      REST API when the check runs.
// No dependencies on purpose: the workflow runs it with the runner's Node.

import { pathToFileURL } from "node:url";

const RELEASE_BASE = "main";
const RELEASE_HEAD = "development";
const RELEASE_LABEL = "release";
// Keyword and number on the same line, as GitHub requires to link the issue.
const CLOSING_REFERENCE = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?[ \t]+#(\d+)\b/gi;
const REFERENCE = /\bref(?:s)?:?[ \t]+#(\d+)\b/gi;
// Any closing keyword followed by any issue reference GitHub could honor
// (#N, GH-N, owner/repo#N or an issue URL), also with Markdown emphasis or a
// link around it. Checked on the raw body, without stripping code or comments:
// stricter than GitHub on purpose, because a layer below the top of a stack
// must never close the feature issue.
const ANY_CLOSING_REFERENCE =
  /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)[*_]*:?[\s*_[]*(?:#\d|gh-\d|[\w.-]+\/[\w.-]+#\d|https?:\/\/(?:www\.)?github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d)/i;
// Markdown that GitHub does not scan for references (unterminated runs to the end).
const NOT_LINKED = [
  /<!--[\s\S]*?(?:-->|$)/g,
  /^(```|~~~)[\s\S]*?(?:^\1|$(?![\s\S]))/gm,
  /`[^`\n]*`/g,
];

/**
 * Issue numbers referenced with a GitHub closing keyword ("Closes #12"),
 * ignoring HTML comments and code.
 * @param {string | null | undefined} body
 * @returns {number[]}
 */
export function findClosingIssueNumbers(body) {
  return findNumbers(body, CLOSING_REFERENCE);
}

/**
 * Issue numbers referenced with `Refs #12` / `Ref #12`, ignoring HTML comments
 * and code.
 * @param {string | null | undefined} body
 * @returns {number[]}
 */
export function findReferencedIssueNumbers(body) {
  return findNumbers(body, REFERENCE);
}

/**
 * @param {string | null | undefined} body
 * @param {RegExp} pattern
 */
function findNumbers(body, pattern) {
  const text = NOT_LINKED.reduce((acc, strip) => acc.replace(strip, " "), body ?? "");
  const numbers = new Set();
  for (const match of text.matchAll(pattern)) {
    numbers.add(Number(match[1]));
  }
  return [...numbers];
}

/**
 * @typedef {{ state: string, isPullRequest: boolean, labels: string[] }} Issue
 * @typedef {{
 *   body: string | null | undefined,
 *   baseRef: string,
 *   headRef: string,
 *   headRepo: string,
 *   repo: string,
 *   stack: { position: number, size: number } | null,
 *   getIssue: (number: number) => Promise<Issue | null>,
 * }} PullRequest
 */

/**
 * @param {PullRequest} pr
 * @returns {Promise<{ ok: boolean, errors: string[] }>}
 */
export async function evaluatePullRequest(pr) {
  const errors = [];

  const isRelease = pr.baseRef === RELEASE_BASE;
  if (isRelease) {
    const sameRepo = pr.headRepo === pr.repo;
    if (!sameRepo || pr.headRef !== RELEASE_HEAD) {
      const head = sameRepo ? pr.headRef : `${pr.headRepo}:${pr.headRef}`;
      errors.push(`A ${RELEASE_BASE} solo se mergea desde ${RELEASE_HEAD} (recibido: ${head}).`);
    }
  }

  const belowTop = pr.stack !== null && pr.stack.position < pr.stack.size;
  let numbers = findClosingIssueNumbers(pr.body);
  if (belowTop && pr.stack) {
    if (ANY_CLOSING_REFERENCE.test(pr.body ?? "")) {
      errors.push(
        `Este PR es la capa ${pr.stack.position} de ${pr.stack.size} de un stack: no cierres el issue acá, se cerraría al mergear esta capa. Usá \`Refs #<número>\`; solo la capa de arriba lleva \`Closes\`.`,
      );
      numbers = [];
    } else {
      numbers = findReferencedIssueNumbers(pr.body);
      if (numbers.length === 0)
        errors.push(
          "Las capas intermedias de un stack referencian el issue de la feature con `Refs #<número>`.",
        );
    }
  } else if (numbers.length === 0) {
    errors.push("El PR tiene que cerrar un issue: agregá `Closes #<número>` en la descripción.");
  }
  if (numbers.length > 0) {
    const issues = await Promise.all(numbers.map((number) => pr.getIssue(number)));
    const issueErrors = numbers.flatMap((number, index) => {
      const issue = issues[index];
      if (issue === null) return [`#${number} no existe en este repositorio.`];
      if (issue.isPullRequest) return [`#${number} es un pull request, no un issue.`];
      if (issue.state !== "open") return [`#${number} está cerrado: referenciá un issue abierto.`];
      if (isRelease && !issue.labels.includes(RELEASE_LABEL))
        return [
          `#${number} no es un issue de release: a ${RELEASE_BASE} solo entra con un issue con el label \`${RELEASE_LABEL}\`.`,
        ];
      return [];
    });
    if (issueErrors.length === numbers.length) errors.push(...issueErrors);
  }

  return { ok: errors.length === 0, errors };
}

/**
 * @param {string} repo
 * @param {string} token
 * @returns {(number: number) => Promise<Issue | null>}
 */
function githubIssueFetcher(repo, token) {
  return async (number) => {
    const response = await fetch(`https://api.github.com/repos/${repo}/issues/${number}`, {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
      },
    });
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) throw new Error(`GitHub API ${response.status} al leer #${number}`);
    const issue = await response.json();
    return {
      state: issue.state,
      isPullRequest: issue.pull_request !== undefined,
      labels: issue.labels.map((/** @type {{ name: string }} */ label) => label.name),
    };
  };
}

/**
 * @param {string} repo
 * @param {string} token
 * @param {string} number
 * @returns {Promise<{ position: number, size: number } | null>}
 */
async function readStack(repo, token, number) {
  const response = await fetch(`https://api.github.com/repos/${repo}/pulls/${number}`, {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2026-03-10",
    },
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status} al leer el stack de #${number}`);
  return parseStack(await response.json());
}

/**
 * The PR's place in its stack, from the REST pull request resource. The
 * `stack` field is absent or null outside a stack; anything else that is not a
 * valid position and size fails the check instead of falling back.
 * @param {{ stack?: unknown }} pull
 * @returns {{ position: number, size: number } | null}
 */
export function parseStack(pull) {
  const stack = pull.stack;
  if (stack === undefined || stack === null) return null;
  const { position, size } = /** @type {{ position?: unknown, size?: unknown }} */ (stack);
  if (
    !Number.isInteger(position) ||
    !Number.isInteger(size) ||
    Number(position) < 1 ||
    Number(position) > Number(size)
  ) {
    throw new Error(`La API devolvió un stack inválido: ${JSON.stringify(stack)}`);
  }
  return { position: Number(position), size: Number(size) };
}

/** @param {string} name */
function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable de entorno ${name}`);
  return value;
}

async function main() {
  const repo = requireEnv("GITHUB_REPOSITORY");
  const token = requireEnv("GITHUB_TOKEN");
  const result = await evaluatePullRequest({
    body: process.env.PR_BODY,
    baseRef: requireEnv("BASE_REF"),
    headRef: requireEnv("HEAD_REF"),
    headRepo: requireEnv("HEAD_REPO"),
    repo,
    stack: await readStack(repo, token, requireEnv("PR_NUMBER")),
    getIssue: githubIssueFetcher(repo, token),
  });
  for (const error of result.errors) console.log(`::error title=pr-policy::${error}`);
  if (result.ok) console.log("pr-policy: OK");
  process.exitCode = result.ok ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main();
}
