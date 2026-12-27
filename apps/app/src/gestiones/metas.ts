// Client-safe: no imports from @arquita/arca.
import { estimateRun } from "@/lib/gestion-form";
import { PHASE_LABELS, type LauncherPerson, type Phase } from "@/lib/gestion-states";

import { ccma } from "./ccma/meta.ts";
import { constanciaInscripcion } from "./constancia-inscripcion/meta.ts";
import { datosRegistrales } from "./datos-registrales/meta.ts";
import { misComprobantes } from "./mis-comprobantes/meta.ts";
import type { GestionMeta } from "./types.ts";

/**
 * Every gestión the accountant can launch. Add new ones here.
 */
export const gestionMetas: readonly GestionMeta[] = [
  misComprobantes,
  constanciaInscripcion,
  datosRegistrales,
  ccma,
];

/** Safe defaults for an operation of @arquita/arca that has no meta yet. */
const DEFAULTS: Omit<GestionMeta, "id" | "title" | "subtitle"> = {
  card: {
    eyebrow: "Servicio ARCA",
    category: "Otros",
    output: "Archivos de ARCA",
    icon: "grid",
  },
  service: "Servicio ARCA",
  workingLabel: PHASE_LABELS.down,
  filesDeleted: {
    title: "Los archivos de esta gestión ya se eliminaron",
    someTitle: "Algunos archivos de esta gestión ya se eliminaron",
    body: "Volvé a lanzar la gestión desde Gestiones.",
    link: { label: "Ir a Gestiones", href: "/gestiones" },
  },
  estimate: (input) => estimateRun(input, { low: 20, high: 60 }),
};

/** The meta of an operation; `label` and `description` are the operation's own, for the defaults. */
export function gestionMeta(id: string, label = id, description = ""): GestionMeta {
  return (
    gestionMetas.find((meta) => meta.id === id) ?? {
      ...DEFAULTS,
      id,
      title: label,
      subtitle: description,
    }
  );
}

/**
 * Whether a gestión can run on a person: who can be chosen and which clients are ready. The
 * server decided it (lib/gestiones.ts); an operation without a meta takes anyone.
 */
export function canUse(person: LauncherPerson, id: string): boolean {
  return person.gestiones.includes(id) || !gestionMetas.some((meta) => meta.id === id);
}

/** The name of a gestión in its detail. */
export function operationTitle(id: string, label: string): string {
  const { detailTitle, title } = gestionMeta(id, label);
  return detailTitle ?? title;
}

/** Label of a job's phase; each gestión names the one where it works in ARCA. */
export function phaseLabel(phase: Phase, operation?: string): string {
  return phase === "down" && operation !== undefined
    ? gestionMeta(operation).workingLabel
    : PHASE_LABELS[phase];
}
