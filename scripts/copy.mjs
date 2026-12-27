/**
 * Gives a copy of the repository (a git worktree) its own environment, so that several can run
 * at once. README, «Several copies at the same time».
 *
 *   pnpm copy:up          leave this copy ready to run and to test; safe to repeat
 *   pnpm copy:down [n]    remove the data of this copy, or of copy n when its folder is gone
 *   pnpm copy:list        the copies there are
 *   pnpm test:db          the database tests, in the test database of this copy
 *
 * The main checkout is never touched: neither its .env, nor its ports, nor its Postgres
 * (docker/compose.dev.yml). Plain Node: it runs before `pnpm install`.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { join } from "node:path";
import { argv, env, exit, pid } from "node:process";
import { setTimeout as sleep } from "node:timers/promises";

import { copiesFrom, copyEnv, copyPlan, firstFree } from "./copy-plan.mjs";

const ROOT = realpathSync(join(import.meta.dirname, ".."));
const ENV_FILE = join(ROOT, ".env");
/** What this copy is: its number, the port of the Postgres, and its account. Ignored by git. */
const STATE_FILE = join(ROOT, ".copy.json");
const COMPOSE = ["compose", "-f", join(ROOT, "docker/compose.copies.yml")];
const ACCOUNT = "demo";

function fail(message) {
  console.error(`\n${message}`);
  exit(1);
}

/** Runs a command and returns its output; with `show`, prints it as it comes. */
function run(command, args, { show = false, input, extraEnv = {}, allowFailure = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: "utf8",
    input,
    env: { ...env, ...extraEnv },
    stdio: show ? "inherit" : [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
  });
  if (result.error) fail(`Could not run ${command}: ${result.error.message}`);
  if (result.status !== 0 && !allowFailure) {
    if (!show) console.error(`${result.stdout}${result.stderr}`);
    fail(`This failed: ${command} ${args.join(" ")}`);
  }
  return { ok: result.status === 0, out: (result.stdout ?? "").trim(), err: result.stderr ?? "" };
}

const git = (...args) => run("git", args).out;
const readState = () =>
  existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : null;
const writeState = (state) =>
  writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });

function assertCopy() {
  const [own, common] = git(
    "rev-parse",
    "--path-format=absolute",
    "--git-dir",
    "--git-common-dir",
  ).split("\n");
  if (own === common) {
    fail("This is the main checkout: it keeps its own .env, ports and database. Use a worktree.");
  }
}

// ---- The Postgres of the copies

const postgresRunning = () =>
  run("docker", [...COMPOSE, "ps", "--status", "running", "-q", "postgres"]).out !== "";

function startPostgres() {
  // Only when it is down: another copy may be using it.
  if (!postgresRunning()) run("docker", [...COMPOSE, "up", "-d", "--wait"], { show: true });
  return Number(
    run("docker", [...COMPOSE, "port", "postgres", "5432"])
      .out.split(":")
      .at(-1),
  );
}

const PSQL = ["exec", "-T", "postgres", "psql", "-U", "arquita", "-d", "postgres"];

function sql(statement) {
  const flags = ["-v", "ON_ERROR_STOP=1", "-AtF", "\t"];
  return run("docker", [...COMPOSE, ...PSQL, ...flags], { input: `${statement};\n` });
}

function listCopies() {
  const { out } = sql(
    "select datname, coalesce(shobj_description(oid, 'pg_database'), '') from pg_database",
  );
  return copiesFrom(out.split("\n").map((line) => line.split("\t")));
}

function createDatabase(name) {
  if (sql(`select 1 from pg_database where datname = '${name}'`).out === "1") return;
  sql(`create database ${name}`);
}

