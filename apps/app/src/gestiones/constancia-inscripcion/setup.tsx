"use client";

import { ConstanciaStatus, MonotributistaPill } from "@/components/constancia-status";
import type { ClientColumn } from "@/components/launcher-clients";
import { canUse } from "@/gestiones/metas";
import type { LauncherClient, LauncherPerson } from "@/lib/gestion-states";

import { SistemaRegistralSetup } from "../sistema-registral-setup.tsx";
import type { LauncherProps } from "../types.ts";
import type { LauncherFacts } from "./launcher-facts.ts";
import { constanciaInscripcion } from "./meta.ts";
import { worstConstancia } from "./vigencia.ts";

/** Who needs a new constancia, and who is a monotributista. */
function constanciaColumn(facts: LauncherFacts): ClientColumn {
  // Only the persons it can run on count.
  const usable = (client: LauncherClient) =>
    client.persons.filter((person) => canUse(person, constanciaInscripcion.id));
  const of = (client: LauncherClient, person: LauncherPerson) => facts[client.id]![person.cuit]!;
  /** A client's constancia is its worst person's. */
  const worstOf = (client: LauncherClient) =>
    worstConstancia(usable(client).map((person) => of(client, person).constancia));
  return {
    title: "Constancia",
    filter: {
      label: "Sin constancia vigente",
      needs: (client) => {
        const worst = worstOf(client);
        return worst !== null && worst.status !== "ok";
      },
    },
    client: (client) => {
      const worst = worstOf(client);
      if (!worst) return null;
      const note = usable(client).length > 1 ? "La peor de sus personas" : undefined;
      return <ConstanciaStatus constancia={worst} note={note} />;
    },
    person: (client, person) => <ConstanciaStatus constancia={of(client, person).constancia} />,
    badge: (client, person) => {
      const why = of(client, person).monotributistaWhy;
      return why === null ? null : <MonotributistaPill why={why} />;
    },
  };
}

export function ConstanciaSetup({ clients, facts }: LauncherProps & { facts: LauncherFacts }) {
  return (
    <SistemaRegistralSetup
      meta={constanciaInscripcion}
      clients={clients}
      confirm={[["Qué obtenés", "1 PDF por persona (2 si es monotributista)"]]}
      column={constanciaColumn(facts)}
    />
  );
}
