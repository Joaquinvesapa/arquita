import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildReceipt,
  checkReceipt,
  ciJobName,
  findReceipt,
  receiptSource,
} from "./ci-receipt.mjs";

const REPO = "Joaquinvesapa/arquita";
const TREE = "a".repeat(40);
const OTHER_TREE = "b".repeat(40);
const MERGE_SHA = "1".repeat(40);
const HEAD_SHA = "2".repeat(40);

/** Receipt as a pull_request run of PR #7 writes it. */
function prReceipt(overrides = {}) {
  return {
    version: 2,
    tree: TREE,
    scope: "full",
    commit: "3".repeat(40),
    event: "pull_request",
    pr: 7,
    headSha: HEAD_SHA,
    runId: 100,
    verifiedBy: "ci",
    sourceRunId: null,
    ...overrides,
  };
}

/** Fake GitHub: merged PR #7 (head HEAD_SHA, merge commit MERGE_SHA). */
function fakeApi({
  pr = { number: 7, headSha: HEAD_SHA },
  runs = [{ id: 100 }],
  receipts = {},
} = {}) {
  const calls = [];
  return {
    calls,
    async mergedPullRequest(sha) {
      calls.push(["mergedPullRequest", sha]);
      return sha === MERGE_SHA ? pr : null;
    },
    async successfulRuns(query) {
      calls.push(["successfulRuns", query]);
      return runs;
    },
    async readReceipt(runId) {
      calls.push(["readReceipt", runId]);
      return runId in receipts ? receipts[runId] : null;
    },
  };
}

const pushContext = { event: "push", sha: MERGE_SHA, repo: REPO, pr: null };
const releaseContext = {
  event: "pull_request",
  sha: "4".repeat(40),
  repo: REPO,
  pr: { number: 20, baseRef: "main", headRef: "development", headRepo: REPO, headSha: HEAD_SHA },
};

describe("receiptSource", () => {
  it("looks up the merged PR for a push", () => {
    assert.deepEqual(receiptSource(pushContext), { kind: "merged-pr" });
  });

  it("looks up development's push run for a release PR", () => {
    assert.deepEqual(receiptSource(releaseContext), { kind: "development-push" });
  });

  it("has no receipt source for a PR into development", () => {
    const pr = { ...releaseContext.pr, baseRef: "development", headRef: "feat/x" };
    assert.equal(receiptSource({ ...releaseContext, pr }), null);
  });

  it("has no receipt source for a PR into main from a fork's development", () => {
    const pr = { ...releaseContext.pr, headRepo: "fork/x" };
    assert.equal(receiptSource({ ...releaseContext, pr }), null);
  });
});

describe("checkReceipt", () => {
  const expected = { tree: TREE, runId: 100, event: "pull_request", pr: 7, headSha: HEAD_SHA };

  it("accepts a receipt that matches everything", () => {
    assert.deepEqual(checkReceipt(prReceipt(), expected), []);
  });

  it("rejects a receipt for a different tree than the one merged", () => {
    assert.deepEqual(checkReceipt(prReceipt({ tree: OTHER_TREE }), expected), [
      `El recibo de la corrida 100 es del tree ${OTHER_TREE}, pero se mergeó el tree ${TREE}.`,
    ]);
  });

  it("rejects a receipt written by another run, event, PR or head", () => {
    const receipt = prReceipt({ runId: 99, event: "push", pr: 8, headSha: "5".repeat(40) });
    assert.deepEqual(checkReceipt(receipt, expected), [
      "El recibo de la corrida 100 dice ser de la corrida 99.",
      "El recibo de la corrida 100 es de un evento push, se esperaba pull_request.",
      "El recibo de la corrida 100 es del PR #8, se esperaba #7.",
      `El recibo de la corrida 100 es del head ${"5".repeat(40)}, se esperaba ${HEAD_SHA}.`,
    ]);
  });

  it("checks the commit for a development push receipt", () => {
    const receipt = prReceipt({ event: "push", pr: null, headSha: null, commit: OTHER_TREE });
    assert.deepEqual(
      checkReceipt(receipt, { tree: TREE, runId: 100, event: "push", commit: HEAD_SHA }),
      [`El recibo de la corrida 100 es del commit ${OTHER_TREE}, se esperaba ${HEAD_SHA}.`],
    );
  });

  it("rejects a missing or unknown receipt", () => {
    assert.deepEqual(checkReceipt(null, expected), ["La corrida 100 no tiene recibo."]);
    assert.deepEqual(checkReceipt({ version: 2 }, expected), [
      "El recibo de la corrida 100 tiene un formato desconocido.",
    ]);
  });
});

