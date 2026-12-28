// CI receipts, used by .github/workflows/ci.yml (see CONTRIBUTING.md).
//
// A receipt says "CI passed for this exact Git tree, with this scope" (see
// ci-scope.mjs). Every successful CI run uploads one as the `ci-receipt`
// artifact. Before running the CI, a run looks for the receipt of the run that
// already tested the same code:
//   - push (after a merge): the merged PR's successful pull_request run;
//   - release PR (development → main): development's successful push run for
//     the PR head.
// The receipt is found by provenance, never by its hash, and then it must
// match: same tree as the one this run computed, same run, event, PR and head.
// A push to development takes over a receipt with any scope, and keeps that
// scope; whatever goes to main needs `full`.
// Anything missing or different means the full CI runs.
//
// Usage: node ci-receipt.mjs verify        → writes verified/tree/source-run/scope outputs
//        node ci-receipt.mjs write <file>   → writes the receipt of this run
// No dependencies on purpose: the workflow runs it with the runner's Node.

import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { isScope } from "./ci-scope.mjs";

const RECEIPT_VERSION = 2;
const RELEASE_BASE = "main";
const RELEASE_HEAD = "development";
const DEVELOPMENT_REF = `refs/heads/${RELEASE_HEAD}`;
const WORKFLOW_FILE = "ci.yml";
const ARTIFACT_NAME = "ci-receipt";
const POLL_MS = 15_000;
const WAIT_FOR_START_MS = 60_000;
const WAIT_FOR_RUN_MS = 10 * 60_000;
const RECEIPT_FILE = "receipt.json";
const MAX_RUNS = 5;
const GIT_SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/**
 * @typedef {{ number: number, baseRef: string, headRef: string, headRepo: string, headSha: string }} PullRequestContext
 * @typedef {import("./ci-scope.mjs").Scope} Scope
 * @typedef {{ event: string, sha: string, ref?: string, repo: string, pr: PullRequestContext | null }} RunContext
 * @typedef {{
 *   version: number, tree: string, scope: Scope, commit: string, event: string,
 *   pr: number | null, headSha: string | null, runId: number,
 *   verifiedBy: "ci" | "receipt", sourceRunId: number | null,
 * }} Receipt
 * @typedef {{ tree: string, runId: number, event: string, scope?: Scope, pr?: number, headSha?: string, commit?: string }} ExpectedReceipt
 * @typedef {{
 *   mergedPullRequest: (sha: string) => Promise<{ number: number, headSha: string } | null>,
 *   successfulRuns: (query: { event: string, headSha: string, branch?: string, waitForPending?: boolean }) => Promise<{ id: number }[]>,
 *   readReceipt: (runId: number) => Promise<unknown>,
 * }} ReceiptApi
 */

/**
 * Name of the job that gates a run (and of its check). Only pull_request runs
 * produce `ci`, the required check: a push run on development shares the
 * release PR's head commit, and its check must not satisfy the PR's.
 * Keep in sync with jobs.ci.name in .github/workflows/ci.yml.
 * @param {string} event
 */
export function ciJobName(event) {
  return event === "push" ? "ci (push)" : "ci";
}

/**
 * @param {string[]} reasons
 * @returns {{ verified: false, sourceRunId: null, reasons: string[] }}
 */
function notVerified(reasons) {
  return { verified: false, sourceRunId: null, reasons };
}

/** @param {string | undefined} value */
function optionalNumber(value) {
  return value ? Number(value) : null;
}

/**
 * Where this run can find a receipt for code that was already tested.
 * @param {RunContext} context
 * @returns {{ kind: "merged-pr" } | { kind: "development-push" } | null}
 */
export function receiptSource(context) {
  if (context.event === "push") return { kind: "merged-pr" };
  const pr = context.pr;
  if (
    context.event === "pull_request" &&
    pr !== null &&
    pr.baseRef === RELEASE_BASE &&
    pr.headRef === RELEASE_HEAD &&
    pr.headRepo === context.repo
  ) {
    return { kind: "development-push" };
  }
  return null;
}

/**
 * Every way a receipt differs from what this run expects; empty means it matches.
 * @param {unknown} value
 * @param {ExpectedReceipt} expected
 * @returns {string[]}
 */
export function checkReceipt(value, expected) {
  const run = `El recibo de la corrida ${expected.runId}`;
  if (value === null || value === undefined)
    return [`La corrida ${expected.runId} no tiene recibo.`];
  if (
    typeof value !== "object" ||
    /** @type {{ version?: unknown }} */ (value).version !== RECEIPT_VERSION ||
    !isScope(/** @type {{ scope?: unknown }} */ (value).scope)
  )
    return [`${run} tiene un formato desconocido.`];

  const receipt = /** @type {Receipt} */ (value);
  const errors = [];
  if (receipt.tree !== expected.tree)
    errors.push(`${run} es del tree ${receipt.tree}, pero se mergeó el tree ${expected.tree}.`);
  if (receipt.runId !== expected.runId)
    errors.push(`${run} dice ser de la corrida ${receipt.runId}.`);
  if (receipt.event !== expected.event)
    errors.push(`${run} es de un evento ${receipt.event}, se esperaba ${expected.event}.`);
  if (expected.scope !== undefined && receipt.scope !== expected.scope)
    errors.push(`${run} es de alcance ${receipt.scope}, se necesita ${expected.scope}.`);
  if (expected.pr !== undefined && receipt.pr !== expected.pr)
    errors.push(`${run} es del PR #${receipt.pr}, se esperaba #${expected.pr}.`);
  if (expected.headSha !== undefined && receipt.headSha !== expected.headSha)
    errors.push(`${run} es del head ${receipt.headSha}, se esperaba ${expected.headSha}.`);
  if (expected.commit !== undefined && receipt.commit !== expected.commit)
    errors.push(`${run} es del commit ${receipt.commit}, se esperaba ${expected.commit}.`);
  return errors;
}

