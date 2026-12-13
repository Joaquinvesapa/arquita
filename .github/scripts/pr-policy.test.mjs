import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  evaluatePullRequest,
  findClosingIssueNumbers,
  findReferencedIssueNumbers,
  parseStack,
} from "./pr-policy.mjs";

const REPO = "Joaquinvesapa/gestion-arca";

const issues = {
  7: { state: "open", isPullRequest: false, labels: ["enhancement"] },
  8: { state: "closed", isPullRequest: false, labels: [] },
  9: { state: "open", isPullRequest: true, labels: [] },
  10: { state: "open", isPullRequest: false, labels: ["release"] },
};

/** @param {number} number */
async function getIssue(number) {
  return issues[number] ?? null;
}

/** @param {Partial<Parameters<typeof evaluatePullRequest>[0]>} overrides */
function pr(overrides = {}) {
  return evaluatePullRequest({
    body: "Closes #7",
    baseRef: "development",
    headRef: "feat/x",
    headRepo: REPO,
    repo: REPO,
    getIssue,
    stack: null,
    ...overrides,
  });
}

describe("findClosingIssueNumbers", () => {
  it("accepts every GitHub closing keyword, case-insensitive", () => {
    const body =
      "close #1, closes #2, closed #3\nfix #4 FIXES #5 fixed #6\nresolve #7 Resolves: #8 resolved #9";
    assert.deepEqual(findClosingIssueNumbers(body), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("ignores plain mentions and deduplicates", () => {
    assert.deepEqual(findClosingIssueNumbers("See #3. Related to #4. Closes #5, fixes #5"), [5]);
  });

  it("ignores references to other repositories and keywords inside words", () => {
    assert.deepEqual(findClosingIssueNumbers("Closes other/repo#5 and prefixes #6"), []);
  });

  it("ignores references GitHub does not link: code, comments and line breaks", () => {
    for (const body of [
      "`Closes #7`",
      "```\nCloses #7\n```",
      "~~~\nCloses #7\n~~~",
      "<!-- Closes #7 -->",
      "<!-- unterminated\nCloses #7",
      "Closes\n\n#7",
      "Closes#7",
    ]) {
      assert.deepEqual(findClosingIssueNumbers(body), [], body);
    }
  });

  it("keeps references next to code and after a comment", () => {
    assert.deepEqual(findClosingIssueNumbers("Closes #7 `x`\n<!-- c -->\nFixes #8"), [7, 8]);
  });

  it("handles an empty or missing body", () => {
    assert.deepEqual(findClosingIssueNumbers(""), []);
    assert.deepEqual(findClosingIssueNumbers(null), []);
  });
});

describe("evaluatePullRequest", () => {
  it("passes a PR into development that closes an open issue", async () => {
    assert.deepEqual(await pr(), { ok: true, errors: [] });
  });

  it("fails when the body references no issue", async () => {
    assert.deepEqual(await pr({ body: "Sin issue. Ver #7" }), {
      ok: false,
      errors: ["El PR tiene que cerrar un issue: agregá `Closes #<número>` en la descripción."],
    });
  });

  it("fails when the referenced issue does not exist, is closed, or is a PR", async () => {
    assert.deepEqual(await pr({ body: "Closes #404\nCloses #8\nCloses #9" }), {
      ok: false,
      errors: [
        "#404 no existe en este repositorio.",
        "#8 está cerrado: referenciá un issue abierto.",
        "#9 es un pull request, no un issue.",
      ],
    });
  });

  it("passes when at least one referenced issue is valid", async () => {
    assert.deepEqual(await pr({ body: "Closes #404\nCloses #7" }), { ok: true, errors: [] });
  });

  it("rejects cross-repo, URL and unfilled-template references", async () => {
    const bodies = [
      "Closes other/repo#7",
      "Closes https://github.com/x/y/issues/7",
      "Closes #\n\n## Qué cambia",
      "Closes#7",
    ];
    const results = await Promise.all(bodies.map((body) => pr({ body })));
    results.forEach((result, index) => assert.equal(result.ok, false, bodies[index]));
  });

  it("passes a release PR from development into main that closes a release issue", async () => {
    assert.deepEqual(await pr({ baseRef: "main", headRef: "development", body: "Closes #10" }), {
      ok: true,
      errors: [],
    });
  });

  it("fails a release PR whose issue is not labeled release", async () => {
    assert.deepEqual(await pr({ baseRef: "main", headRef: "development", body: "Closes #7" }), {
      ok: false,
      errors: [
        "#7 no es un issue de release: a main solo entra con un issue con el label `release`.",
      ],
    });
  });

  it("allows a fork's development branch into development", async () => {
    assert.deepEqual(await pr({ headRepo: "fork/x", headRef: "development" }), {
      ok: true,
      errors: [],
    });
  });

  it("fails a PR into main from any branch other than development", async () => {
    assert.deepEqual(await pr({ baseRef: "main", headRef: "feat/x", body: "Closes #10" }), {
      ok: false,
      errors: ["A main solo se mergea desde development (recibido: feat/x)."],
    });
  });

  it("fails a PR into main from a fork's development branch", async () => {
    assert.deepEqual(
      await pr({ baseRef: "main", headRef: "development", headRepo: "fork/x", body: "Closes #10" }),
      {
        ok: false,
        errors: ["A main solo se mergea desde development (recibido: fork/x:development)."],
      },
    );
  });

  it("reports both the branch and the issue errors together", async () => {
    const result = await pr({ baseRef: "main", headRef: "feat/x", body: "" });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 2);
  });
});

describe("findReferencedIssueNumbers", () => {
  it("accepts Refs and Ref, with optional colon, case-insensitive, deduplicated", () => {
    assert.deepEqual(findReferencedIssueNumbers("Refs #1, ref #2\nREFS: #3 Refs #3"), [1, 2, 3]);
  });

  it("ignores code, comments, line breaks, other repositories and keywords inside words", () => {
    for (const body of [
      "`Refs #7`",
      "```\nRefs #7\n```",
      "<!-- Refs #7 -->",
      "Refs\n\n#7",
      "Refs other/repo#7",
      "Prefs #7",
      "Closes #7",
    ]) {
      assert.deepEqual(findReferencedIssueNumbers(body), [], body);
    }
  });

  it("handles an empty or missing body", () => {
    assert.deepEqual(findReferencedIssueNumbers(null), []);
  });
});

describe("evaluatePullRequest in a stack", () => {
  const middle = { position: 1, size: 3 };
  const closingError =
    "Este PR es la capa 1 de 3 de un stack: no cierres el issue acá, se cerraría al mergear esta capa. Usá `Refs #<número>`; solo la capa de arriba lleva `Closes`.";
  const missingError =
    "Las capas intermedias de un stack referencian el issue de la feature con `Refs #<número>`.";

  it("passes a layer below the top that refs an open issue", async () => {
    assert.deepEqual(await pr({ stack: middle, body: "Refs #7" }), { ok: true, errors: [] });
  });

  it("fails a layer below the top that uses a closing keyword", async () => {
    assert.deepEqual(await pr({ stack: middle, body: "Closes #7" }), {
      ok: false,
      errors: [closingError],
    });
  });

  it("fails a layer below the top with a closing keyword even when it also refs", async () => {
    assert.deepEqual(await pr({ stack: middle, body: "Refs #7\nCloses #7" }), {
      ok: false,
      errors: [closingError],
    });
  });

  it("fails a layer below the top that closes by owner/repo or URL", async () => {
    for (const body of [
      `Refs #7\nCloses ${REPO}#7`,
      `Refs #7\nfixes other/repo#7`,
      `Refs #7\nCloses https://github.com/${REPO}/issues/7`,
    ]) {
      assert.deepEqual(
        await pr({ stack: middle, body }),
        { ok: false, errors: [closingError] },
        body,
      );
    }
  });

  it("fails a layer below the top that hides a closing keyword behind code or comment markup", async () => {
    for (const body of [
      "Refs #7\n```x```\nCloses #7",
      "Refs #7\ntexto <!-- sin cerrar\nCloses #7",
      "Refs #7 \\`Closes #7\\`",
      "Refs #7\nFixes GH-7",
      "Refs #7\n**Closes** #7",
      "Refs #7\nCloses **#7**",
      "Refs #7\nCloses:#7",
      `Refs #7\nCloses https://www.github.com/${REPO}/issues/7`,
      `Refs #7\nCloses [#7](https://github.com/${REPO}/issues/7)`,
    ]) {
      assert.deepEqual(
        await pr({ stack: middle, body }),
        { ok: false, errors: [closingError] },
        body,
      );
    }
  });

  it("keeps the pre-stack rule for the top layer and single-PR stacks", async () => {
    for (const stack of [null, { position: 3, size: 3 }, { position: 1, size: 1 }]) {
      assert.deepEqual(await pr({ stack, body: "Closes #7" }), { ok: true, errors: [] });
      assert.deepEqual(
        await pr({ stack, baseRef: "main", headRef: "development", body: "Closes #10" }),
        { ok: true, errors: [] },
      );
      assert.equal((await pr({ stack, body: "Refs #7" })).ok, false);
    }
  });

  it("fails a layer below the top without Refs", async () => {
    assert.deepEqual(await pr({ stack: middle, body: "Sin issue. Ver #7" }), {
      ok: false,
      errors: [missingError],
    });
  });

  it("fails a layer below the top whose referenced issue is closed or missing", async () => {
    assert.deepEqual(await pr({ stack: middle, body: "Refs #8\nRefs #404" }), {
      ok: false,
      errors: [
        "#8 está cerrado: referenciá un issue abierto.",
        "#404 no existe en este repositorio.",
      ],
    });
  });

  it("passes a layer below the top when at least one referenced issue is valid", async () => {
    assert.deepEqual(await pr({ stack: middle, body: "Refs #8\nRefs #7" }), {
      ok: true,
      errors: [],
    });
  });

  it("keeps the closing rule on the top layer", async () => {
    const stack = { position: 3, size: 3 };
    assert.deepEqual(await pr({ stack, body: "Closes #7" }), { ok: true, errors: [] });
    assert.deepEqual(await pr({ stack, body: "Refs #7" }), {
      ok: false,
      errors: ["El PR tiene que cerrar un issue: agregá `Closes #<número>` en la descripción."],
    });
  });
});

describe("parseStack", () => {
  it("reads position and size, and null when the PR is not in a stack", () => {
    assert.deepEqual(parseStack({ stack: { number: 91, position: 1, size: 3 } }), {
      position: 1,
      size: 3,
    });
    assert.equal(parseStack({ number: 86 }), null);
    assert.equal(parseStack({ stack: null }), null);
  });

  it("fails on a stack without a valid position and size", () => {
    for (const stack of [
      {},
      { position: "1", size: 3 },
      { position: 0, size: 3 },
      { position: 4, size: 3 },
    ]) {
      assert.throws(() => parseStack({ stack }), /stack inválido/, JSON.stringify(stack));
    }
  });
});