describe("findReceipt", () => {
  it("verifies a push when the merged PR's run has a matching receipt", async () => {
    const api = fakeApi({ receipts: { 100: prReceipt() } });
    assert.deepEqual(await findReceipt({ context: pushContext, tree: TREE, api }), {
      verified: true,
      sourceRunId: 100,
      scope: "full",
      reasons: [],
    });
    assert.deepEqual(api.calls.slice(0, 2), [
      ["mergedPullRequest", MERGE_SHA],
      ["successfulRuns", { event: "pull_request", headSha: HEAD_SHA }],
    ]);
  });

  it("does not verify when the receipt exists but its tree differs from the merge", async () => {
    const api = fakeApi({ receipts: { 100: prReceipt({ tree: OTHER_TREE }) } });
    assert.deepEqual(await findReceipt({ context: pushContext, tree: TREE, api }), {
      verified: false,
      sourceRunId: null,
      reasons: [
        `El recibo de la corrida 100 es del tree ${OTHER_TREE}, pero se mergeó el tree ${TREE}.`,
      ],
    });
  });

  it("takes the first run with a matching receipt, newest first", async () => {
    const api = fakeApi({
      runs: [{ id: 101 }, { id: 100 }],
      receipts: { 101: prReceipt({ runId: 101, tree: OTHER_TREE }), 100: prReceipt() },
    });
    const result = await findReceipt({ context: pushContext, tree: TREE, api });
    assert.equal(result.verified, true);
    assert.equal(result.sourceRunId, 100);
  });

  it("does not verify a push that did not come from a merged PR", async () => {
    const api = fakeApi();
    const context = { ...pushContext, sha: "9".repeat(40) };
    assert.deepEqual(await findReceipt({ context, tree: TREE, api }), {
      verified: false,
      sourceRunId: null,
      reasons: ["El commit no viene de un PR mergeado."],
    });
  });

  it("does not verify when there is no successful run", async () => {
    const api = fakeApi({ runs: [] });
    assert.deepEqual(await findReceipt({ context: pushContext, tree: TREE, api }), {
      verified: false,
      sourceRunId: null,
      reasons: ["No hay una corrida exitosa de CI para el head del PR."],
    });
  });

  it("verifies a release PR against development's push run for its head", async () => {
    const receipt = prReceipt({ event: "push", pr: null, headSha: null, commit: HEAD_SHA });
    const api = fakeApi({ receipts: { 100: receipt } });
    assert.deepEqual(await findReceipt({ context: releaseContext, tree: TREE, api }), {
      verified: true,
      sourceRunId: 100,
      scope: "full",
      reasons: [],
    });
    assert.deepEqual(api.calls[0], [
      "successfulRuns",
      { event: "push", headSha: HEAD_SHA, branch: "development", waitForPending: true },
    ]);
  });

  it("does not look anything up for a PR into development", async () => {
    const api = fakeApi();
    const pr = { ...releaseContext.pr, baseRef: "development", headRef: "feat/x" };
    assert.deepEqual(await findReceipt({ context: { ...releaseContext, pr }, tree: TREE, api }), {
      verified: false,
      sourceRunId: null,
      reasons: ["Los PRs a development no usan recibos."],
    });
    assert.deepEqual(api.calls, []);
  });

  it("does not verify when the lookup fails", async () => {
    const api = fakeApi();
    api.mergedPullRequest = async () => {
      throw new Error("GitHub API 502");
    };
    assert.deepEqual(await findReceipt({ context: pushContext, tree: TREE, api }), {
      verified: false,
      sourceRunId: null,
      reasons: ["No se pudo buscar el recibo: GitHub API 502"],
    });
  });
});

describe("buildReceipt", () => {
  it("records a PR run that ran the full CI", () => {
    assert.deepEqual(
      buildReceipt({
        GITHUB_EVENT_NAME: "pull_request",
        GITHUB_SHA: "3".repeat(40),
        GITHUB_RUN_ID: "100",
        TREE,
        PR_NUMBER: "7",
        HEAD_SHA,
        SOURCE_RUN_ID: "",
      }),
      prReceipt(),
    );
  });

  it("records a push run that carried a receipt over", () => {
    assert.deepEqual(
      buildReceipt({
        GITHUB_EVENT_NAME: "push",
        GITHUB_SHA: MERGE_SHA,
        GITHUB_RUN_ID: "200",
        TREE,
        PR_NUMBER: "",
        HEAD_SHA: "",
        SOURCE_RUN_ID: "100",
        SCOPE: "full",
      }),
      {
        version: 2,
        tree: TREE,
        scope: "full",
        commit: MERGE_SHA,
        event: "push",
        pr: null,
        headSha: null,
        runId: 200,
        verifiedBy: "receipt",
        sourceRunId: 100,
      },
    );
  });

  it("refuses to build a receipt without a valid tree", () => {
    assert.throws(
      () =>
        buildReceipt({
          GITHUB_EVENT_NAME: "push",
          GITHUB_SHA: MERGE_SHA,
          GITHUB_RUN_ID: "1",
          TREE: "",
        }),
      /TREE/,
    );
  });
});

