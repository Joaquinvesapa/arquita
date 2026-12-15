import "server-only";
import { prisma, type IvaCondition } from "@gestion-arca/db";

/**
 * "Constancia de inscripción" of a client and its persons, for the client view
 * (design/constancia-inscripcion/03). Server-side: client components import only the types
 * of this file (`import type`), never its values.
 *
 * Everything is scoped by the session user: another accountant's client behaves like a
 * missing one.
 */

export const SISTEMA_REGISTRAL_SERVICE = "Sistema registral";

/** A constancia "Vence pronto" with this many days or fewer left (S7). */
export const EXPIRING_SOON_DAYS = 7;

export type ConstanciaKind = "INSCRIPCION" | "OPCION_MONOTRIBUTO";

export type ConstanciaState =
  | "vigente"
  | "vence-pronto"
  | "vencida"
  | "nunca"
  | "sin-vigencia"
  | "sin-servicio";

export type ConstanciaNotice = "marked-not-in-arca" | "not-marked";

/** One stored certificate row, as read from the database (dates already plain strings). */
export interface CertificateRow {
  id: string;
  jobId: string;
  targetCuit: string;
  kind: ConstanciaKind;
  /** YYYY-MM-DD; null when the page did not show it. */
  validUntil: string | null;
  verifier: string | null;
  monotributista: boolean;
  createdAt: Date;
  /** Null once the retention cleanup deleted the PDF: the vigencia and verificador stay. */
  artifactId: string | null;
  fileName: string | null;
}

export interface ConstanciaDoc {
  kind: ConstanciaKind;
  /** Null when the PDF was deleted by the retention cleanup (no download). */
  artifactId: string | null;
  fileName: string | null;
  validUntil: string | null;
  verifier: string | null;
}

export interface ConstanciaPerson {
  /** 11 digits. */
  cuit: string;
  /** Null for a represented person ARCA listed without a name. */
  name: string | null;
  own: boolean;
  hasService: boolean;
  state: ConstanciaState;
  /** Days from today to the vigencia end; negative when expired; null without vigencia. */
  daysLeft: number | null;
  /** ISO instant the latest constancia was downloaded; null when never. */
  downloadedAt: string | null;
  docs: ConstanciaDoc[];
  /** Every PDF of the latest constancia was deleted by the retention cleanup (S8). */
  filesDeleted: boolean;
  /** The "Monotributista" pill. */
  monotributista: boolean;
  notice: ConstanciaNotice | null;
  /** The person can be asked for a new constancia and it is worth it. */
  needsRequest: boolean;
}

export interface ConstanciaClient {
  id: string;
  name: string;
  cuit: string;
  ivaCondition: IvaCondition | null;
  hasRelations: boolean;
  people: ConstanciaPerson[];
}

function normalizeService(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").trim().replace(/\s+/g, " ").toLowerCase();
}

/** ARCA writes "Sistema Registral"; compare ignoring case, accents and spacing. */
export function holdsSistemaRegistral(services: readonly string[]): boolean {
  const wanted = normalizeService(SISTEMA_REGISTRAL_SERVICE);
  return services.some((service) => normalizeService(service) === wanted);
}

function dayNumber(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000;
}

/** Today's date (YYYY-MM-DD) in Buenos Aires, where ARCA's vigencia is decided. */
export function buenosAiresDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** State of a constancia that ends on `validUntil`, for `today` (both YYYY-MM-DD). */
export function constanciaState(
  validUntil: string | null,
  today: string,
): { state: "vigente" | "vence-pronto" | "vencida" | "sin-vigencia"; daysLeft: number | null } {
  if (validUntil === null) return { state: "sin-vigencia", daysLeft: null };
  const daysLeft = dayNumber(validUntil) - dayNumber(today);
  if (daysLeft < 0) return { state: "vencida", daysLeft };
  if (daysLeft <= EXPIRING_SOON_DAYS) return { state: "vence-pronto", daysLeft };
  return { state: "vigente", daysLeft };
}

function newestFirst(a: CertificateRow, b: CertificateRow): number {
  return b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id);
}

function toDoc(row: CertificateRow): ConstanciaDoc {
  return {
    kind: row.kind,
    artifactId: row.artifactId,
    fileName: row.fileName,
    validUntil: row.validUntil,
    verifier: row.verifier,
  };
}

/**
 * The persons of a client with the state of their latest constancia. The own person comes
 * first, then the represented ones (only with the relations check on, like the gestión form).
 * The shown Inscripción is the latest one; the Opción - Monotributo PDF is shown only when it
 * comes from the same run, so a stale one never outlives a person leaving monotributo.
 */