/**
 * @param {{ context: RunContext, tree: string, api: ReceiptApi }} input
 * @returns {Promise<{ verified: boolean, sourceRunId: number | null, scope?: Scope, reasons: string[] }>}
 */
export async function findReceipt({ context, tree, api }) {
  const source = receiptSource(context);
  if (source === null) return notVerified(["Los PRs a development no usan recibos."]);

  try {
    /** @type {{ id: number }[]} */ let runs;
    /** @type {(runId: number) => ExpectedReceipt} */ let expectedFor;
    if (source.kind === "merged-pr") {
      const pr = await api.mergedPullRequest(context.sha);
      if (pr === null) return notVerified(["El commit no viene de un PR mergeado."]);
      runs = await api.successfulRuns({ event: "pull_request", headSha: pr.headSha });
      if (runs.length === 0)
        return notVerified(["No hay una corrida exitosa de CI para el head del PR."]);
      expectedFor = (runId) => ({
        tree,
        runId,
        event: "pull_request",
        scope: context.ref === DEVELOPMENT_REF ? undefined : "full",
        pr: pr.number,
        headSha: pr.headSha,
      });
    } else {
      const headSha = /** @type {PullRequestContext} */ (context.pr).headSha;
      runs = await api.successfulRuns({
        event: "push",
        headSha,
        branch: RELEASE_HEAD,
        waitForPending: true,
      });
      if (runs.length === 0)
        return notVerified([
          `No hay una corrida exitosa de CI en ${RELEASE_HEAD} para ${headSha}.`,
        ]);
      expectedFor = (runId) => ({ tree, runId, event: "push", scope: "full", commit: headSha });
    }

    const reasons = [];
    for (const run of runs.slice(0, MAX_RUNS)) {
      // Sequential on purpose: stop at the newest run whose receipt matches.
      // oxlint-disable-next-line no-await-in-loop
      const receipt = await api.readReceipt(run.id);
      const errors = checkReceipt(receipt, expectedFor(run.id));
      if (errors.length === 0) {
        const { scope } = /** @type {Receipt} */ (receipt);
        return { verified: true, sourceRunId: run.id, scope, reasons: [] };
      }
      reasons.push(...errors);
    }
    return notVerified(reasons);
  } catch (error) {
    return notVerified([
      `No se pudo buscar el recibo: ${error instanceof Error ? error.message : String(error)}`,
    ]);
  }
}

/**
 * Scope that the receipt records. ci.yml runs every step when it does not know
 * the scope, so that is `full`; a scope carried over is never guessed.
 * @param {string | undefined} scope
 * @param {number | null} sourceRunId
 * @returns {Scope}
 */
function recordedScope(scope, sourceRunId) {
  if (isScope(scope)) return scope;
  if (sourceRunId !== null) throw new Error(`SCOPE inválido: "${scope ?? ""}"`);
  return "full";
}

/**
 * The receipt this run uploads once CI passed.
 * @param {Record<string, string | undefined>} env
 * @returns {Receipt}
 */
export function buildReceipt(env) {
  const tree = env.TREE ?? "";
  if (!GIT_SHA.test(tree)) throw new Error(`TREE inválido: "${tree}"`);
  const sourceRunId = optionalNumber(env.SOURCE_RUN_ID);
  return {
    version: RECEIPT_VERSION,
    tree,
    scope: recordedScope(env.SCOPE, sourceRunId),
    commit: env.GITHUB_SHA ?? "",
    event: env.GITHUB_EVENT_NAME ?? "",
    pr: optionalNumber(env.PR_NUMBER),
    headSha: env.HEAD_SHA || null,
    runId: Number(env.GITHUB_RUN_ID),
    verifiedBy: sourceRunId === null ? "ci" : "receipt",
    sourceRunId,
  };
}

/**
 * @param {string[]} args
 * @returns {string}
 */
