import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  changedFiles,
  decideScope,
  fileScope,
  isScope,
  parseStackBase,
  scopeOf,
} from "./ci-scope.mjs";

describe("fileScope", () => {
  for (const [scope, files] of Object.entries({
    docs: [
      "README.md",
      "docs/arca/mis-comprobantes.md",
      "packages/arca/README.md",
      ".agents/skills/release-deploy/SKILL.md",
      "docs/board.html",
      "odd/tasks/data.json",
      "design/landing/_src/style.css",
      "docs/con espacio y acentó.md",
      "design/con\nsalto.html",
    ],
    code: [
      "apps/app/src/app/page.tsx",
      "packages/ui/src/styles/globals.css",
      "apps/app/package.json",
      "pnpm-lock.yaml",
      ".dockerignore",
      "design/panel-inicio/_src/build.mjs",
      "docs/image.png",
      "docs.json",
      "apps/docs/page.html",
      "README.md/index.ts",
      "notes.md\n",
      "apps/app/.gitignore",
      "scripts/docker/x.sh",
      "dockerfile",
    ],
    full: [
      "docker/compose.prod.yml",
      "docker/scripts/deploy.sh",
      "docker/README.md",
      "docker/con\nsalto.md",
      ".github/workflows/ci.yml",
      ".github/pull_request_template.md",
      ".gitignore",
      ".nvmrc",
      "package.json",
    ],
  })) {
    for (const file of files)
      it(`${JSON.stringify(file)} is ${scope}`, () => assert.equal(fileScope(file), scope));
  }
});

describe("scopeOf", () => {
  it("takes the highest scope, in any order", () => {
    assert.equal(scopeOf(["a.md", "docs/b.html"]).scope, "docs");
    assert.equal(scopeOf(["a.md", "b.ts"]).scope, "code");
    assert.equal(scopeOf(["b.ts", "a.md"]).scope, "code");
    assert.equal(scopeOf(["a.md", "docker/x", "b.ts"]).scope, "full");
  });

  it("is full without files", () => {
    assert.equal(scopeOf([]).scope, "full");
  });

  it("names the file that decided, on one line", () => {
    assert.equal(
      scopeOf(["a.md", "x\n::error::y.ts"]).reason,
      String.raw`cambia "x\n::error::y.ts" (archivos: 2)`,
    );
  });
});

const unexpected = () => assert.fail("unexpected call");
const onlyDocs = () => ["a.md"];
const failing = () => {
  throw new Error("Command failed: git fetch\nfatal: boom\n");
};

/** Only the PR into development reads files; every other call has to be expected. */
function decide({ event = "pull_request", baseRef = "development", stackBase, files }) {
  return decideScope({
    event,
    baseRef,
    api: { stackBase: stackBase ?? unexpected, changedFiles: files ?? unexpected },
  });
}

describe("decideScope", () => {
  it("uses the files of a PR into development", () => {
    assert.equal(decide({ files: () => ["a.md"] }).scope, "docs");
    assert.equal(decide({ files: () => ["a.ts"] }).scope, "code");
    assert.equal(decide({ files: () => ["docker/a"] }).scope, "full");
  });

  it("is full for a push and for a PR into main, whatever changes", () => {
    assert.equal(decide({ event: "push" }).scope, "full");
    assert.equal(decide({ event: undefined }).scope, "full");
    assert.equal(decide({ baseRef: "main" }).scope, "full");
  });

  it("uses the files of an upper layer only when its stack lands in development", () => {
    const baseRef = "feat/x-01";
    assert.equal(
      decide({ baseRef, stackBase: () => "development", files: onlyDocs }).scope,
      "docs",
    );
    assert.equal(decide({ baseRef, stackBase: () => "main" }).scope, "full");
    assert.equal(decide({ baseRef, stackBase: () => null }).scope, "full");
    assert.equal(decide({ baseRef: undefined, stackBase: () => null }).scope, "full");
  });

  it("is full when something fails, with the reason on one line", () => {
    const failed = {
      scope: "full",
      reason: "no se pudo calcular: Command failed: git fetch fatal: boom",
    };
    assert.deepEqual(decide({ files: failing }), failed);
    assert.deepEqual(decide({ baseRef: "feat/x-01", stackBase: failing }), failed);
  });
});

describe("parseStackBase", () => {
  it("reads where the stack lands", () => {
    assert.equal(parseStackBase({ stack: { base: { ref: "development" } } }), "development");
  });

  it("is null outside a stack or with another shape", () => {
    for (const pull of [{}, { stack: null }, { stack: {} }, { stack: { base: { ref: 1 } } }])
      assert.equal(parseStackBase(pull), null, JSON.stringify(pull));
  });
});

describe("isScope", () => {
  it("accepts only the three scopes", () => {
    for (const scope of ["docs", "code", "full"]) assert.ok(isScope(scope));
    for (const value of ["", "Docs", "all", undefined, null, 1]) assert.ok(!isScope(value));
  });
});

