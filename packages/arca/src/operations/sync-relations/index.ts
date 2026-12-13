import type { Page } from "playwright";
import { z } from "zod";

import { ArcaError } from "../../errors.ts";
import { defineOperation, type OperationContext } from "../../operation.ts";
import { pause, STEP_PAUSE_MS } from "../../pacing.ts";
import { openPortalService } from "../../session/portal.ts";

export const SYNC_RELATIONS_OPERATION = "sync-relations";

export interface RelationsRepresentee {
  /** 11 digits, no dashes. */
  cuit: string;
  name: string | null;
  /** Services delegated to the login CUIT, exactly as ARCA writes them. */
  services: string[];
}

export interface RelationsResult {
  loginCuit: string;
  representees: RelationsRepresentee[];
}

export interface ReadRelationsOptions {
  /** Pause between page transitions; defaults to a random 1.5-4 s. */
  pauseStep?: (signal: AbortSignal) => Promise<void>;
  timeoutMs?: number;
}

const unexpected = (message: string, diagnostic?: string) =>
  new ArcaError("UNEXPECTED_PAGE", message, diagnostic);

const digits = (text: string) => text.replace(/\D/g, "");

/** Turns a Playwright timeout into an UNEXPECTED_PAGE; never keeps its call log. */
async function expectPage<T>(what: string, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof ArcaError) throw error;
    if (error instanceof Error && error.name === "TimeoutError") {
      throw unexpected(`ARCA mostró una pantalla inesperada (${what})`, error.name);
    }
    throw error;
  }
}

async function goto(page: Page, url: string, timeoutMs: number): Promise<void> {
  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    if (response && response.status() >= 500) {
      throw new ArcaError("ARCA_UNAVAILABLE", "ARCA no está respondiendo, se va a reintentar");
    }
  } catch (error) {
    if (error instanceof ArcaError) throw error;
    throw new ArcaError(
      "ARCA_UNAVAILABLE",
      "ARCA no está respondiendo, se va a reintentar",
      error instanceof Error ? error.name : undefined,
    );
  }
}

/** Name part of an option text like "PEREZ JUAN[20-11111111-2]". */
function nameFromOption(text: string): string | null {
  const name = text.replace(/\[[^\]]*\]\s*$/, "").trim();
  return name === "" ? null : name;
}

async function readCells(page: Page): Promise<string[][]> {
  const rows = page.locator("tr");
  const count = await rows.count();
  const cells: string[][] = [];
  for (let i = 0; i < count; i++) {
    const texts = await rows.nth(i).locator(":scope > th, :scope > td").allTextContents();
    cells.push(texts.map((text) => text.replace(/\s+/g, " ").trim()));
  }
  return cells;
}

/** Services the login CUIT holds (accepted) on a relation detail page. */
export function parseDetailRows(cells: string[][], loginCuit: string): string[] {
  const norm = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const headerAt = cells.findIndex((row) => {
    const names = row.map(norm);
    return (
      names.includes("representante") && names.includes("servicio") && names.includes("aceptada")
    );
  });
  const header = cells[headerAt];
  if (!header) throw unexpected("ARCA mostró un detalle de relación desconocido");
  const names = header.map(norm);
  const at = {
    representative: names.indexOf("representante"),
    service: names.indexOf("servicio"),
    accepted: names.indexOf("aceptada"),
  };
  const services = new Set<string>();
  for (const row of cells.slice(headerAt + 1)) {
    if (row.length !== header.length) continue;
    const service = row[at.service]!;
    if (
      digits(row[at.representative]!) === loginCuit &&
      row[at.accepted]!.toUpperCase() === "SI" &&
      service !== ""
    ) {
      services.add(service);
    }
  }
  return [...services];
}

/**
 * Reads, read-only, the persons the login CUIT represents in the Administrador de
 * Relaciones and the services it holds on each. Never clicks "Adherir Servicio",
 * "Nueva Relación" or a "Revocar" link, and logs only counts and step names.
 */
