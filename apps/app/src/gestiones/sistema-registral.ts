// Shared by the gestiones that run inside ARCA's Sistema registral: they use the persons holding
// that service (the own one always), take no params and print PDFs.
import type { GestionMeta } from "./types.ts";

export const sistemaRegistral = {
  card: {
    eyebrow: "Sistema registral",
    category: "Padrón",
    output: "PDF oficial",
    icon: "file",
  },
  service: "Sistema registral",
  workingLabel: "Generando PDF",
} satisfies Partial<GestionMeta>;