/** One `copy:up` or `copy:down` at a time: they share the Postgres and the numbers. */
async function locked(work) {
  const lock = join(git("rev-parse", "--path-format=absolute", "--git-common-dir"), "copies.lock");
  const alive = (owner) => {
    try {
      process.kill(owner, 0);
      return true;
    } catch {
      return false;
    }
  };
  for (let tries = 0; ; tries += 1) {
    try {
      writeFileSync(lock, String(pid), { flag: "wx" });
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const owner = Number(existsSync(lock) ? readFileSync(lock, "utf8") : 0);
      if (owner > 0 && !alive(owner)) rmSync(lock, { force: true });
      else if (tries === 0) console.log("Waiting for another copy to finish…");
      if (tries > 240) fail(`Another copy:up or copy:down did not finish. Lock: ${lock}`);
      await sleep(500);
    }
  }
  const release = () => rmSync(lock, { force: true });
  process.once("exit", release);
  try {
    return await work();
  } finally {
    release();
  }
}

const portInUse = (port) =>
  new Promise((resolve) => {
    const socket = createConnection({ port, host: "localhost" });
    socket.once("connect", () => resolve(true)).once("error", () => resolve(false));
    socket.once("connect", () => socket.destroy());
  });

// ---- Commands

/** The number of this copy: the one it had, or the lowest free one, reserved with its database. */
function takeNumber() {
  const copies = listCopies();
  const had =
    readState()?.number ?? copies.find((copy) => copy.folder === ROOT)?.number ?? undefined;
  const owner = copies.find((copy) => copy.number === had)?.folder;
  // A copied folder brings the .copy.json of another copy: it needs its own number.
  const mine = had !== undefined && (owner === undefined || owner === ROOT || !existsSync(owner));
  const number = mine ? had : firstFree(copies.map((copy) => copy.number));
  createDatabase(`copy_${number}`);
  createDatabase(`copy_${number}_test`);
  sql(`comment on database copy_${number} is '${ROOT.replaceAll("'", "''")}'`);
  return number;
}

function migrate(databaseUrl) {
  run("pnpm", ["--filter", "@arquita/db", "migrate:deploy"], {
    extraEnv: { DATABASE_URL: databaseUrl },
  });
}

async function up() {
  assertCopy();
  if (
    existsSync(ENV_FILE) &&
    copyEnv(readFileSync(ENV_FILE, "utf8"), copyPlan(1, 0), () => "") === null
  ) {
    fail("This copy has a .env that copy:up did not write. Move it away and run it again.");
  }
  const { plan, password } = await locked(() => {
    const databasePort = startPostgres();
    const state = readState();
    const number = takeNumber();
    const account = state?.password ?? randomBytes(9).toString("base64url");
    writeState({ number, databasePort, account: ACCOUNT, password: account });
    return { plan: copyPlan(number, databasePort), password: account };
  });
  const current = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : null;
  const secret = () => randomBytes(32).toString("base64");
  writeFileSync(ENV_FILE, copyEnv(current, plan, secret), { mode: 0o600 });

  run("pnpm", ["install", "--frozen-lockfile"], { show: true });
  run("pnpm", ["--filter", "@arquita/db", "db:generate"]);
  migrate(plan.databaseUrl);
  migrate(plan.testDatabaseUrl);
  const created = run(
    "pnpm",
    ["--filter", "@arquita/app", "user:create", "--username", ACCOUNT, "--name", "Demo"],
    {
      input: `${password}\n${password}\n`,
      extraEnv: { DATABASE_URL: plan.databaseUrl },
      allowFailure: true,
    },
  );
  if (!created.ok && !/ya existe/.test(created.err)) {
    console.error(created.err);
    fail("Could not create the account of the copy.");
  }

  console.log(`
Copy ${plan.number} is ready: ${ROOT}

  App       ${plan.appUrl}   (user ${ACCOUNT}, password ${password})
  Landing   ${plan.landingUrl}
  Database  ${plan.database} and ${plan.testDatabase} in localhost:${readState().databasePort}

  pnpm dev         run it
  pnpm test:db     its database tests
  pnpm copy:down   remove it with its data

Its keys are generated: claves saved in another copy cannot be read here.
Its worker is off: what you launch waits in the queue, and nothing opens the real ARCA. Only one
session at a time: to use it from here, ARCA_WORKER=on in .env, and pnpm dev again.`);
  for (const copy of listCopies()) {
    if (!existsSync(copy.folder)) {
      console.log(`\nThe folder of copy ${copy.number} is gone: pnpm copy:down ${copy.number}`);
    }
  }
}

