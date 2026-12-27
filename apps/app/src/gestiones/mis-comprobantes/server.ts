import "server-only";
import { MIS_COMPROBANTES_KINDS, misComprobantes } from "@arquita/arca/operations/mis-comprobantes";
import { z } from "zod";

import { holdsMisComprobantes, type Kind } from "@/lib/gestion-form";
import { isoToDisplay } from "@/lib/gestion-states";

import type { GestionServer } from "../types.ts";
import { kindsLabel } from "./meta.ts";

const sentSchema = z.object({
  kinds: z.array(z.string()),
  dateFrom: z.string(),
  dateTo: z.string(),
});

const storedParamsSchema = z.object({
  kinds: z.array(z.enum(MIS_COMPROBANTES_KINDS)).default([]),
  dateFrom: z.string().default(""),
  dateTo: z.string().default(""),
});

/** The kinds and period of a run; empty when its params have none or cannot be read. */
export function readParams(value: unknown): { kinds: Kind[]; dateFrom: string; dateTo: string } {
  const parsed = storedParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : { kinds: [], dateFrom: "", dateTo: "" };
}

export const misComprobantesServer: GestionServer = {
  id: misComprobantes.id,
  holdsService: holdsMisComprobantes,
  badPerson: "Alguna de las personas elegidas no se puede usar para Mis Comprobantes.",
  // Any other key is ignored.
  readSent: (sent) => {
    const shape = sentSchema.safeParse(sent);
    if (!shape.success) return { error: null };
    const params = misComprobantes.paramsSchema.safeParse(shape.data);
    if (!params.success) return { error: params.error.issues[0]?.message ?? null };
    return { params: params.data };
  },
  describeRun: (stored) => {
    const { kinds, dateFrom, dateTo } = readParams(stored);
    const gets = kindsLabel(kinds);
    if (!dateFrom) return { gets, period: null, scope: gets, search: ["", gets] };
    const [from, to] = [isoToDisplay(dateFrom), isoToDisplay(dateTo)];
    const period = `${from} – ${to}`;
    return { gets, period, scope: `${period} · ${gets}`, search: [`${from} ${to}`, gets] };
  },
};