// A real origin and the depth-1 checkout that Actions makes.
describe("with git", () => {
  const script = fileURLToPath(new URL("ci-scope.mjs", import.meta.url));
  /** @type {string} */ let root;
  /** @type {string} */ let origin;
  let checkouts = 0;

  // Without the variables of a git hook or of the person who runs the tests.
  const env = {
    PATH: process.env.PATH,
    HOME: "/nonexistent",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "test",
    GIT_AUTHOR_EMAIL: "test@example.invalid",
    GIT_COMMITTER_NAME: "test",
    GIT_COMMITTER_EMAIL: "test@example.invalid",
  };

  /** @param {string} cwd @param {string[]} args */
  function git(cwd, ...args) {
    return execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: "pipe" }).trim();
  }

  /** @param {Record<string, string>} files */
  function commit(files) {
    for (const [file, content] of Object.entries(files)) {
      mkdirSync(dirname(join(origin, file)), { recursive: true });
      writeFileSync(join(origin, file), content);
    }
    git(origin, "add", "--all");
    git(origin, "commit", "--quiet", "--message", "test");
  }

  /** Commits what is staged, with docker/sub at a commit. @param {string} sha */
  function commitSubmodule(sha) {
    git(origin, "update-index", "--add", "--cacheinfo", `160000,${sha},docker/sub`);
    git(origin, "commit", "--quiet", "--message", "test");
  }

  /** Depth-1 checkout of a branch, as actions/checkout leaves it. @param {string} branch */
  function checkout(branch) {
    const dir = join(root, `checkout-${++checkouts}`);
    git(root, "init", "--quiet", dir);
    git(dir, "remote", "add", "origin", `file://${origin}`);
    git(dir, "fetch", "--quiet", "--no-tags", "--depth=1", "origin", branch);
    git(dir, "checkout", "--quiet", "--detach", "FETCH_HEAD");
    return dir;
  }

  /** @param {string} cwd @param {Record<string, string>} extra */
  function run(cwd, extra = {}) {
    const output = join(root, `output-${checkouts}`);
    writeFileSync(output, "");
    const { status, stdout } = spawnSync(process.execPath, [script], {
      cwd,
      encoding: "utf8",
      env: {
        ...env,
        GITHUB_EVENT_NAME: "pull_request",
        BASE_REF: "development",
        GITHUB_OUTPUT: output,
        ...extra,
      },
    });
    return { status, stdout, output: readFileSync(output, "utf8") };
  }

  before(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "ci-scope-")));
    origin = join(root, "origin");
    git(root, "init", "--quiet", "--initial-branch=development", origin);
    commit({ "README.md": "a\n", "docker/tool.sh": "echo hola\n", "src/a.ts": "a\n" });
    git(origin, "checkout", "--quiet", "-b", "layer-1");
    commit({ "src/a.ts": "b\n" });
    git(origin, "checkout", "--quiet", "-b", "layer-2");
    commit({ "README.md": "b\n" });
    git(origin, "checkout", "--quiet", "-b", "docs", "development");
    commit({
      "docs/con espacio.md": "a\n",
      "docs/acentó.md": "b\n",
      "docs/con\nsalto.html": "c\n",
    });
    git(origin, "checkout", "--quiet", "-b", "moved", "development");
    renameSync(join(origin, "docker/tool.sh"), join(origin, "tool.sh"));
    commit({});
    // A submodule that asks git to ignore its changes, and the same one at another commit.
    git(origin, "checkout", "--quiet", "-b", "submodule", "development");
    const ignored = '[submodule "sub"]\n\tpath = docker/sub\n\turl = ./sub\n\tignore = all\n';
    writeFileSync(join(origin, ".gitmodules"), ignored);
    git(origin, "add", ".gitmodules");
    commitSubmodule("1".repeat(40));
    git(origin, "checkout", "--quiet", "-b", "submodule-moved");
    writeFileSync(join(origin, "README.md"), "c\n");
    git(origin, "add", "README.md");
    commitSubmodule("2".repeat(40));
  });

  after(() => rmSync(root, { recursive: true, force: true }));

  it("reads names with spaces, accents and line breaks", () => {
    assert.deepEqual(changedFiles("development", "docs", origin).toSorted(), [
      "docs/acentó.md",
      "docs/con\nsalto.html",
      "docs/con espacio.md",
    ]);
  });

  it("counts both places of a file that moves", () => {
    git(origin, "config", "diff.renames", "true");
    assert.deepEqual(changedFiles("development", "moved", origin), ["docker/tool.sh", "tool.sh"]);
  });

  it("counts a submodule that is added or moved, even if .gitmodules ignores it", () => {
    git(origin, "checkout", "--quiet", "submodule-moved");
    const added = changedFiles("development", "submodule", origin);
    const moved = changedFiles("submodule", "submodule-moved", origin);
    assert.deepEqual(
      [added, moved].map((files) => ({ files, scope: scopeOf(files).scope })),
      [
        { files: [".gitmodules", "docker/sub"], scope: "full" },
        { files: ["README.md", "docker/sub"], scope: "full" },
      ],
    );
  });

  it("decides from a depth-1 checkout, which does not have development", () => {
    assert.deepEqual(run(checkout("docs")), {
      status: 0,
      stdout: "Alcance docs: solo cambia documentación (archivos: 3).\n",
      output: "scope=docs\n",
    });
    assert.equal(run(checkout("moved")).output, "scope=full\n");
  });

  it("counts the layers below in a stack", () => {
    assert.deepEqual(run(checkout("layer-2")), {
      status: 0,
      stdout: 'Alcance code: cambia "src/a.ts" (archivos: 2).\n',
      output: "scope=code\n",
    });
  });

  it("is full, without failing, when nothing differs or development cannot be read", () => {
    assert.equal(run(checkout("development")).output, "scope=full\n");
    const dir = checkout("docs");
    git(dir, "remote", "set-url", "origin", `file://${root}/missing`);
    const result = run(dir);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^Alcance full: no se pudo calcular: .*\n$/);
    assert.equal(result.output, "scope=full\n");
  });

  it("is full on a push and on a PR into main, from the same checkout", () => {
    const dir = checkout("docs");
    assert.equal(run(dir, { GITHUB_EVENT_NAME: "push" }).output, "scope=full\n");
    assert.equal(run(dir, { BASE_REF: "main" }).output, "scope=full\n");
  });
});
