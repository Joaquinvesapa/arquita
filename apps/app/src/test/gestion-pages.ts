import { randomUUID } from "node:crypto";

import type { Prisma } from "@arquita/db";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, vi } from "vitest";

import { outline } from "./outline.ts";

/**
 * Renders the real pages of a gestión from a real Postgres, for the tests of each gestión in
 * src/gestiones/<id>/: what the accountant reads in the launcher, the catalog, the history and
 * the detail. Same opt-in as the other database tests (CLIENTS_DB_TEST=1 and DATABASE_URL).
 * All the people here are invented, and today is always NOW.
 */
export const pagesEnabled =
  process.env.CLIENTS_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

/** 27/12/2026, 15:00 in Buenos Aires. */
export const NOW = new Date("2026-12-27T18:00:00Z");

const session = vi.hoisted(() => ({ userId: "" }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/session", () => ({
  requireUser: () => Promise.resolve({ id: session.userId }),
  getSessionUser: () => Promise.resolve({ id: session.userId }),
  profileComplete: () => true,
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => undefined }),
}));

export const CCMA_SERVICE_NAME =
  "CCMA - CUENTA CORRIENTE DE CONTRIBUYENTES MONOTRIBUTISTAS Y AUTONOMOS";

/** The people of the tests, by the name the tests use. */
export const CUIT = {
  ana: "20284561237",
  /** Represented by Ana, with every service a gestión needs. */
  aromos: "30715984326",
  /** Represented by Ana, with none of the services a gestión needs. */
  hugo: "30716200154",
  bruno: "20331112225",
  carla: "27333444559",
  diego: "20123456786",
  elsa: "27222222221",
  fabio: "20111111112",
} as const;

export type ClientName = "ana" | "bruno" | "carla" | "diego" | "elsa" | "fabio";

export interface JobSeed {
  client: ClientName;
  /** Whose CUIT the job is about; the client's own by default. */
  person?: keyof typeof CUIT;
  status?: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
  step?: "LOGIN" | "OPERATION";
  attempts?: number;
  error?: string;
  errorCode?: string;
  result?: Prisma.InputJsonValue;
  filesDeleted?: boolean;
  files?: { kind: string; fileName: string; sizeBytes?: number; deleteAfter?: string }[];
  /** Constancias: each one links to the job's file with the same position, when there is one. */
  certificates?: {
    kind: "INSCRIPCION" | "OPCION_MONOTRIBUTO";
    validUntil: string | null;
    verifier: string | null;
    monotributista: boolean;
  }[];
}

export interface RunSeed {
  operation: string;
  params?: Prisma.InputJsonObject;
  jobs: JobSeed[];
}

function between(html: string, open: string, close: string, holds: string): string {
  const part = html
    .split(open)
    .slice(1)
    .map((rest) => `${open}${rest.slice(0, rest.indexOf(close))}${close}`)
    .find((candidate) => candidate.includes(holds));
  if (!part) throw new Error(`No ${open} with ${holds}`);
  return part;
}

async function catalogPage(): Promise<ReactNode> {
  const { default: Page } = await import("@/app/(app)/servicios/page");
  return Page();
}

