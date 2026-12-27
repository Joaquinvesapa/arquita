import "server-only";
import { MIS_COMPROBANTES_KINDS, misComprobantes } from "@arquita/arca/operations/mis-comprobantes";
import { z } from "zod";

import { holdsMisComprobantes, type Kind } from "@/lib/gestion-form";
import { isoToDisplay } from "@/lib/gestion-states";
import type { GestionJobView } from "@/lib/gestiones";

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

const resultSchema = z.object({
  kinds: z
    .record(
      z.string(),
      z.object({
        count: z.number().int().min(0).nullable(),
        warning: z.literal("EXPORT_FORMAT_CHANGED").nullish(),
      }),
    )
    .default({}),
});

/** One kind of a job (design/mis-comprobantes/05-gestiones.html). */
export interface KindView {
  kind: Kind;
  state: "done" | "doing" | "wait";
  /** Null until the download finished. */
  count: number | null;
  csvId: string | null;
  xlsxId: string | null;
  /** ARCA's CSV is available but our Excel could not be generated (ARCA changed the format). */
  warning: "EXPORT_FORMAT_CHANGED" | null;
}

/** The kinds of a job with their downloads; none when it failed. */
export function readKinds(job: GestionJobView, kinds: readonly Kind[]): KindView[] {
  if (job.phase === "fail") return [];
  const result = resultSchema.safeParse(job.result);
  return kinds.map((kind): KindView => {
    if (job.phase !== "done") {
      return {
        kind,
        state: job.phase === "down" ? "doing" : "wait",
        count: null,
        csvId: null,
        xlsxId: null,
        warning: null,
      };
    }
    const fileOf = (suffix: "csv" | "xlsx") =>
      job.files.find((file) => file.kind === `mis-comprobantes-${kind}-${suffix}`)?.id ?? null;
    const stored = result.success ? result.data.kinds[kind] : undefined;
    return {
      kind,
      state: "done",
      count: stored?.count ?? null,
      csvId: fileOf("csv"),
      xlsxId: fileOf("xlsx"),
      warning: stored?.warning ?? null,
    };
  });
}

export const misComprobantesServer: GestionServer = {
  id: misComprobantes.id,
  holdsService: holdsMisComprobantes,
  badPerson: "Alguna de las personas elegidas no se puede usar para Mis Comprobantes.",
  adviceByMessage: true,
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
