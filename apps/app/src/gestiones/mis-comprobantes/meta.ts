import { estimateRun, MIS_COMPROBANTES_SERVICE, type Kind } from "@/lib/gestion-form";
import { PHASE_LABELS } from "@/lib/gestion-states";

import type { GestionMeta } from "../types.ts";

export type KindChoice = Kind | "ambos";

export function kindsFor(choice: KindChoice): Kind[] {
  return choice === "ambos" ? ["emitidos", "recibidos"] : [choice];
}

export function kindsLabel(kinds: readonly string[]): string {
  const titles = kinds.map((kind) => (kind === "emitidos" ? "Emitidos" : "Recibidos"));
  if (titles.length === 2) return "Emitidos y recibidos";
  return titles[0] ?? "";
}

export const misComprobantes: GestionMeta = {
  id: "mis-comprobantes",
  title: "Mis Comprobantes",
  detailTitle: "Descargar Mis Comprobantes",
  subtitle: "Comprobantes de un período, en CSV y Excel.",
  card: {
    eyebrow: "Mis Comprobantes",
    category: "Comprobantes",
    output: "CSV y Excel",
    icon: "sheet",
  },
  service: MIS_COMPROBANTES_SERVICE,
  workingLabel: PHASE_LABELS.down,
  filesDeleted: {
    title: "Los archivos de esta gestión ya se eliminaron",
    someTitle: "Algunos archivos de esta gestión ya se eliminaron",
    body: "Volvé a lanzar la gestión desde Servicios.",
    link: { label: "Ir a Servicios", href: "/servicios" },
  },
  // odd/tasks/mis-comprobantes.md (L9): 15-40 s per person per tipo.
  estimate: (input) => estimateRun(input, { low: input.kinds * 15, high: input.kinds * 40 }),
};