describe("regressions from the independent verification", () => {
  const pushExpected = { context: pushContext, tree: TREE };

  /** @param {unknown} receipt */
  async function verifyPush(receipt) {
    return findReceipt({ ...pushExpected, api: fakeApi({ receipts: { 100: receipt } }) });
  }

  it("rejects a receipt from another PR with the same tree", async () => {
    assert.equal((await verifyPush(prReceipt({ pr: 8 }))).verified, false);
  });

  it("rejects a push receipt on the push path", async () => {
    assert.equal((await verifyPush(prReceipt({ event: "push" }))).verified, false);
  });

  it("rejects a receipt whose run id is not the run it came from", async () => {
    assert.equal((await verifyPush(prReceipt({ runId: 101 }))).verified, false);
  });

  it("rejects receipts with an unknown format", async () => {
    for (const receipt of [prReceipt({ version: "2" }), [prReceipt()], "receipt", 1]) {
      // oxlint-disable-next-line no-await-in-loop
      assert.equal((await verifyPush(receipt)).verified, false, JSON.stringify(receipt));
    }
  });

  it("reports every stale receipt when none matches", async () => {
    const api = fakeApi({
      runs: [{ id: 101 }, { id: 100 }],
      receipts: {
        101: prReceipt({ runId: 101, tree: OTHER_TREE }),
        100: prReceipt({ tree: OTHER_TREE }),
      },
    });
    const result = await findReceipt({ ...pushExpected, api });
    assert.equal(result.verified, false);
    assert.equal(result.reasons.length, 2);
  });

  it("reads at most five runs", async () => {
    const runs = [1, 2, 3, 4, 5, 6].map((id) => ({ id }));
    const api = fakeApi({ runs, receipts: { 6: prReceipt({ runId: 6 }) } });
    const result = await findReceipt({ ...pushExpected, api });
    assert.equal(result.verified, false);
    assert.equal(api.calls.filter(([name]) => name === "readReceipt").length, 5);
  });

  it("falls back to the full CI when any lookup throws", async () => {
    for (const method of ["mergedPullRequest", "successfulRuns", "readReceipt"]) {
      const api = fakeApi({ receipts: { 100: prReceipt() } });
      api[method] = async () => {
        throw new Error("boom");
      };
      // oxlint-disable-next-line no-await-in-loop
      const result = await findReceipt({ ...pushExpected, api });
      assert.deepEqual(result, notVerifiedResult(["No se pudo buscar el recibo: boom"]), method);
    }
  });

  it("accepts a development receipt that was itself carried over", async () => {
    const receipt = developmentReceipt({ verifiedBy: "receipt", sourceRunId: 50 });
    const api = fakeApi({ receipts: { 100: receipt } });
    assert.equal((await findReceipt({ context: releaseContext, tree: TREE, api })).verified, true);
  });

  it("rejects a release when main diverged (different tree)", async () => {
    const api = fakeApi({ receipts: { 100: developmentReceipt({ tree: OTHER_TREE }) } });
    assert.equal((await findReceipt({ context: releaseContext, tree: TREE, api })).verified, false);
  });

  it("rejects a pull_request receipt or another commit on the release path", async () => {
    for (const receipt of [prReceipt(), developmentReceipt({ commit: OTHER_TREE })]) {
      const api = fakeApi({ receipts: { 100: receipt } });
      // oxlint-disable-next-line no-await-in-loop
      const result = await findReceipt({ context: releaseContext, tree: TREE, api });
      assert.equal(result.verified, false, JSON.stringify(receipt));
    }
  });

  it("has no receipt source for other branches, forks, other events or missing PR data", () => {
    const pr = releaseContext.pr;
    for (const context of [
      { ...releaseContext, pr: { ...pr, headRef: "feat/x" } },
      { ...releaseContext, pr: { ...pr, headRepo: "fork/arquita" } },
      { ...releaseContext, event: "workflow_dispatch" },
      { ...releaseContext, pr: null },
    ]) {
      assert.equal(receiptSource(context), null, JSON.stringify(context));
    }
  });

  it("refuses uppercase, short or padded trees", () => {
    const env = { GITHUB_EVENT_NAME: "push", GITHUB_SHA: MERGE_SHA, GITHUB_RUN_ID: "1" };
    for (const tree of [TREE.toUpperCase(), TREE.slice(0, 39), ` ${TREE}`]) {
      assert.throws(() => buildReceipt({ ...env, TREE: tree }), /TREE/, tree);
    }
  });
});

