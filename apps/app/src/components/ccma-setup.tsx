"use client";

import { Button } from "@arquita/ui/components/button";
import { CircleAlert, Clock } from "@arquita/ui/components/icons";
import { InfoPopover } from "@arquita/ui/components/popover";
import { cn } from "@arquita/ui/lib/utils";

import { CCMA_OUTPUT_LABELS, type CcmaOutputChoice } from "@/lib/gestion-states";

/** What the server page passes for CCMA: the operation's quick choices and copy. */
export interface CcmaLauncherConfig {
  presets: { id: string; label: string; periodFrom: string; periodTo: string }[];
  /** "2000-04": the first month CCMA accepts. */
  minPeriod: string;
  noOutputs: string;
}

export interface CcmaSetupValue {
  periodFrom: string;
  periodTo: string;
  outputs: CcmaOutputChoice[];
}

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
const PRESSED = "aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:font-semibold";
const SELECT =
  "h-[38px] cursor-pointer rounded-md border border-input bg-background px-2.5 text-sm text-foreground tabular-nums outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive";
const checkboxClass = "size-[18px] flex-none accent-primary";

const OUTPUT_OPTIONS: { value: CcmaOutputChoice; info?: string; hint?: string }[] = [
  {
    value: "xlsx",
    hint: "Una fila por período e impuesto, con su saldo.",
    info: "Una fila por período e impuesto: debe y haber de capital 019, intereses 051, otros subconceptos y saldo.",
  },
  { value: "pdf", hint: "Página «Última deuda calculada»" },
];