/** `services`: the ones a gestión needs that Los Aromos does not hold yet, as ARCA writes them. */
export function gestionPages({ services = [] }: { services?: string[] } = {}) {
  const suffix = randomUUID().slice(0, 8);
  const userId = `gp-${suffix}`;
  const id = (name: string) => `${name}-${suffix}`;
  let db: typeof import("@arquita/db");

  async function seedClients(): Promise<void> {
    const synced = new Date("2026-12-20T15:00:00Z");
    const client = (
      name: ClientName,
      fullName: string,
      over: Partial<Prisma.ClientUncheckedCreateInput> = {},
      lastLoginOk: boolean | null | "no-key" = true,
    ) =>
      db.prisma.client.create({
        data: {
          id: id(name),
          userId,
          name: fullName,
          cuit: CUIT[name],
          ...over,
          ...(lastLoginOk === "no-key"
            ? {}
            : {
                credential: {
                  create: { loginCuit: CUIT[name], passwordCiphertext: "invented", lastLoginOk },
                },
              }),
        },
      });
    await client("ana", "Ana Suárez", {
      ivaCondition: "MONOTRIBUTISTA",
      hasRelations: true,
      relationsSyncedAt: synced,
      representees: {
        create: [
          {
            cuit: CUIT.aromos,
            name: "Fideicomiso Los Aromos",
            services: ["Mis Comprobantes", "Sistema Registral", CCMA_SERVICE_NAME, ...services],
          },
          { cuit: CUIT.hugo, name: "Sucesión de Hugo", services: ["Libro de IVA Digital"] },
        ],
      },
    });
    await client("bruno", "Bruno Díaz", {}, null);
    await client("carla", "Carla Inactiva", { active: false });
    await client("diego", "Diego Sin Clave", {}, "no-key");
    await client("elsa", "Elsa Rechazada", {}, false);
    await client("fabio", "Fabio Sin Leer", { hasRelations: true });
  }

  /** Stores a run launched at NOW with its jobs, in the given order; returns its id. */
  async function seedRun({ operation, params = {}, jobs }: RunSeed): Promise<string> {
    const run = await db.prisma.operationRun.create({
      data: {
        id: id(`run-${randomUUID().slice(0, 8)}`),
        userId,
        operationType: operation,
        params,
        createdAt: NOW,
      },
    });
    for (const [index, seed] of jobs.entries()) {
      const jobId = `${run.id}-job${index + 1}`;
      const targetCuit = CUIT[seed.person ?? seed.client];
      await db.prisma.operationJob.create({
        data: {
          id: jobId,
          runId: run.id,
          clientId: id(seed.client),
          targetCuit,
          status: seed.status ?? "QUEUED",
          step: seed.step ?? null,
          attempts: seed.attempts ?? 0,
          error: seed.error ?? null,
          errorCode: seed.errorCode ?? null,
          ...(seed.result === undefined ? {} : { result: seed.result }),
          filesDeletedAt: seed.filesDeleted ? NOW : null,
          createdAt: new Date(NOW.getTime() + index * 1000),
          artifacts: {
            create: (seed.files ?? []).map((file, position) => ({
              id: `${jobId}-file${position + 1}`,
              kind: file.kind,
              path: `${jobId}/${file.fileName}`,
              fileName: file.fileName,
              mimeType: "application/octet-stream",
              sizeBytes: file.sizeBytes ?? 1024,
              deleteAfter: new Date(file.deleteAfter ?? "2027-06-28T15:00:00Z"),
            })),
          },
        },
      });
      for (const [position, certificate] of (seed.certificates ?? []).entries()) {
        await db.prisma.registrationCertificate.create({
          data: {
            jobId,
            clientId: id(seed.client),
            targetCuit,
            kind: certificate.kind,
            validUntil: certificate.validUntil
              ? new Date(`${certificate.validUntil}T00:00:00Z`)
              : null,
            verifier: certificate.verifier,
            monotributista: certificate.monotributista,
            artifactId: seed.files?.[position] ? `${jobId}-file${position + 1}` : null,
            createdAt: NOW,
          },
        });
      }
    }
    return run.id;
  }

  /** The outline of a page inside what the app layout gives it, without the random ids. */
  async function read(
    page: ReactNode,
    pick: (html: string) => string = (html) => html,
  ): Promise<string> {
    const { UnsavedChangesProvider } = await import("@/components/unsaved-changes-provider");
    return outline(pick(renderToStaticMarkup(createElement(UnsavedChangesProvider, null, page))))
      .replaceAll(/run-[0-9a-f]{8}-/g, "run-")
      .replaceAll(`-${suffix}`, "");
  }

  async function launcherPage(operation: string): Promise<string> {
    const { default: Page } = await import("@/app/(app)/servicios/[slug]/page");
    return read(
      await Page({
        params: Promise.resolve({ slug: operation }),
        searchParams: Promise.resolve({}),
      }),
    );
  }

  /** The card of one service in /servicios. */
  async function catalogCard(operation: string): Promise<string> {
    return read(await catalogPage(), (html) =>
      between(html, "<article", "</article>", `href="/servicios/${operation}"`),
    );
  }

  /** The row of a gestión in progress at the top of /servicios. */
  async function runningRow(runId: string): Promise<string> {
    return read(await catalogPage(), (html) =>
      between(html, "<li", "</li>", `href="/gestiones/${runId}"`),
    );
  }

  /** The row of a gestión in /gestiones. */
  async function historyRow(runId: string): Promise<string> {
    const { default: Page } = await import("@/app/(app)/gestiones/page");
    const page = await Page({ params: Promise.resolve({}), searchParams: Promise.resolve({}) });
    return read(page, (html) => between(html, "<tr", "</tr>", `href="/gestiones/${runId}"`));
  }

  async function detailPage(runId: string, estado?: string): Promise<string> {
    const { default: Page } = await import("@/app/(app)/gestiones/[id]/page");
    return read(
      await Page({
        params: Promise.resolve({ id: runId }),
        searchParams: Promise.resolve(estado ? { estado } : {}),
      }),
    );
  }

  beforeAll(async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    session.userId = userId;
    db = await import("@arquita/db");
    await db.prisma.user.create({
      data: { id: userId, name: "Estudio Prueba", email: `${userId}@test.invalid` },
    });
    await seedClients();
  });

  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: userId } });
    await db.prisma.$disconnect();
    vi.useRealTimers();
  });

  return {
    userId,
    clientId: (name: ClientName) => id(name),
    seedRun,
    launcherPage,
    catalogCard,
    runningRow,
    historyRow,
    detailPage,
  };
}