export function buildConstanciaPeople(
  client: {
    name: string;
    cuit: string;
    ivaCondition: IvaCondition | null;
    hasRelations: boolean;
    representees: readonly { cuit: string; name: string | null; services: readonly string[] }[];
  },
  certificates: readonly CertificateRow[],
  today: string,
): ConstanciaPerson[] {
  const represented = (client.hasRelations ? client.representees : [])
    .filter((r) => r.cuit !== client.cuit)
    .map((r) => ({
      cuit: r.cuit,
      name: r.name?.trim() ? r.name : null,
      own: false,
      hasService: holdsSistemaRegistral(r.services),
    }))
    .toSorted(
      (a, b) =>
        Number(b.hasService) - Number(a.hasService) ||
        (a.name ?? "￿").localeCompare(b.name ?? "￿", "es") ||
        a.cuit.localeCompare(b.cuit),
    );
  const persons = [
    { cuit: client.cuit, name: client.name, own: true, hasService: true },
    ...represented,
  ];

  return persons.map((person): ConstanciaPerson => {
    const mine = certificates.filter((c) => c.targetCuit === person.cuit).toSorted(newestFirst);
    // Only the latest run's constancias count. Its Inscripción decides the vigencia; when ARCA
    // showed that monotributista only the Opción, the Opción does.
    const latestJob = mine[0]?.jobId;
    const inscripcion = mine.find((c) => c.kind === "INSCRIPCION" && c.jobId === latestJob);
    const opcion = mine.find((c) => c.kind === "OPCION_MONOTRIBUTO" && c.jobId === latestJob);
    const primary = inscripcion ?? opcion;
    const docs = [inscripcion, opcion].filter((c) => c !== undefined).map(toDoc);
    const arcaMonotributista = opcion !== undefined || inscripcion?.monotributista === true;

    let state: ConstanciaState;
    let daysLeft: number | null = null;
    if (!person.hasService) state = "sin-servicio";
    else if (!primary) state = "nunca";
    else ({ state, daysLeft } = constanciaState(primary.validUntil, today));

    const marked = client.ivaCondition === "MONOTRIBUTISTA";
    let notice: ConstanciaNotice | null = null;
    if (person.own && primary) {
      if (marked && !arcaMonotributista) notice = "marked-not-in-arca";
      else if (!marked && arcaMonotributista) notice = "not-marked";
    }

    return {
      ...person,
      state,
      daysLeft,
      downloadedAt: primary ? primary.createdAt.toISOString() : null,
      docs,
      filesDeleted: docs.length > 0 && docs.every((doc) => doc.artifactId === null),
      monotributista: person.own ? marked || arcaMonotributista : arcaMonotributista,
      notice,
      needsRequest: state !== "vigente" && state !== "sin-servicio",
    };
  });
}

/**
 * The client with its persons and their latest constancia, or null when it does not exist or
 * is not the user's.
 */
export async function getClientConstancias(
  userId: string,
  clientId: string,
  now: Date = new Date(),
): Promise<ConstanciaClient | null> {
  const client = await prisma.client.findFirst({
    where: { id: clientId, userId },
    select: {
      id: true,
      name: true,
      cuit: true,
      ivaCondition: true,
      hasRelations: true,
      representees: { select: { cuit: true, name: true, services: true } },
      registrationCertificates: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          jobId: true,
          targetCuit: true,
          kind: true,
          validUntil: true,
          verifier: true,
          monotributista: true,
          createdAt: true,
          artifact: { select: { id: true, fileName: true } },
        },
      },
    },
  });
  if (!client) return null;

  const certificates = client.registrationCertificates.map((row): CertificateRow => ({
    id: row.id,
    jobId: row.jobId,
    targetCuit: row.targetCuit,
    kind: row.kind,
    validUntil: row.validUntil ? row.validUntil.toISOString().slice(0, 10) : null,
    verifier: row.verifier,
    monotributista: row.monotributista,
    createdAt: row.createdAt,
    artifactId: row.artifact?.id ?? null,
    fileName: row.artifact?.fileName ?? null,
  }));
  return {
    id: client.id,
    name: client.name,
    cuit: client.cuit,
    ivaCondition: client.ivaCondition,
    hasRelations: client.hasRelations,
    people: buildConstanciaPeople(client, certificates, buenosAiresDate(now)),
  };
}