/** One end of the period: month and year selects (MM/AAAA). */
function MonthField({
  id,
  label,
  value,
  years,
  invalid,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  years: number[];
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  const [year = "", month = ""] = value.split("-");
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 text-sm font-semibold">{label}</legend>
      <div className="flex gap-1.5">
        <label htmlFor={`${id}-m`} className="sr-only">
          Mes
        </label>
        <select
          id={`${id}-m`}
          value={month}
          aria-invalid={invalid}
          aria-describedby="per-err"
          className={SELECT}
          onChange={(e) => onChange(`${year}-${e.target.value}`)}
        >
          {MONTHS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <label htmlFor={`${id}-y`} className="sr-only">
          Año
        </label>
        <select
          id={`${id}-y`}
          value={year}
          aria-invalid={invalid}
          aria-describedby="per-err"
          className={SELECT}
          onChange={(e) => onChange(`${e.target.value}-${month}`)}
        >
          {years.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}

/**
 * The CCMA configuration card above the clients (design/ccma/01-configuracion-arriba.html):
 * period with quick choices and «X meses de 48», outputs, and the fecha de cálculo note. The
 * period issues come from the server (the operation's validateCcmaPeriod); `check` is null
 * while it has not answered for the current months.
 */
export function CcmaSetup({
  config,
  today,
  value,
  check,
  onChange,
}: {
  config: CcmaLauncherConfig;
  today: string;
  value: CcmaSetupValue;
  check: { issues: string[]; months: number } | null;
  onChange: (value: CcmaSetupValue) => void;
}) {
  const firstYear = Number(config.minPeriod.slice(0, 4));
  const lastYear = Number(today.slice(0, 4));
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => lastYear - i);
  const periodError = check?.issues[0] ?? null;
  const noOutputs = value.outputs.length === 0;

  function toggleOutput(output: CcmaOutputChoice, on: boolean) {
    const next = on ? [...value.outputs, output] : value.outputs.filter((o) => o !== output);
    // Always in the same order: Excel, then PDF.
    onChange({ ...value, outputs: (["xlsx", "pdf"] as const).filter((o) => next.includes(o)) });
  }

  return (
    <section
      aria-label="Período y salida"
      className="mt-6 flex flex-col gap-4 rounded-[10px] border border-border bg-card p-4"
    >
      <fieldset className="min-w-0 border-0 p-0">
        <legend className="mb-3 text-sm font-semibold">
          Período <InfoPopover>Hasta 48 meses por gestión, desde 04/2000.</InfoPopover>
        </legend>
        <fieldset className="mb-3 flex min-w-0 flex-wrap gap-2 border-0 p-0">
          <legend className="sr-only">Atajos de período</legend>
          {config.presets.map((preset) => (
            <Button
              key={preset.id}
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={
                preset.periodFrom === value.periodFrom && preset.periodTo === value.periodTo
              }
              className={PRESSED}
              onClick={() =>
                onChange({ ...value, periodFrom: preset.periodFrom, periodTo: preset.periodTo })
              }
            >
              {preset.label}
            </Button>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
          <MonthField
            id="from"
            label="Desde"
            value={value.periodFrom}
            years={years}
            invalid={periodError !== null}
            onChange={(periodFrom) => onChange({ ...value, periodFrom })}
          />
          <span aria-hidden="true" className="pb-2 text-muted-foreground">
            →
          </span>
          <MonthField
            id="to"
            label="Hasta"
            value={value.periodTo}
            years={years}
            invalid={periodError !== null}
            onChange={(periodTo) => onChange({ ...value, periodTo })}
          />
          <span aria-live="polite" className="pb-2 text-sm text-muted-foreground">
            {check && !periodError ? (
              <>
                <b className="font-semibold text-foreground tabular-nums">{check.months}</b>{" "}
                {check.months === 1 ? "mes" : "meses"} de 48
              </>
            ) : null}
          </span>
        </div>
        <div id="per-err" role="alert" className="mt-1.5">
          {periodError ? (
            <p className="flex items-start gap-1.5 text-[13px] font-medium text-destructive">
              <CircleAlert className="mt-0.5 size-4 flex-none" aria-hidden="true" />
              <span>{periodError}</span>
            </p>
          ) : null}
        </div>
      </fieldset>

      <hr className="border-border" />

      <fieldset className="min-w-0 border-0 p-0">
        <legend className="mb-3 text-sm font-semibold">Qué querés obtener</legend>
        <div className="grid gap-3 md:grid-cols-2">
          {OUTPUT_OPTIONS.map((option) => (
            <label
              key={option.value}
              htmlFor={`out-${option.value}`}
              aria-label={CCMA_OUTPUT_LABELS[option.value]}
              className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-border-strong bg-card px-3.5 py-2.5 has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
            >
              <input
                id={`out-${option.value}`}
                type="checkbox"
                value={option.value}
                checked={value.outputs.includes(option.value)}
                aria-describedby={
                  [option.hint ? `out-${option.value}-d` : null, noOutputs ? "out-err" : null]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
                onChange={(e) => toggleOutput(option.value, e.target.checked)}
                className={cn(checkboxClass, "mt-0.5")}
              />
              <span className="flex flex-col">
                <span>
                  <b className="font-semibold">{CCMA_OUTPUT_LABELS[option.value]}</b>
                  {option.info ? (
                    <>
                      {" "}
                      <InfoPopover>{option.info}</InfoPopover>
                    </>
                  ) : null}
                </span>
                {option.hint ? (
                  <span id={`out-${option.value}-d`} className="text-[13px] text-muted-foreground">
                    {option.hint}
                  </span>
                ) : null}
              </span>
            </label>
          ))}
        </div>
        <div id="out-err" role="alert" className="mt-1.5">
          {noOutputs ? (
            <p className="flex items-start gap-1.5 text-[13px] font-medium text-destructive">
              <CircleAlert className="mt-0.5 size-4 flex-none" aria-hidden="true" />
              <span>{config.noOutputs}</span>
            </p>
          ) : null}
        </div>
      </fieldset>

      <p className="flex items-start gap-1.5 text-[13px] text-muted-foreground">
        <Clock className="mt-0.5 size-4 flex-none" aria-hidden="true" />
        <span>
          La deuda se calcula al día en que corre la gestión: los intereses cambian día a día.
        </span>
      </p>
    </section>
  );
}
