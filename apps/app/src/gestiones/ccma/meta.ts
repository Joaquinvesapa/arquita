import { estimateRun } from "@/lib/gestion-form";

import type { GestionMeta } from "../types.ts";
import { ccmaOutputsLabel, ccmaPeriodText } from "./run.ts";

export const CCMA_OPERATION_ID = "ccma";

/** ARCA's name for the service starts with "CCMA" (compared ignoring case and spacing). */
export const CCMA_SERVICE = "CCMA";

/** True when ARCA lists the CCMA service among a represented person's services. */
export function holdsCcma(services: readonly string[]): boolean {
  return services.some((service) => {
    const name = service.trim().replace(/\s+/g, " ").toUpperCase();
    return name === CCMA_SERVICE || name.startsWith(`${CCMA_SERVICE} `);
  });
}

export const ccma: GestionMeta = {
  id: CCMA_OPERATION_ID,
  title: "CCMA",
  subtitle: "Cuenta corriente de monotributistas y autónomos.",
  card: {
    eyebrow: "Cuenta corriente",
    category: "Cuenta corriente",
    output: "Excel y PDF de ARCA",
    icon: "sheet",
  },
  service: CCMA_SERVICE,
  canUse: (person) => person.ccma,
  workingLabel: "Calculando la deuda",
  filesDeleted: {
    title: "Los archivos de esta gestión ya se eliminaron",
    body: "Volvé a lanzar la gestión desde Servicios.",
    link: { label: "Ir a Servicios", href: "/servicios" },
  },
  // One calculation per person.
  estimate: (input) => estimateRun(input, { low: 20, high: 60 }),
  describeRun: ({ ccma: params }) => {
    // Unreadable params: nothing to say about the run.
    if (!params) return { gets: "", period: null, scope: "", search: ["", ""] };
    const gets = ccmaOutputsLabel(params.outputs);
    const period = ccmaPeriodText(params.periodFrom, params.periodTo);
    return { gets, period, scope: `${period} · ${gets}`, search: ["", `${gets} ${period}`] };
  },
};
