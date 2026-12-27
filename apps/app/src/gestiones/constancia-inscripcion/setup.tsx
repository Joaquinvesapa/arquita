"use client";

import { ConstanciaStatus, MonotributistaPill } from "@/components/constancia-status";
import type { ClientColumn } from "@/components/launcher-clients";
import type { LauncherClient } from "@/lib/gestion-states";

import { SistemaRegistralSetup } from "../sistema-registral-setup.tsx";
import type { LauncherProps } from "../types.ts";
import { constanciaInscripcion } from "./meta.ts";
import { worstConstancia } from "./vigencia.ts";

/** A client's constancia is its worst person's (only the persons it can run on count). */
function clientConstancia(client: LauncherClient) {
  return worstConstancia(client.persons.filter((p) => p.registral).map((p) => p.constancia));
}

/** Who needs a new constancia, and who is a monotributista. */
const CONSTANCIA_COLUMN: ClientColumn = {
  title: "Constancia",
  filter: {
    label: "Sin constancia vigente",
    needs: (client) => {
      const worst = clientConstancia(client);
      return worst !== null && worst.status !== "ok";
    },
  },
  client: (client) => {
    const worst = clientConstancia(client);
    if (!worst) return null;
    const several = client.persons.filter((p) => p.registral).length > 1;
    return (
      <ConstanciaStatus constancia={worst} note={several ? "La peor de sus personas" : undefined} />
    );
  },
  person: (person) => <ConstanciaStatus constancia={person.constancia} />,
  badge: (person) =>
    person.monotributistaWhy === null ? null : (
      <MonotributistaPill why={person.monotributistaWhy} />
    ),
};

export function ConstanciaSetup({ clients }: LauncherProps) {
  return (
    <SistemaRegistralSetup
      meta={constanciaInscripcion}
      clients={clients}
      confirm={[["Qué obtenés", "1 PDF por persona (2 si es monotributista)"]]}
      column={CONSTANCIA_COLUMN}
    />
  );
}