/** Receipt as development's push run for HEAD_SHA writes it. */
function developmentReceipt(overrides = {}) {
  return prReceipt({ event: "push", pr: null, headSha: null, commit: HEAD_SHA, ...overrides });
}

/** @param {string[]} reasons */
function notVerifiedResult(reasons) {
  return { verified: false, sourceRunId: null, reasons };
}

describe("ciJobName", () => {
  it("names the job `ci` only on pull requests, the run that the required check must come from", () => {
    assert.equal(ciJobName("pull_request"), "ci");
  });

  it("names it `ci (push)` on pushes, so a push run never satisfies a PR's required check", () => {
    assert.equal(ciJobName("push"), "ci (push)");
  });
});

describe("scope of a receipt", () => {
  const developmentPush = { ...pushContext, ref: "refs/heads/development" };
  const mainPush = { ...pushContext, ref: "refs/heads/main" };

  /** @param {object} context @param {unknown} receipt */
  async function find(context, receipt) {
    return findReceipt({ context, tree: TREE, api: fakeApi({ receipts: { 100: receipt } }) });
  }

  it("lets a push to development carry over any scope, unchanged", async () => {
    for (const scope of ["docs", "code", "full"]) {
      // oxlint-disable-next-line no-await-in-loop
      assert.deepEqual(await find(developmentPush, prReceipt({ scope })), {
        verified: true,
        sourceRunId: 100,
        scope,
        reasons: [],
      });
    }
  });

  it("needs `full` for a push to main or to an unknown branch", async () => {
    assert.equal((await find(mainPush, prReceipt())).verified, true);
    for (const context of [mainPush, pushContext]) {
      for (const scope of ["docs", "code"]) {
        // oxlint-disable-next-line no-await-in-loop
        assert.deepEqual(await find(context, prReceipt({ scope })), {
          verified: false,
          sourceRunId: null,
          reasons: [`El recibo de la corrida 100 es de alcance ${scope}, se necesita full.`],
        });
      }
    }
  });

  it("needs `full` for a release PR", async () => {
    for (const scope of ["docs", "code"]) {
      // oxlint-disable-next-line no-await-in-loop
      assert.deepEqual(await find(releaseContext, developmentReceipt({ scope })), {
        verified: false,
        sourceRunId: null,
        reasons: [`El recibo de la corrida 100 es de alcance ${scope}, se necesita full.`],
      });
    }
  });

  it("rejects a receipt of the old format or with an unknown scope", async () => {
    const { scope: _, ...withoutScope } = prReceipt();
    for (const receipt of [
      { ...withoutScope, version: 1 },
      prReceipt({ version: 1 }),
      withoutScope,
      prReceipt({ scope: "" }),
      prReceipt({ scope: "all" }),
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      assert.deepEqual(await find(developmentPush, receipt), {
        verified: false,
        sourceRunId: null,
        reasons: ["El recibo de la corrida 100 tiene un formato desconocido."],
      });
    }
  });

  const env = { GITHUB_EVENT_NAME: "push", GITHUB_SHA: MERGE_SHA, GITHUB_RUN_ID: "1", TREE };

  it("records the scope that ran, or `full` when it is not known", () => {
    for (const scope of ["docs", "code", "full"])
      assert.equal(buildReceipt({ ...env, SCOPE: scope }).scope, scope);
    for (const scope of [undefined, "", "all"])
      assert.equal(buildReceipt({ ...env, SCOPE: scope }).scope, "full");
  });

  it("carries the scope of the source over, and never guesses it", () => {
    assert.equal(buildReceipt({ ...env, SOURCE_RUN_ID: "100", SCOPE: "docs" }).scope, "docs");
    for (const scope of [undefined, "", "all"])
      assert.throws(() => buildReceipt({ ...env, SOURCE_RUN_ID: "100", SCOPE: scope }), /SCOPE/);
  });
});