async function down(argument) {
  assertCopy();
  await locked(async () => {
    const state = readState();
    const number = argument === undefined ? state?.number : Number(argument);
    if (number === undefined) fail("This copy has no environment: nothing to remove.");
    if (!Number.isInteger(number) || number < 1) fail(`Not a copy: ${argument}`);
    if (!postgresRunning()) startPostgres();
    const folder = listCopies().find((copy) => copy.number === number)?.folder;
    const own = number === state?.number && (folder === undefined || folder === ROOT);
    if (!own) {
      if (folder === undefined) fail(`There is no copy ${number}.`);
      if (existsSync(folder)) fail(`Copy ${number} is ${folder}: run copy:down there.`);
    }
    const { ports } = copyPlan(number, 0);
    for (const port of Object.values(ports)) {
      if (await portInUse(port)) fail(`Port ${port} is in use: stop the pnpm dev of this copy.`);
    }
    sql(`drop database if exists copy_${number}_test with (force)`);
    sql(`drop database if exists copy_${number} with (force)`);
    if (own) {
      const env = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "";
      if (copyEnv(env, copyPlan(1, 0), () => "") !== null) rmSync(ENV_FILE);
      rmSync(join(ROOT, "apps/worker/storage"), { recursive: true, force: true });
      rmSync(STATE_FILE);
    }
    console.log(`Copy ${number} removed: its databases${own ? ", its .env and its files" : ""}.`);
    if (listCopies().length === 0) {
      run("docker", [...COMPOSE, "down", "-v"], { show: true });
      console.log("It was the last one: their Postgres is gone too.");
    }
    if (own) console.log(`The folder stays. To remove it: git worktree remove ${ROOT}`);
  });
}

function list() {
  if (!postgresRunning()) return console.log("No copies running.");
  for (const { number, folder } of listCopies()) {
    const { appUrl } = copyPlan(number, 0);
    console.log(`${number}  ${appUrl}  ${folder}${existsSync(folder) ? "" : "  (folder gone)"}`);
  }
}

/** The database tests are skipped without these variables. They clean whole tables: test database. */
function testDatabase() {
  const state = readState();
  if (!state) fail("Run pnpm copy:up first: the database tests never use the development one.");
  if (!postgresRunning()) startPostgres();
  const { testDatabaseUrl } = copyPlan(state.number, state.databasePort);
  migrate(testDatabaseUrl);
  const extraEnv = { DATABASE_URL: testDatabaseUrl, CLIENTS_DB_TEST: "1", WORKER_DB_TEST: "1" };
  for (const name of ["@arquita/app", "@arquita/worker"]) {
    run("pnpm", ["--filter", name, "test"], { show: true, extraEnv });
  }
}

/** Used by the package scripts. Outside a copy they answer what the main checkout always had. */
const helpers = {
  port(name) {
    const state = readState();
    const main = { landing: 3000, app: 3001 };
    console.log(state ? copyPlan(state.number, 0).ports[name] : main[name]);
  },
  url() {
    const state = readState();
    const main = `postgresql://arquita:arquita@localhost:${env.DB_PORT ?? 5433}/arquita`;
    console.log(state ? copyPlan(state.number, state.databasePort).databaseUrl : main);
  },
  /** Stops the scripts that act on the Postgres of the main checkout. */
  "not-here"() {
    if (readState()) fail("That is the Postgres of the main checkout. Here: pnpm copy:up.");
  },
};

const [command, argument] = argv.slice(2);
const commands = { up, down, list, "test-db": testDatabase, ...helpers };
if (!Object.hasOwn(commands, command)) fail(`Commands: ${Object.keys(commands).join(", ")}`);
await commands[command](argument);
