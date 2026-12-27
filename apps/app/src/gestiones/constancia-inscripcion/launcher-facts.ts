import "server-only";
import { prisma } from "@arquita/db";

import type { LauncherClient } from "@/lib/gestion-states";

import { constanciaStatus, type PersonConstancia } from "./vigencia.ts";

/** What the constancia launcher adds to a person. */
export interface PersonFacts {
  /** Why the "Monotributista" pill shows (the client's marking or a previous constancia); or null. */
  monotributistaWhy: "marked" | "constancia" | null;
  constancia: PersonConstancia;
}

/** By client id and CUIT. */
export type LauncherFacts = Record<string, Record<string, PersonFacts>>;

/**
 * Per person, the vigencia of the latest run's constancia and the latest constancia of any kind
 * (for the pill). The vigencia is the Inscripción's; when the latest run printed none (ARCA
 * showed that monotributista only the Opción), the Opción's.
 */
async function loadCertificateFacts(clientIds: string[]) {
  const key = (clientId: string, cuit: string) => `${clientId}:${cuit}`;
  const latest = (kind?: "INSCRIPCION") =>
    prisma.registrationCertificate.findMany({
      where: { clientId: { in: clientIds }, ...(kind ? { kind } : {}) },
      distinct: ["clientId", "targetCuit"],
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        clientId: true,
        targetCuit: true,
        jobId: true,
        validUntil: true,
        monotributista: true,
      },
    });
  const [inscripcion, any] = await Promise.all([latest("INSCRIPCION"), latest()]);
  const latestInscripcion = new Map(inscripcion.map((c) => [key(c.clientId, c.targetCuit), c]));
  return {
    validUntil: new Map(
      any.map((c) => {
        const k = key(c.clientId, c.targetCuit);
        const fromRun = latestInscripcion.get(k)?.jobId === c.jobId ? latestInscripcion.get(k)! : c;
        return [k, fromRun.validUntil?.toISOString().slice(0, 10) ?? null];
      }),
    ),
    monotributista: new Map(any.map((c) => [key(c.clientId, c.targetCuit), c.monotributista])),
    key,
  };
}

/**
 * The "Monotributista" pill and the latest constancia's vigencia (relative to `today`, a Buenos
 * Aires ISO date) of every person of the accountant's `clients`.
 */
export async function loadLauncherFacts(
  clients: readonly LauncherClient[],
  today: string,
): Promise<LauncherFacts> {
  const facts = await loadCertificateFacts(clients.map((client) => client.id));
  return Object.fromEntries(
    clients.map((client) => [
      client.id,
      Object.fromEntries(
        client.persons.map((person): [string, PersonFacts] => {
          const k = facts.key(client.id, person.cuit);
          const fromConstancia = facts.monotributista.get(k) === true;
          const marked = person.own && client.ivaCondition === "MONOTRIBUTISTA";
          return [
            person.cuit,
            {
              monotributistaWhy: marked ? "marked" : fromConstancia ? "constancia" : null,
              constancia: constanciaStatus(facts.validUntil.get(k) ?? null, today),
            },
          ];
        }),
      ),
    ]),
  );
}
