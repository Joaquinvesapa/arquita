/// <reference lib="dom" />
/**
 * Read-only ARCA reconnaissance driver (template of the arca-new-service skill).
 *
 * Copy it to apps/worker/.recon/arca-recon.ts (git-ignored) and run it from the repo root:
 *
 *   node apps/worker/.recon/arca-recon.ts --list
 *   node apps/worker/.recon/arca-recon.ts --client <clientId> [--fresh] [--dir /tmp/arca-recon]
 *
 * It logs in once (or reuses the client's saved session), writes <dir>/status.json, then executes
 * one command at a time from <dir>/cmd.json and answers in <dir>/out-<n>.json (send them with
 * rc.sh). Every navigation waits the behavior profile's 1.5-4 s pause. Clicks on buttons that may
 * write something in ARCA are refused unless the command carries `"approved": true`, which the
 * agent only sets after the human approved that exact click. No tracing, no HAR, the clave fiscal
 * is never printed. Delete this copy and <dir> when done: <dir> holds real client data.
 */
/* oxlint-disable no-await-in-loop -- ARCA steps run one at a time, in order, by design */
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import { ArcaError, browserLaunchOptions, pause, STEP_PAUSE_MS } from "@gestion-arca/arca";
import { credentialsKeyFromEnv } from "@gestion-arca/crypto";
import { prisma } from "@gestion-arca/db";
import { chromium, type Page } from "playwright";

import { ensureArcaSession, newClientContext } from "../src/arca-session.ts";
import { loadEnv } from "../src/env.ts";

/** Labels of controls that may create, submit, change or delete something in ARCA. */
const WRITE_ACTION =
  /revocar|nueva relaci[oó]n|adherir|presentar|confirmar|aceptar|eliminar|borrar|\bbaja\b|enviar|generar|firmar|pagar|guardar|grabar|modificar|solicitar|habilitar|deshabilitar|alta\b/i;

/** Text that means ARCA is challenging or warning the session: stop and tell the human. */
const STOP_SIGNAL =
  /captcha|c[oó]digo de (verificaci[oó]n|seguridad)|token|blanqueo|bloquead|actividad an[oó]mala|clave (vencida|bloqueada)/i;

const { values } = parseArgs({
  options: {
    list: { type: "boolean", default: false },
    client: { type: "string" },
    fresh: { type: "boolean", default: false },
    dir: { type: "string", default: "/tmp/arca-recon" },
  },
});

loadEnv();

if (values.list) {
  const clients = await prisma.client.findMany({
    where: { active: true, credential: { isNot: null } },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      cuit: true,
      ivaCondition: true,
      hasRelations: true,
      user: { select: { username: true } },
      credential: { select: { lastLoginOk: true } },
    },
  });
  console.table(
    clients.map((c) => ({
      id: c.id,
      accountant: c.user.username,
      name: c.name,
      cuit: c.cuit,
      iva: c.ivaCondition ?? "No aplica",
      relations: c.hasRelations,
      lastLoginOk: c.credential?.lastLoginOk ?? null,
    })),
  );
  await prisma.$disconnect();
  process.exit(0);
}

if (!values.client) {
  console.error("Usage: arca-recon.ts --list | --client <clientId> [--fresh] [--dir <dir>]");
  process.exit(2);
}

const dir = values.dir;
await mkdir(join(dir, "downloads"), { recursive: true });
const status = (state: Record<string, unknown>) =>
  writeFile(join(dir, "status.json"), JSON.stringify(state));

const client = await prisma.client.findUnique({
  where: { id: values.client },
  include: { credential: true },
});
if (!client?.credential) {
  await status({ state: "failed", error: "client not found or without clave fiscal" });
  process.exit(2);
}
const credential = values.fresh
  ? { ...client.credential, sessionCiphertext: null, sessionSavedAt: null }
  : client.credential;
const key = credentialsKeyFromEnv();
const controller = new AbortController();
const { signal } = controller;

const browser = await chromium.launch(browserLaunchOptions({ headless: false }));
const { context, restored } = await newClientContext(browser, credential, client.id, key);
const pages: Page[] = [];
context.on("page", (page) => pages.push(page));
let active = await context.newPage();

const shutdown = async (code: number) => {
  controller.abort();
  await browser.close().catch(() => undefined);
  await prisma.$disconnect();
  process.exit(code);
};
process.on("SIGINT", () => void shutdown(130));
process.on("SIGTERM", () => void shutdown(143));

try {
  const session = await ensureArcaSession(active, credential, client.id, key, restored, {
    signal,
  });
  await status({ state: "ready", session });
} catch (error) {
  // One login attempt only: never retry here, a wrong clave can lock the client's account.
  const code = error instanceof ArcaError ? error.code : "UNEXPECTED";
  // Only the code and the error name: a Playwright message can include the typed clave.
  await status({ state: "failed", error: code, name: error instanceof Error ? error.name : "" });
  await shutdown(1);
}