export async function readRelations(
  context: OperationContext,
  options: ReadRelationsOptions = {},
): Promise<RelationsResult> {
  const { page, signal } = context;
  const loginCuit = context.client.loginCuit;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const pauseStep =
    options.pauseStep ?? ((s: AbortSignal) => pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, s));
  const step = async () => {
    signal.throwIfAborted();
    await pauseStep(signal);
  };

  context.log("step: open adminrel");
  const popup = await openPortalService(page, {
    serviceId: "adminrel",
    serviceLabel: "Administrador de Relaciones",
    timeoutMs,
    pauseStep,
    signal,
  });
  try {
    const names = new Map<string, string>();
    const select = popup.locator("#tblAutoridadAplicacion_cmbCont");
    if ((await select.count()) > 0) {
      const optionLocators = select.locator("option");
      const options: Array<{ value: string; text: string }> = [];
      for (let i = 0; i < (await optionLocators.count()); i++) {
        const option = optionLocators.nth(i);
        options.push({
          value: (await option.getAttribute("value")) ?? "",
          text: (await option.textContent()) ?? "",
        });
      }
      for (const option of options) {
        const cuit = digits(option.value);
        const name = nameFromOption(option.text);
        if (cuit.length === 11 && name) names.set(cuit, name);
      }
      if (!names.has(loginCuit) && !options.some((o) => digits(o.value) === loginCuit)) {
        throw unexpected("ARCA no ofrece al CUIT de ingreso en el Administrador de Relaciones");
      }
      context.log("step: select authority");
      await step();
      await expectPage("selección de contribuyente", async () => {
        await Promise.all([
          popup.waitForURL(/main\.aspx/i, { timeout: timeoutMs }),
          select.selectOption(loginCuit, { timeout: timeoutMs }),
        ]);
      });
    } else if (
      !/main\.aspx/i.test(popup.url()) &&
      (await popup.locator('a[href="tx.CLA.verDatosUsuario.aspx"]').count()) === 0
    ) {
      throw unexpected("ARCA mostró una pantalla inesperada del Administrador de Relaciones");
    }

    context.log("step: consult user");
    await step();
    await expectPage("consulta", async () => {
      await Promise.all([
        popup.waitForURL(/verDatosUsuario\.aspx/i, { timeout: timeoutMs }),
        popup.locator('a[href="tx.CLA.verDatosUsuario.aspx"]').click({ timeout: timeoutMs }),
      ]);
    });

    const header = await popup.locator("body").innerText({ timeout: timeoutMs });
    const own = /Usuario Representado:\s*(.+?)\s*\[\s*([\d-]+)\s*\]/.exec(header);
    if (own && digits(own[2]!) === loginCuit && own[1] && !names.has(loginCuit)) {
      names.set(loginCuit, own[1].trim());
    }

    context.log("step: expand representees");
    await step();
    const detailLinks = popup.locator('a[href*="tx.CLA.verDetalleRelacion.aspx"]');
    await expectPage("representados", async () => {
      await popup.locator("#cmbMostrarRepresentados").click({ timeout: timeoutMs });
      await detailLinks.first().waitFor({ state: "attached", timeout: timeoutMs });
    });
    const hrefs = await detailLinks.evaluateAll((links) =>
      links.map((l) => l.getAttribute("href") ?? ""),
    );
    const targets = new Map<string, string>();
    for (const href of hrefs) {
      const url = new URL(href, popup.url());
      const cuit = url.searchParams.get("r") ?? "";
      if (!/^\d{11}$/.test(cuit) || !/\/tx\.CLA\.verDetalleRelacion\.aspx$/i.test(url.pathname)) {
        throw unexpected("ARCA mostró un enlace de relación desconocido");
      }
      targets.set(cuit, url.href);
    }
    context.log(`step: read ${targets.size} relations`);

    const representees: RelationsRepresentee[] = [];
    for (const [cuit, url] of [...targets].sort(([a], [b]) => a.localeCompare(b))) {
      await step();
      await goto(popup, url, timeoutMs);
      const services = parseDetailRows(await readCells(popup), loginCuit);
      representees.push({ cuit, name: names.get(cuit) ?? null, services });
    }
    context.log(`relations read: ${representees.length}`);
    return { loginCuit, representees };
  } finally {
    await popup.close().catch(() => undefined);
  }
}

/**
 * Reads the persons a client's clave fiscal represents in ARCA's Administrador de
 * Relaciones and the services held on each. The worker stores the result in
 * ClientRepresentee. Launched from the client's page, never offered as a gestión.
 */
export const syncRelations = defineOperation({
  id: SYNC_RELATIONS_OPERATION,
  label: "Leer relaciones",
  description: "Lee en ARCA las personas que representa el cliente y los servicios de cada una.",
  internal: true,
  paramsSchema: z.object({}).strict(),
  retention: {},
  run: (context) => readRelations(context),
});
