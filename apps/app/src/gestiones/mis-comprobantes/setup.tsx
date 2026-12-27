"use client";

import { Button } from "@arquita/ui/components/button";
import { CircleAlert } from "@arquita/ui/components/icons";
import { Input } from "@arquita/ui/components/input";
import { cn } from "@arquita/ui/lib/utils";
import * as React from "react";

import { LaunchBar, LauncherPage, useLauncher } from "@/components/gestion-launcher";
import { LauncherClients } from "@/components/launcher-clients";
import { isoToDisplay } from "@/lib/gestion-states";

import type { LauncherProps } from "../types.ts";
import { checkGestionPeriodAction } from "./actions.ts";
import { kindsFor, kindsLabel, misComprobantes, type KindChoice } from "./meta.ts";
import { inclusiveDays, periodPresets, yesterdayOf } from "./presets.ts";

const KIND_OPTIONS: { value: KindChoice; title: string; hint?: string }[] = [
  { value: "emitidos", title: "Emitidos" },
  { value: "recibidos", title: "Recibidos" },
  { value: "ambos", title: "Ambos", hint: "Un archivo de cada uno" },
];

const PRESSED = "aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:font-semibold";

const checkboxClass = "size-[18px] flex-none accent-primary";

function daysText(days: number): string {
  return `${days} ${days === 1 ? "día" : "días"}`;
}

/** The launcher of Mis Comprobantes: the tipo and the period, in days. */
export function MisComprobantesSetup({ clients, today }: LauncherProps) {
  const presets = React.useMemo(() => periodPresets(today), [today]);
  const initial = presets[0]!;
  const [kind, setKind] = React.useState<KindChoice>("ambos");
  const [from, setFrom] = React.useState(initial.from);
  const [to, setTo] = React.useState(initial.to);
  // What the server answered for one pair of dates (the presets are valid by construction).
  const [verified, setVerified] = React.useState<{ period: string; issues: string[] }>({
    period: `${initial.from}|${initial.to}`,
    issues: [],
  });
  const kinds = kindsFor(kind);
  const launcher = useLauncher(misComprobantes, clients, kinds.length);

  const periodId = `${from}|${to}`;
  React.useEffect(() => {
    if (!from || !to) return;
    let cancelled = false;
    void checkGestionPeriodAction({ dateFrom: from, dateTo: to }).then((result) => {
      if (!cancelled) {
        setVerified({ period: periodId, issues: result.ok ? result.issues : [result.error] });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [from, to, periodId]);

  // null while the server has not answered for the current dates.
  const issues: string[] | null =
    !from || !to
      ? ["Completá las dos fechas."]
      : verified.period === periodId
        ? verified.issues
        : null;
  const periodInvalid = issues !== null && issues.length > 0;
  const days = inclusiveDays(from, to);

  return (
    <LauncherPage meta={misComprobantes}>
      <div className="mt-6 grid gap-6 lg:grid-cols-[5fr_6fr]">
        <section
          aria-labelledby="t-op"
          className="flex flex-col gap-4 rounded-[10px] border border-border bg-background p-4"
        >
          <h2 id="t-op" className="sr-only">
            Tipo de comprobantes
          </h2>
          <fieldset className="min-w-0 border-0 p-0">
            <legend className="mb-2 text-sm font-semibold">Tipo de comprobantes</legend>
            <div className="grid gap-3">
              {KIND_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  htmlFor={`kind-${option.value}`}
                  aria-label={option.hint ? `${option.title}: ${option.hint}` : option.title}
                  className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-border-strong bg-card px-3.5 py-2.5 has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
                >
                  <input
                    id={`kind-${option.value}`}
                    type="radio"
                    name="tipo"
                    value={option.value}
                    checked={kind === option.value}
                    onChange={() => setKind(option.value)}
                    className={cn(checkboxClass, "mt-0.5")}
                  />
                  <span className="flex flex-col">
                    <span className="font-semibold">{option.title}</span>
                    {option.hint ? (
                      <span className="text-[13px] text-muted-foreground">{option.hint}</span>
                    ) : null}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </section>

        <section
          aria-labelledby="t-per"
          className="rounded-[10px] border border-border bg-background p-4"
        >
          <h2 id="t-per" className="sr-only">
            Período
          </h2>
          <fieldset className="min-w-0 border-0 p-0">
            <legend className="mb-2 text-sm font-semibold">Período</legend>
            <div className="mb-3 flex flex-wrap gap-2">
              {presets.map((preset) => (
                <Button
                  key={preset.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={preset.from === from && preset.to === to}
                  className={PRESSED}
                  onClick={() => {
                    setFrom(preset.from);
                    setTo(preset.to);
                  }}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="from" className="text-sm font-semibold">
                  Desde
                </label>
                <Input
                  id="from"
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  aria-invalid={periodInvalid}
                  aria-describedby="per-info per-err"
                  className="tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="to" className="text-sm font-semibold">
                  Hasta
                </label>
                <Input
                  id="to"
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  aria-invalid={periodInvalid}
                  aria-describedby="per-info per-err"
                  className="tabular-nums"
                />
              </div>
            </div>
            <p id="per-info" className="mt-2.5 text-[13px] text-muted-foreground">
              {issues !== null && issues.length === 0 && days !== null
                ? `${daysText(days)} · ${isoToDisplay(from)} al ${isoToDisplay(to)}. `
                : ""}
              Máximo 365 días, hasta ayer ({isoToDisplay(yesterdayOf(today))}).
            </p>
            <div id="per-err" role="alert" className="mt-1.5">
              {periodInvalid ? (
                <p className="flex items-start gap-1.5 text-[13px] font-medium text-destructive">
                  <CircleAlert className="mt-0.5 size-4 flex-none" aria-hidden="true" />
                  <span>{issues[0]}</span>
                </p>
              ) : null}
            </div>
          </fieldset>
        </section>
      </div>

      <LauncherClients launcher={launcher} />

      <LaunchBar
        launcher={launcher}
        params={{ kinds, dateFrom: from, dateTo: to }}
        blocker={issues?.[0] ?? launcher.noClients}
        checking={issues === null}
        confirm={[
          ["Tipo", kindsLabel(kinds)],
          [
            "Período",
            days === null
              ? "—"
              : `${isoToDisplay(from)} al ${isoToDisplay(to)} (${daysText(days)})`,
          ],
        ]}
      >
        <span>{kindsLabel(kinds)}</span>
        {issues !== null && issues.length === 0 ? (
          <span className="tabular-nums">
            {isoToDisplay(from)} al {isoToDisplay(to)}
          </span>
        ) : null}
      </LaunchBar>
    </LauncherPage>
  );
}