const where = () => {
  const url = new URL(active.url());
  return { page: pages.indexOf(active), url: `${url.origin}${url.pathname}`, pages: pages.length };
};

/** Text of the first match plus its frames, to warn about challenges after each step. */
async function stopSignal(page: Page): Promise<string | null> {
  for (const frame of page.frames()) {
    const text = await frame.evaluate(() => document.body?.innerText ?? "").catch(() => "");
    const match = STOP_SIGNAL.exec(text);
    if (match) return match[0];
    if (frame.url().includes("recaptcha")) return "recaptcha";
  }
  return null;
}

async function controlLabel(page: Page, selector: string): Promise<string> {
  return page
    .locator(selector)
    .first()
    .evaluate((el) =>
      [
        el.textContent?.trim(),
        el.getAttribute("value"),
        el.getAttribute("title"),
        el.getAttribute("aria-label"),
      ]
        .filter(Boolean)
        .join(" "),
    );
}

type Command =
  | { cmd: "screenshot" }
  | { cmd: "text"; max?: number }
  | { cmd: "eval"; js: string }
  | { cmd: "goto"; url: string }
  | { cmd: "click"; selector: string; popup?: boolean; download?: boolean; approved?: boolean }
  | { cmd: "fill"; selector: string; value: string }
  | { cmd: "select"; selector: string; value: string }
  | { cmd: "page"; index: number }
  | { cmd: "quit" };

async function execute(command: Command, seq: number): Promise<Record<string, unknown>> {
  switch (command.cmd) {
    case "screenshot": {
      const path = join(dir, `shot-${seq}.png`);
      await active.screenshot({ path, fullPage: true });
      return { path };
    }
    case "text": {
      const text = await active.evaluate(() => document.body?.innerText ?? "");
      return { text: text.slice(0, command.max ?? 4000) };
    }
    case "eval":
      // Read-only by contract: the skill forbids submitting forms or clicking through eval.
      return { value: await active.evaluate(command.js) };
    case "goto":
      await pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, signal);
      await active.goto(command.url, { waitUntil: "domcontentloaded" });
      return {};
    case "click": {
      const label = await controlLabel(active, command.selector);
      if (WRITE_ACTION.test(label) && command.approved !== true) {
        return { blocked: true, label, reason: "may write in ARCA: ask the human first" };
      }
      await pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, signal);
      const click = active.locator(command.selector).first().click();
      if (command.popup) {
        const [popup] = await Promise.all([context.waitForEvent("page"), click]);
        await popup.waitForLoadState("domcontentloaded");
        active = popup;
        return { label };
      }
      if (command.download) {
        const [download] = await Promise.all([active.waitForEvent("download"), click]);
        const path = join(dir, "downloads", download.suggestedFilename());
        await download.saveAs(path);
        return { label, path };
      }
      await click;
      await active.waitForLoadState("domcontentloaded");
      return { label };
    }
    case "fill": {
      const type = await active.locator(command.selector).first().getAttribute("type");
      if (type === "password") return { blocked: true, reason: "never type into a password field" };
      await pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, signal);
      await active.locator(command.selector).first().fill(command.value);
      return {};
    }
    case "select":
      await pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, signal);
      await active.locator(command.selector).first().selectOption(command.value);
      return {};
    case "page": {
      const page = pages[command.index];
      if (!page) throw new Error(`no page ${command.index}`);
      active = page;
      return {};
    }
    case "quit":
      return {};
  }
  throw new Error("unknown command");
}

let seq = (await readdir(dir)).filter((name) => /^out-\d+\.json$/.test(name)).length;
for (;;) {
  const pending = join(dir, "cmd.json");
  const taken = join(dir, `cmd-${seq + 1}.json`);
  try {
    await rename(pending, taken);
  } catch {
    await sleep(300);
    continue;
  }
  seq += 1;
  let answer: Record<string, unknown>;
  let command: Command | undefined;
  try {
    const parsed: Command = JSON.parse(await readFile(taken, "utf8"));
    command = parsed;
    const result = await execute(parsed, seq);
    const signalText = parsed.cmd === "quit" ? null : await stopSignal(active);
    answer = { ok: true, ...result, ...where(), ...(signalText ? { stopSignal: signalText } : {}) };
  } catch (error) {
    const message = error instanceof Error ? (error.message.split("\n")[0] ?? "") : "";
    answer = {
      ok: false,
      error: error instanceof Error ? error.name : "Error",
      message,
      ...where(),
    };
  }
  await writeFile(join(dir, `out-${seq}.json`), JSON.stringify(answer, null, 2));
  if (command?.cmd === "quit") await shutdown(0);
}
