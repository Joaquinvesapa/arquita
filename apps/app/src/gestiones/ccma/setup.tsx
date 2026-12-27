"use client";

import * as React from "react";

import { LaunchBar, LauncherPage, useLauncher } from "@/components/gestion-launcher";
import { LauncherClients } from "@/components/launcher-clients";

import type { LauncherProps } from "../types.ts";
import { checkCcmaPeriodAction } from "./actions.ts";
import { CcmaForm, type CcmaFormConfig, type CcmaFormValue } from "./form.tsx";
import { ccma } from "./meta.ts";
import { ccmaMonthsText, ccmaOutputsLabel, ccmaPeriodText } from "./run.ts";

/** The launcher of CCMA: the period, in months, and the outputs (design/ccma/01). */
export function CcmaSetup({
  clients,
  today,
  config,
}: LauncherProps & {
  /** The operation's quick choices and copy. */
  config: CcmaFormConfig;
}) {
  const launcher = useLauncher(ccma, clients);
  const [first] = config.presets;
  const [value, setValue] = React.useState<CcmaFormValue>({
    periodFrom: first?.periodFrom ?? "",
    periodTo: first?.periodTo ?? "",
    outputs: ["xlsx"],
  });
  // What the server answered for one period (issues and month count).
  const [verified, setVerified] = React.useState<{
    period: string;
    issues: string[];
    months: number;
  } | null>(null);

  const periodId = `${value.periodFrom}|${value.periodTo}`;
  React.useEffect(() => {
    let cancelled = false;
    const [periodFrom, periodTo] = periodId.split("|");
    void checkCcmaPeriodAction({ periodFrom, periodTo }).then((result) => {
      if (cancelled) return;
      setVerified(
        result.ok
          ? {
              period: periodId,
              issues: result.issues.map((issue) => issue.message),
              months: result.months,
            }
          : { period: periodId, issues: [result.error], months: 0 },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [periodId]);
  // null while the server has not answered for the current months.
  const check =
    verified?.period === periodId ? { issues: verified.issues, months: verified.months } : null;
  const ready = check !== null && check.issues.length === 0 && value.outputs.length > 0;
  const periodSummary =
    check && check.issues.length === 0
      ? `${ccmaPeriodText(value.periodFrom, value.periodTo)} (${ccmaMonthsText(check.months)})`
      : "—";

  return (
    <LauncherPage meta={ccma}>
      <CcmaForm config={config} today={today} value={value} check={check} onChange={setValue} />

      <LauncherClients launcher={launcher} />

      <LaunchBar
        launcher={launcher}
        params={{ ...value }}
        blocker={launcher.noClients ?? (ready ? null : "Revisá el período o la salida.")}
        confirm={[
          ["Período", periodSummary],
          ["Fecha de cálculo", "El día en que corre cada trabajo"],
          ["Qué obtenés por persona", ccmaOutputsLabel(value.outputs)],
          ["Se guarda", "183 días desde la descarga"],
        ]}
      >
        <span className="tabular-nums">{periodSummary}</span>
        <span>{ccmaOutputsLabel(value.outputs)}</span>
      </LaunchBar>
    </LauncherPage>
  );
}
