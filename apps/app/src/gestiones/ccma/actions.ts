"use server";

import { buenosAiresToday } from "@arquita/arca";
import { z } from "zod";

import { authorizeGestion, type ActionFailure } from "@/lib/gestion-auth";

import { ccmaPeriodCheck, type CcmaPeriodCheck } from "./period.ts";

const ccmaPeriodSchema = z.object({ periodFrom: z.string(), periodTo: z.string() });

export type CcmaPeriodCheckResult = ({ ok: true } & CcmaPeriodCheck) | ActionFailure;

/** CCMA period problems and month count as the operation sees them, for the live launcher. */
export async function checkCcmaPeriodAction(raw: unknown): Promise<CcmaPeriodCheckResult> {
  const auth = await authorizeGestion();
  if ("error" in auth) return auth;
  const parsed = ccmaPeriodSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Elegí el mes y el año de las dos puntas." };
  return { ok: true, ...ccmaPeriodCheck(parsed.data, buenosAiresToday()) };
}