function gh(args) {
  return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/**
 * State of the `ci` job in the latest runs of ci.yml for one head.
 * @param {string} repo
 * @param {{ event: string, headSha: string, branch?: string }} query
 * @returns {{ passed: { id: number }[], pending: number, seen: number }}
 */
function ciJobStates(repo, { event, headSha, branch }) {
  const params = new URLSearchParams({ event, head_sha: headSha, per_page: "20" });
  if (branch) params.set("branch", branch);
  /** @type {{ workflow_runs: { id: number, event: string, head_sha: string }[] }} */
  const page = JSON.parse(
    gh(["api", `repos/${repo}/actions/workflows/${WORKFLOW_FILE}/runs?${params}`]),
  );
  const candidates = page.workflow_runs
    .filter((run) => run.event === event && run.head_sha === headSha)
    .slice(0, MAX_RUNS);
  const passed = [];
  let pending = 0;
  for (const run of candidates) {
    /** @type {{ jobs: { name: string, status: string, conclusion: string | null }[] }} */
    const { jobs } = JSON.parse(
      gh(["api", `repos/${repo}/actions/runs/${run.id}/jobs?filter=latest`]),
    );
    const jobName = ciJobName(event);
    const job = jobs.find((candidate) => candidate.name === jobName);
    if (job?.status === "completed" && job.conclusion === "success") passed.push({ id: run.id });
    else if (job === undefined || job.status !== "completed") pending += 1;
  }
  return { passed, pending, seen: candidates.length };
}

/**
 * @param {string} repo
 * @returns {ReceiptApi}
 */
function githubApi(repo) {
  return {
    async mergedPullRequest(sha) {
      /** @type {{ number: number, merged_at: string | null, merge_commit_sha: string, head: { sha: string } }[]} */
      const pulls = JSON.parse(gh(["api", `repos/${repo}/commits/${sha}/pulls`]));
      const pr = pulls.find((pull) => pull.merged_at !== null && pull.merge_commit_sha === sha);
      return pr ? { number: pr.number, headSha: pr.head.sha } : null;
    },
    // Runs whose gating job (ciJobName) passed. Not the run's own conclusion: the required
    // check `ci` can pass (and auto-merge fire) seconds before GitHub marks the
    // whole run completed, and the receipt is uploaded inside that job.
    // With waitForPending (release PRs), a push to development starts its own
    // run and the release PR's run at once: wait a bounded time for it.
    async successfulRuns({ event, headSha, branch, waitForPending = false }) {
      const started = Date.now();
      for (;;) {
        const { passed, pending, seen } = ciJobStates(repo, { event, headSha, branch });
        const waited = Date.now() - started;
        const keepWaiting =
          waitForPending &&
          passed.length === 0 &&
          ((pending > 0 && waited < WAIT_FOR_RUN_MS) || (seen === 0 && waited < WAIT_FOR_START_MS));
        if (!keepWaiting) return passed;
        console.log(`Esperando la corrida de ${branch ?? event} para ${headSha}...`);
        // oxlint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      }
    },
    async readReceipt(runId) {
      const dir = mkdtempSync(join(tmpdir(), "ci-receipt-"));
      try {
        gh([
          "run",
          "download",
          String(runId),
          "--repo",
          repo,
          "--name",
          ARTIFACT_NAME,
          "--dir",
          dir,
        ]);
        return JSON.parse(readFileSync(join(dir, RECEIPT_FILE), "utf8"));
      } catch {
        return null;
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}

/** @param {string} name */
function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable de entorno ${name}`);
  return value;
}

/** @param {Record<string, string>} outputs */
function writeOutputs(outputs) {
  const lines = Object.entries(outputs).map(([key, value]) => `${key}=${value}\n`);
  appendFileSync(requireEnv("GITHUB_OUTPUT"), lines.join(""));
}

async function verify() {
  const tree = execFileSync("git", ["rev-parse", "HEAD^{tree}"], { encoding: "utf8" }).trim();
  const repo = requireEnv("GITHUB_REPOSITORY");
  const event = requireEnv("GITHUB_EVENT_NAME");
  const context = {
    event,
    sha: requireEnv("GITHUB_SHA"),
    ref: requireEnv("GITHUB_REF"),
    repo,
    pr:
      event === "pull_request"
        ? {
            number: Number(requireEnv("PR_NUMBER")),
            baseRef: requireEnv("BASE_REF"),
            headRef: requireEnv("HEAD_REF"),
            headRepo: requireEnv("HEAD_REPO"),
            headSha: requireEnv("HEAD_SHA"),
          }
        : null,
  };

  const result = await findReceipt({ context, tree, api: githubApi(repo) });
  if (result.verified) {
    console.log(
      `Recibo verificado: la corrida ${result.sourceRunId} ya probó el tree ${tree} con alcance ${result.scope}.`,
    );
  } else {
    console.log(`Sin recibo válido para el tree ${tree}.`);
    for (const reason of result.reasons) console.log(`  - ${reason}`);
  }
  writeOutputs({
    verified: String(result.verified),
    tree,
    "source-run": result.sourceRunId === null ? "" : String(result.sourceRunId),
    scope: result.scope ?? "",
  });
}

/** @param {string | undefined} file */
function write(file) {
  if (!file) throw new Error("Uso: ci-receipt.mjs write <archivo>");
  const receipt = buildReceipt(process.env);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(receipt, null, 2)}\n`);
  console.log(JSON.stringify(receipt, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [command, file] = process.argv.slice(2);
  if (command === "verify") await verify();
  else if (command === "write") write(file);
  else throw new Error("Uso: ci-receipt.mjs verify | write <archivo>");
}
