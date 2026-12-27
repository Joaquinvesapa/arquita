"use server";

import { buenosAiresToday } from "@arquita/arca";
import { z } from "zod";

import { authorizeGestion, type ActionFailure } from "@/lib/gestion-auth";

import { periodIssues } from "./period.ts";

const periodSchema = z.object({ dateFrom: z.string(), dateTo: z.string() });

export type PeriodCheckResult = { ok: true; issues: string[] } | ActionFailure;

/** Period problems as the operation sees them, for the live validation of the form. */
export async function checkGestionPeriodAction(raw: unknown): Promise<PeriodCheckResult> {
  const auth = await authorizeGestion();
  if ("error" in auth) return auth;
  const parsed = periodSchema.safeParse(raw);
  if (!parsed.success) return { ok: true, issues: ["Completá las dos fechas."] };
  return {
    ok: true,
    issues: periodIssues(parsed.data.dateFrom, parsed.data.dateTo, buenosAiresToday()),
  };
}
