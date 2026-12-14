"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogIcon,
  AlertDialogTitle,
} from "@gestion-arca/ui/components/alert-dialog";
import { Badge } from "@gestion-arca/ui/components/badge";
import { Button, buttonVariants } from "@gestion-arca/ui/components/button";
import {
  CircleAlert,
  CircleX,
  Clock,
  History,
  Info,
  LayoutGrid,
  Lock,
  Search,
  ShieldCheck,
  Users,
} from "@gestion-arca/ui/components/icons";
import { Input } from "@gestion-arca/ui/components/input";
import { Play } from "@gestion-arca/ui/components/sidebar";
import { cn } from "@gestion-arca/ui/lib/utils";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import {
  checkCcmaPeriodAction,
  checkGestionPeriodAction,
  launchGestionAction,
} from "@/app/(app)/gestiones/actions";
import { Breadcrumb } from "@/components/breadcrumb";
import { CcmaSetup, type CcmaLauncherConfig, type CcmaSetupValue } from "@/components/ccma-setup";
import { ConstanciaStatus, MonotributistaPill } from "@/components/constancia-status";
import { ChevronRightIcon, CircleCheckIcon, FileIcon, SheetIcon } from "@/components/gestion-icons";
import { formatDate } from "@/lib/client-labels";
import { CREDENTIAL_STATUS_LABELS } from "@/lib/credential-status";
import { formatCuit } from "@/lib/cuit";
import {
  BLOCK_MESSAGES,
  blockReason,
  estimateSeconds,
  formatEstimate,
  kindsFor,
  MIS_COMPROBANTES_SERVICE,
  selectAllRunnable,
  setClientSelected,
  setPersonSelected,
  summarizeSelection,
  type KindChoice,
  type Selection,
} from "@/lib/gestion-form";
import { inclusiveDays, periodPresets, yesterdayOf } from "@/lib/gestion-presets";
import {
  CCMA_OPERATION_ID,
  CCMA_SERVICE,
  ccmaMonthsText,
  ccmaOutputsLabel,
  ccmaPeriodText,
  CONSTANCIA_OPERATION_ID,
  DATOS_REGISTRALES_OPERATION_ID,
  estimateConstanciaSeconds,
  estimateDatosRegistralesSeconds,
  isoToDisplay,
  isRegistralOperation,
  kindsLabel,
  worstConstancia,
  type LauncherClient,
  type LauncherPerson,
} from "@/lib/gestion-states";
import { serviceDisplayTitle, serviceMetaFor } from "@/lib/services-catalog";

export interface GestionOperation {
  id: string;
  label: string;
  description: string;
}

type ListFilter = "all" | "need" | "relations" | "off";

const REGISTRAL_SERVICE = "Sistema registral";

const KIND_OPTIONS: { value: KindChoice; title: string; hint: string }[] = [
  { value: "emitidos", title: "Emitidos", hint: "Los que emitió el cliente" },
  { value: "recibidos", title: "Recibidos", hint: "Los que le emitieron a él" },
  { value: "ambos", title: "Ambos", hint: "Un archivo de cada tipo, en la misma entrada a ARCA" },
];

const PILL =
  "inline-flex items-center rounded-full border border-border-strong bg-secondary px-2 py-px text-xs font-semibold whitespace-nowrap text-muted-foreground";
const INLINE_LINK = "font-medium text-primary underline-offset-2 hover:underline";
const PRESSED = "aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:font-semibold";

function hasRelations(c: LauncherClient): boolean {
  return c.hasRelations || c.persons.length > 1;
}

/** A client's constancia is its worst person's (only the persons it can run on count). */
function clientConstancia(c: LauncherClient) {
  return worstConstancia(c.persons.filter((p) => p.registral).map((p) => p.constancia));
}

function needsConstancia(c: LauncherClient): boolean {
  const worst = clientConstancia(c);
  return worst !== null && worst.status !== "ok";
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function digits(value: string): string {
  return value.replace(/\D/g, "");
}

const checkboxClass = "size-[18px] flex-none accent-primary";

/** Dedicated service configuration and launcher (/servicios/[slug]). */
export function GestionLauncher({
  clients: allClients,
  operation,
  today,
  ccma: ccmaConfig,
}: {
  clients: LauncherClient[];
  operation: GestionOperation;
  today: string;
  /** CCMA only: the operation's quick choices and copy (design/ccma/01). */
  ccma?: CcmaLauncherConfig;
}) {
  const presets = React.useMemo(() => periodPresets(today), [today]);
  const initial = presets[0]!;
  const operationId = operation.id;
  const displayTitle = serviceDisplayTitle(operation.id, operation.label);
  const serviceMeta = serviceMetaFor(operation.id);
  // Constancia-only parts: the Constancia column and filter, the Monotributista pill, vigencia.
  const isConstancia = operationId === CONSTANCIA_OPERATION_ID;
  const isDatosRegistrales = operationId === DATOS_REGISTRALES_OPERATION_ID;
  // Shared by the Sistema registral operations: persons with "Sistema registral", no period.
  const isRegistral = isRegistralOperation(operationId);
  // CCMA: its own period (months), outputs and persons (design/ccma/01).
  const isCcma = operationId === CCMA_OPERATION_ID && ccmaConfig !== undefined;
  // Operations with their own setup skip the Mis Comprobantes period and its check.
  const ownPeriod = isRegistral || isCcma;
  // The service each operation needs decides which persons can be chosen.
  const clients = React.useMemo(
    () =>
      isRegistral || isCcma
        ? allClients.map((c) => ({
            ...c,
            persons: c.persons.map((p) => ({ ...p, hasService: isCcma ? p.ccma : p.registral })),
          }))
        : allClients,
    [allClients, isRegistral, isCcma],
  );
  const serviceName = isCcma
    ? CCMA_SERVICE
    : isRegistral
      ? REGISTRAL_SERVICE
      : MIS_COMPROBANTES_SERVICE;
  const firstCcmaPreset = ccmaConfig?.presets[0];
  const [ccmaSetup, setCcmaSetup] = React.useState<CcmaSetupValue>({
    periodFrom: firstCcmaPreset?.periodFrom ?? "",
    periodTo: firstCcmaPreset?.periodTo ?? "",
    outputs: ["xlsx"],
  });
  // What the server answered for one CCMA period (issues and month count).
  const [ccmaVerified, setCcmaVerified] = React.useState<{
    period: string;
    issues: string[];
    months: number;
  } | null>(null);
  const [kind, setKind] = React.useState<KindChoice>("ambos");
  const [from, setFrom] = React.useState(initial.from);
  const [to, setTo] = React.useState(initial.to);
  // What the server answered for one pair of dates (the presets are valid by construction).
  const [verified, setVerified] = React.useState<{ period: string; issues: string[] }>({
    period: `${initial.from}|${initial.to}`,
    issues: [],
  });
  const [selection, setSelection] = React.useState<Selection>({});
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<ListFilter>("all");
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [launched, setLaunched] = React.useState<{
    runId: string;
    estimate: string;
    jobs: number;
    preview: { id: string; name: string; cuit: string; via: string | null }[];
  } | null>(null);

  const periodId = `${from}|${to}`;
  React.useEffect(() => {
    if (ownPeriod || !from || !to) return;
    let cancelled = false;
    void checkGestionPeriodAction({ dateFrom: from, dateTo: to }).then((result) => {
      if (!cancelled) {
        setVerified({ period: periodId, issues: result.ok ? result.issues : [result.error] });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [from, to, periodId, ownPeriod]);

  const ccmaPeriodId = `${ccmaSetup.periodFrom}|${ccmaSetup.periodTo}`;
  React.useEffect(() => {
    if (!isCcma) return;
    let cancelled = false;
    const [periodFrom, periodTo] = ccmaPeriodId.split("|");
    void checkCcmaPeriodAction({ periodFrom, periodTo }).then((result) => {
      if (cancelled) return;
      setCcmaVerified(
        result.ok
          ? {
              period: ccmaPeriodId,
              issues: result.issues.map((issue) => issue.message),
              months: result.months,
            }
          : { period: ccmaPeriodId, issues: [result.error], months: 0 },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [isCcma, ccmaPeriodId]);
  // null while the server has not answered for the current months.
  const ccmaCheck =
    isCcma && ccmaVerified?.period === ccmaPeriodId
      ? { issues: ccmaVerified.issues, months: ccmaVerified.months }
      : null;
  const ccmaReady =
    ccmaCheck !== null && ccmaCheck.issues.length === 0 && ccmaSetup.outputs.length > 0;
  const ccmaPeriodSummary =
    ccmaCheck && ccmaCheck.issues.length === 0
      ? `${ccmaPeriodText(ccmaSetup.periodFrom, ccmaSetup.periodTo)} (${ccmaMonthsText(ccmaCheck.months)})`
      : "—";

  // null while the server has not answered for the current dates. Sistema registral has no period.
  const issues: string[] | null = ownPeriod
    ? []
    : !from || !to
      ? ["Completá las dos fechas."]
      : verified.period === periodId
        ? verified.issues
        : null;
  const periodInvalid = issues !== null && issues.length > 0;
  const days = inclusiveDays(from, to);

  const runnable = clients.filter((c) => blockReason(c) === null);
  const counts = summarizeSelection(selection);
  const kinds = kindsFor(kind);
  const estimateInput = { clients: counts.clients, persons: counts.persons, kinds: kinds.length };
  // CCMA: one calculation per person, like Datos registrales' one PDF per person.
  const estimate = isConstancia
    ? estimateConstanciaSeconds(estimateInput)
    : isDatosRegistrales || isCcma
      ? estimateDatosRegistralesSeconds(estimateInput)
      : estimateSeconds(estimateInput);
  // kinds: 2 skips the "menos de 1 minuto" shortcut, which is for one download of one kind.
  const estimateText = estimate
    ? formatEstimate(estimate, ownPeriod ? { ...estimateInput, kinds: 2 } : estimateInput)
    : null;
  const blocker = isCcma
    ? counts.clients === 0
      ? "Elegí al menos un cliente."
      : ccmaReady
        ? null
        : "Revisá el período o la salida."
    : (issues?.[0] ?? (counts.clients === 0 ? "Elegí al menos un cliente." : null));
  const canLaunch =
    issues !== null &&
    issues.length === 0 &&
    counts.clients > 0 &&
    !pending &&
    (!isCcma || ccmaReady);

  const visible = clients.filter((c) => {
    const q = query.trim().toLowerCase();
    const matches = !q || c.name.toLowerCase().includes(q) || c.cuit.includes(digits(q));
    if (!matches) return false;
    if (filter === "need") return blockReason(c) === null && needsConstancia(c);
    if (filter === "relations") return hasRelations(c);
    if (filter === "off") return blockReason(c) !== null;
    return true;
  });
  const filterCounts: Record<ListFilter, number> = {
    all: clients.length,
    need: clients.filter((c) => blockReason(c) === null && needsConstancia(c)).length,
    relations: clients.filter(hasRelations).length,
    off: clients.length - runnable.length,
  };

  const allBox = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (allBox.current) {
      allBox.current.indeterminate = counts.clients > 0 && counts.clients < runnable.length;
    }
  }, [counts.clients, runnable.length]);

  function previewJobs() {
    return clients.flatMap((client) =>
      (selection[client.id] ?? []).map((cuit) => {
        const person = client.persons.find((p) => p.cuit === cuit);
        return {
          id: `${client.id}:${cuit}`,
          name: person?.name ?? formatCuit(cuit),
          cuit: formatCuit(cuit),
          via: person?.own === false ? client.name : null,
        };
      }),
    );
  }

  function launch() {
    startTransition(async () => {
      const targets = Object.entries(selection).map(([clientId, cuits]) => ({ clientId, cuits }));
      const result = await launchGestionAction(
        isCcma
          ? { operation: operationId, ...ccmaSetup, targets }
          : isRegistral
            ? { operation: operationId, targets }
            : { operation: operationId, kinds, dateFrom: from, dateTo: to, targets },
      );
      setConfirmOpen(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.notQueued > 0) {
        toast.warning(
          `${plural(result.notQueued, "trabajo no se pudo poner", "trabajos no se pudieron poner")} en la cola. Podés reintentarlos desde la gestión.`,
        );
      }
      setLaunched({
        runId: result.runId,
        estimate: estimateText ?? "",
        jobs: result.jobs,
        preview: previewJobs().slice(0, 4),
      });
      setSelection({});
    });
  }

  return (
    <div className="mx-auto flex max-w-[1140px] flex-col">
      <Breadcrumb items={[{ label: "Servicios", href: "/servicios" }, { label: displayTitle }]} />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="mt-0.5 grid size-11 flex-none place-items-center rounded-lg bg-accent text-primary">
            {serviceMeta.icon === "sheet" ? (
              <SheetIcon className="size-5" aria-hidden="true" />
            ) : serviceMeta.icon === "file" ? (
              <FileIcon className="size-5" aria-hidden="true" />
            ) : (
              <LayoutGrid className="size-5" aria-hidden="true" />
            )}
          </span>
          <div>
            <h1 className="text-[30px] leading-tight font-semibold">{displayTitle}</h1>
            <p className="mt-1 max-w-[64ch] text-muted-foreground">
              {isCcma ? "Cuenta corriente de monotributistas y autónomos. " : null}
              {operation.description}
            </p>
          </div>
        </div>
        <Link
          href={`/gestiones?servicio=${operation.id}`}
          className={buttonVariants({ variant: "outline" })}
        >
          <History aria-hidden="true" />
          Historial de este servicio
        </Link>
      </header>

      {isConstancia ? (
        <div className="mt-6">
          <ConstanciaExplanation />
        </div>
      ) : isDatosRegistrales ? (
        <div className="mt-6">
          <DatosRegistralesExplanation />
        </div>
      ) : isCcma && ccmaConfig ? (
        <CcmaSetup
          config={ccmaConfig}
          today={today}
          value={ccmaSetup}
          check={ccmaCheck}
          onChange={setCcmaSetup}
        />
      ) : (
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
                    aria-label={`${option.title}: ${option.hint}`}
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
                      <span className="text-[13px] text-muted-foreground">{option.hint}</span>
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
                  ? `${plural(days, "día", "días")} · ${isoToDisplay(from)} al ${isoToDisplay(to)}. `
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
      )}

      <section aria-labelledby="t-cl" className="mt-6 rounded-[10px] border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5">
          <h2 id="t-cl" className="text-lg font-semibold">
            Clientes
          </h2>
          <span className="text-[13px] text-muted-foreground">
            {plural(counts.clients, "cliente elegido", "clientes elegidos")} de {runnable.length}{" "}
            disponibles
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-border px-4 py-3">
          <div className="relative min-w-[220px] flex-1">
            <label htmlFor="q" className="sr-only">
              Buscar cliente
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="q"
              type="search"
              placeholder="Buscar por nombre o CUIT"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <fieldset className="flex min-w-0 flex-wrap gap-2 border-0 p-0">
            <legend className="sr-only">Filtro</legend>
            {(
              [
                ["all", "Todos"],
                ...(isConstancia ? ([["need", "Sin constancia vigente"]] as const) : []),
                ["relations", "Con relaciones"],
                ["off", "No disponibles"],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                variant="outline"
                size="sm"
                aria-pressed={filter === value}
                className={PRESSED}
                onClick={() => setFilter(value)}
              >
                {label} <span className="tabular-nums">{filterCounts[value]}</span>
              </Button>
            ))}
          </fieldset>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={runnable.length === 0}
            onClick={() => setSelection((current) => selectAllRunnable(current, clients))}
          >
            Elegir los {runnable.length} activos con clave
          </Button>
        </div>

        {clients.length === 0 ? (
          <div className="px-5 py-10 text-center text-muted-foreground">
            <b className="mb-1 block text-foreground">Todavía no cargaste clientes</b>
            Cargá el primero para poder incluirlo en una gestión.{" "}
            <Link href="/clientes/nuevo" className={INLINE_LINK}>
              Nuevo cliente
            </Link>
          </div>
        ) : visible.length === 0 ? (
          <output className="block px-5 py-8 text-center text-muted-foreground">
            <b className="mb-1 block text-foreground">No hay clientes que coincidan</b>
            Probá con otra parte del nombre o cambiá el filtro.
          </output>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <caption className="sr-only">Clientes disponibles para la gestión</caption>
              <thead>
                <tr className="bg-secondary text-left text-xs tracking-wider text-muted-foreground uppercase">
                  <th scope="col" className="w-11 border-b border-border py-2.5 pr-0 pl-3.5">
                    <input
                      ref={allBox}
                      type="checkbox"
                      className={checkboxClass}
                      aria-label="Seleccionar todos los clientes activos con clave"
                      checked={runnable.length > 0 && counts.clients === runnable.length}
                      onChange={(e) =>
                        setSelection(e.target.checked ? selectAllRunnable({}, clients) : {})
                      }
                    />
                  </th>
                  <th scope="col" className="border-b border-border px-3.5 py-2.5 font-semibold">
                    Cliente
                  </th>
                  <th scope="col" className="border-b border-border px-3.5 py-2.5 font-semibold">
                    Clave fiscal
                  </th>
                  <th scope="col" className="border-b border-border px-3.5 py-2.5 font-semibold">
                    Personas
                  </th>
                  {isConstancia ? (
                    <th scope="col" className="border-b border-border px-3.5 py-2.5 font-semibold">
                      Constancia
                    </th>
                  ) : null}
                  <th scope="col" className="w-[52px] border-b border-border px-3.5 py-2.5">
                    <span className="sr-only">Ver personas</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((client) => (
                  <ClientRows
                    key={client.id}
                    client={client}
                    constancia={isConstancia}
                    serviceName={serviceName}
                    selected={selection[client.id]}
                    open={expanded[client.id]}
                    onToggleClient={(on) => {
                      setSelection((current) => setClientSelected(current, client, on));
                      if (on) setExpanded((current) => ({ ...current, [client.id]: true }));
                    }}
                    onTogglePerson={(cuit, on) =>
                      setSelection((current) => setPersonSelected(current, client, cuit, on))
                    }
                    onToggleOpen={(open) =>
                      setExpanded((current) => ({ ...current, [client.id]: open }))
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section
        aria-label="Resumen de la gestión"
        className="sticky -bottom-8 z-10 mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border bg-card py-3.5"
      >
        <span>
          <b className="font-semibold tabular-nums">{counts.clients}</b>{" "}
          {counts.clients === 1 ? "cliente" : "clientes"}
        </span>
        <span>
          <b className="font-semibold tabular-nums">{counts.persons}</b>{" "}
          {counts.persons === 1 ? "persona" : "personas"} ={" "}
          {plural(counts.persons, "trabajo", "trabajos")}
        </span>
        {isCcma ? (
          <>
            <span className="tabular-nums">{ccmaPeriodSummary}</span>
            <span>{ccmaOutputsLabel(ccmaSetup.outputs)}</span>
          </>
        ) : (
          <span>
            {isConstancia
              ? "Constancia de inscripción"
              : isDatosRegistrales
                ? "Datos registrales"
                : kindsLabel(kinds)}
          </span>
        )}
        {!ownPeriod && issues !== null && issues.length === 0 ? (
          <span className="tabular-nums">
            {isoToDisplay(from)} al {isoToDisplay(to)}
          </span>
        ) : null}
        {estimateText ? <span>Tarda {estimateText}</span> : null}
        {blocker ? (
          <span className="flex items-center gap-1.5 text-sm font-medium text-destructive">
            <CircleAlert className="size-4" aria-hidden="true" />
            {blocker}
          </span>
        ) : null}
        <span className="flex-1" />
        <Link href="/servicios" className={buttonVariants({ variant: "ghost" })}>
          Volver a Servicios
        </Link>
        <Button type="button" size="lg" disabled={!canLaunch} onClick={() => setConfirmOpen(true)}>
          <Play aria-hidden="true" />
          Lanzar {displayTitle}
        </Button>
      </section>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="w-[560px]">
          <AlertDialogIcon className="bg-accent text-primary">
            <ShieldCheck aria-hidden="true" />
          </AlertDialogIcon>
          <AlertDialogTitle>¿Lanzar {displayTitle}?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-3.5">
              <p>
                Vamos a <b>entrar a ARCA con la clave fiscal de cada cliente</b> elegido para{" "}
                {isConstancia
                  ? "imprimir sus constancias de inscripción."
                  : isDatosRegistrales
                    ? "exportar sus Datos registrales."
                    : isCcma
                      ? "calcular su deuda en el CCMA."
                      : "descargar sus comprobantes."}
              </p>
              <ul className="rounded-lg border border-border bg-secondary px-3.5 py-1">
                {[
                  ["Servicio", displayTitle],
                  ...(isConstancia
                    ? [
                        [
                          "Qué obtenés",
                          "1 PDF por persona; 2 si ARCA también ofrece la de Opción - Monotributo",
                        ],
                      ]
                    : isDatosRegistrales
                      ? [
                          ["Qué obtenés", "1 PDF por persona, tal cual lo exporta ARCA"],
                          ["Se guarda", "183 días desde la descarga"],
                        ]
                      : isCcma
                        ? [
                            ["Período", ccmaPeriodSummary],
                            ["Fecha de cálculo", "El día en que corre cada trabajo"],
                            ["Qué obtenés por persona", ccmaOutputsLabel(ccmaSetup.outputs)],
                            ["Se guarda", "183 días desde la descarga"],
                          ]
                        : [
                            ["Tipo", kindsLabel(kinds)],
                            [
                              "Período",
                              days === null
                                ? "—"
                                : `${isoToDisplay(from)} al ${isoToDisplay(to)} (${plural(days, "día", "días")})`,
                            ],
                          ]),
                  ["Clientes", String(counts.clients)],
                  ["Personas", String(counts.persons)],
                  ["Trabajos", `${counts.persons} (uno por persona)`],
                  ["Duración estimada", estimateText ?? "—"],
                ].map(([label, value]) => (
                  <li
                    key={label}
                    className="flex justify-between gap-4 border-b border-border py-2 text-sm last:border-b-0"
                  >
                    <span className="text-muted-foreground">{label}</span>
                    <b className="text-right font-semibold text-foreground">{value}</b>
                  </li>
                ))}
              </ul>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                <li>
                  <b>Entramos de a un cliente por vez,</b> con una pausa de 45 a 120 segundos entre
                  ingresos para no saturar a ARCA.
                </li>
                {isConstancia ? (
                  <li>
                    <b>ARCA valida si alguien es monotributista:</b> si lo confirma, bajamos la de
                    Opción - Monotributo y también la de Inscripción cuando ARCA la ofrece; si no,
                    solo la de Inscripción. Si lo marcado no coincide con ARCA, te avisamos en la
                    gestión.
                  </li>
                ) : null}
                <li>Las claves se usan solo para entrar y nunca se muestran.</li>
                <li>
                  Podés cerrar esta pantalla: la gestión sigue en segundo plano y la ves en
                  Gestiones.
                </li>
              </ul>
            </div>
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                // Keep the dialog open until the action answers.
                event.preventDefault();
                launch();
              }}
            >
              <Play aria-hidden="true" />
              {pending ? "Lanzando…" : "Lanzar gestión"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={launched !== null} onOpenChange={(open) => !open && setLaunched(null)}>
        <AlertDialogContent className="w-[560px]">
          <AlertDialogIcon className="bg-status-success-bg text-status-success">
            <CircleCheckIcon className="size-5" />
          </AlertDialogIcon>
          <AlertDialogTitle>Gestión lanzada</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-3.5">
              <p>
                Esto no es instantáneo: va a tardar <b>{launched?.estimate}</b>. Podés cerrar esta
                pantalla y volver cuando quieras.
              </p>
              <ul className="rounded-[10px] border border-border bg-card">
                {launched?.preview.map((job) => (
                  <li
                    key={job.id}
                    className="flex flex-wrap items-center gap-3 border-b border-border px-3.5 py-2.5 last:border-b-0"
                  >
                    <span className="min-w-[180px] flex-1">
                      <b className="block text-foreground">{job.name}</b>
                      <small className="block text-[13px] text-muted-foreground">
                        <span className="font-mono tabular-nums">{job.cuit}</span>
                        {job.via ? ` · representado por ${job.via}` : ""}
                      </small>
                    </span>
                    <Badge variant="queued">
                      <Clock aria-hidden="true" />
                      En cola
                    </Badge>
                  </li>
                ))}
                {launched && launched.jobs > launched.preview.length ? (
                  <li className="px-3.5 py-2.5 text-[13px]">
                    y {launched.jobs - launched.preview.length} más en cola
                  </li>
                ) : null}
              </ul>
            </div>
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cerrar</AlertDialogCancel>
            {launched ? (
              <Link href={`/gestiones/${launched.runId}`} className={buttonVariants({})}>
                Ver la gestión
              </Link>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function KeyBadge({ client }: { client: LauncherClient }) {
  if (!client.active) return <span className={PILL}>Inactivo</span>;
  if (!client.hasCredential) {
    return (
      <Badge variant="queued">
        <Clock aria-hidden="true" />
        Sin clave
      </Badge>
    );
  }
  if (client.credentialStatus === "rejected") {
    return (
      <Badge variant="failed">
        <CircleX aria-hidden="true" />
        Clave rechazada
      </Badge>
    );
  }
  if (client.credentialStatus === "saved") {
    return (
      <Badge variant="success">
        <CircleCheckIcon aria-hidden="true" />
        Clave aceptada
      </Badge>
    );
  }
  return (
    <Badge variant="queued">
      <Clock aria-hidden="true" />
      {CREDENTIAL_STATUS_LABELS.untested}
    </Badge>
  );
}

function personsSummary(
  client: LauncherClient,
  selected: string[] | undefined,
  neverRead: boolean,
) {
  if (selected === undefined) {
    if (client.persons.length > 1) {
      return plural(client.persons.length - 1, "persona representada", "personas representadas");
    }
    return neverRead ? "Relaciones sin sincronizar" : "Solo su persona";
  }
  return client.persons.length === 1
    ? "Solo su persona"
    : `${selected.length} de ${client.persons.length} personas`;
}

function ClientRows({
  client,
  constancia,
  serviceName,
  selected,
  open: openState,
  onToggleClient,
  onTogglePerson,
  onToggleOpen,
}: {
  client: LauncherClient;
  constancia: boolean;
  serviceName: string;
  selected: string[] | undefined;
  open: boolean | undefined;
  onToggleClient: (on: boolean) => void;
  onTogglePerson: (cuit: string, on: boolean) => void;
  onToggleOpen: (open: boolean) => void;
}) {
  const reason = blockReason(client);
  const off = reason !== null;
  const on = selected !== undefined;
  const neverRead = client.hasRelations && client.relationsSyncedAt === null;
  const canExpand = !off && (client.persons.length > 1 || neverRead);
  const open = on && openState !== false && canExpand;
  const idBase = `c-${client.id}`;
  const readOn = client.relationsSyncedAt ? formatDate(new Date(client.relationsSyncedAt)) : null;
  const ownPerson = client.persons.find((p) => p.own);
  const worst = constancia && !off ? clientConstancia(client) : null;

  return (
    <>
      <tr
        className={cn("border-b border-border align-top", on && "bg-accent", off && "bg-secondary")}
      >
        <td className="w-11 py-2.5 pr-0 pl-3.5">
          <input
            id={idBase}
            type="checkbox"
            className={checkboxClass}
            checked={on}
            disabled={off}
            aria-labelledby={`${idBase}-n`}
            aria-describedby={off ? `${idBase}-w` : undefined}
            onChange={(e) => onToggleClient(e.target.checked)}
          />
        </td>
        <td className="px-3.5 py-2.5">
          <span
            id={`${idBase}-n`}
            className={cn("block font-semibold", off && "font-medium text-muted-foreground")}
          >
            {client.name}
          </span>
          <span className="font-mono text-sm tabular-nums">{formatCuit(client.cuit)}</span>
          {constancia && ownPerson?.monotributista ? (
            <span className="ml-2">
              <MonotributistaPill why={ownPerson.monotributistaWhy} />
            </span>
          ) : null}
          {reason ? (
            <p
              id={`${idBase}-w`}
              className="mt-1 flex items-start gap-1.5 text-[13px] font-medium text-destructive"
            >
              {reason === "inactive" ? (
                <Lock className="mt-0.5 size-[15px] flex-none" aria-hidden="true" />
              ) : (
                <CircleX className="mt-0.5 size-[15px] flex-none" aria-hidden="true" />
              )}
              <span>{BLOCK_MESSAGES[reason]}</span>
            </p>
          ) : null}
        </td>
        <td className="px-3.5 py-2.5">
          <KeyBadge client={client} />
        </td>
        <td className="px-3.5 py-2.5">
          <div className="flex flex-col gap-0.5">
            <span>{off ? "—" : personsSummary(client, selected, neverRead)}</span>
            {!off && neverRead ? (
              <small className="text-[13px] text-muted-foreground">
                Relaciones sin sincronizar
              </small>
            ) : null}
            {!off && readOn ? (
              <small className="text-[13px] text-muted-foreground">Leídas el {readOn}</small>
            ) : null}
          </div>
        </td>
        {constancia ? (
          <td className="px-3.5 py-2.5">
            {worst ? (
              <ConstanciaStatus
                constancia={worst}
                note={
                  client.persons.filter((p) => p.registral).length > 1
                    ? "La peor de sus personas"
                    : undefined
                }
              />
            ) : (
              "—"
            )}
          </td>
        ) : null}
        <td className="w-[52px] px-3.5 py-2.5 text-right">
          {canExpand ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={`sub-${client.id}`}
              aria-label={`Personas de ${client.name}`}
              onClick={() => onToggleOpen(!open)}
              className="inline-grid size-[34px] place-items-center rounded-md border border-border-strong bg-card text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <ChevronRightIcon
                className={cn(
                  "size-4 transition-transform motion-reduce:transition-none",
                  open && "rotate-90",
                )}
              />
            </button>
          ) : null}
        </td>
      </tr>
      {open ? (
        <tr id={`sub-${client.id}`} className="border-b border-border bg-card">
          <td colSpan={constancia ? 6 : 5} className="p-0">
            <div className="ml-[58px] border-l-2 border-primary">
              {client.persons.length > 1 ? (
                <ul aria-label={`Personas de ${client.name}`}>
                  {client.persons.map((person, index) => (
                    <PersonRow
                      key={person.cuit}
                      clientId={client.id}
                      person={person}
                      constancia={constancia}
                      serviceName={serviceName}
                      first={index === 0}
                      checked={selected?.includes(person.cuit) ?? false}
                      onChange={(value) => onTogglePerson(person.cuit, value)}
                    />
                  ))}
                </ul>
              ) : null}
              {neverRead ? (
                <p className="m-3.5 flex items-start gap-1.5 rounded-md bg-accent px-2.5 py-2 text-[13px]">
                  <Info className="mt-0.5 size-4 flex-none" aria-hidden="true" />
                  <span>
                    Marcaste que representa a otras personas, pero todavía no leímos sus relaciones
                    de ARCA. Por ahora solo podés elegir su persona.{" "}
                    <Link href={`/clientes/${client.id}`} className={INLINE_LINK}>
                      Sincronizalas desde su ficha
                    </Link>
                    .
                  </span>
                </p>
              ) : readOn ? (
                <p className="mx-3.5 mt-2 mb-3 text-[13px] text-muted-foreground">
                  Relaciones leídas de ARCA el {readOn}. Si cambiaron, actualizalas desde su{" "}
                  <Link href={`/clientes/${client.id}`} className={INLINE_LINK}>
                    ficha
                  </Link>
                  .
                </p>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function PersonRow({
  clientId,
  person,
  constancia,
  serviceName,
  first,
  checked,
  onChange,
}: {
  clientId: string;
  person: LauncherPerson;
  constancia: boolean;
  serviceName: string;
  first: boolean;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = `p-${clientId}-${person.cuit}`;
  const off = !person.hasService;
  return (
    <li
      className={cn(
        "grid items-start gap-x-3 gap-y-1 px-3.5 py-2.5",
        constancia ? "grid-cols-[18px_1fr_auto]" : "grid-cols-[18px_1fr]",
        !first && "border-t border-border",
      )}
    >
      <input
        id={id}
        type="checkbox"
        className={checkboxClass}
        checked={checked}
        disabled={off}
        aria-describedby={off ? `${id}-w` : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
      <label
        htmlFor={id}
        className={cn(
          "flex flex-wrap items-center gap-x-2.5 gap-y-1",
          off ? "cursor-not-allowed text-muted-foreground" : "cursor-pointer",
        )}
      >
        <span className={cn("font-semibold", off && "font-medium")}>{person.name}</span>
        <span className="font-mono text-sm tabular-nums">{formatCuit(person.cuit)}</span>
        <span className={PILL}>{person.own ? "Propia" : "Representada"}</span>
        {constancia ? <MonotributistaPill why={person.monotributistaWhy} /> : null}
      </label>
      {constancia && !off ? <ConstanciaStatus constancia={person.constancia} /> : null}
      {off ? (
        <p
          id={`${id}-w`}
          className="col-span-2 col-start-2 flex items-start gap-1.5 text-[13px] text-muted-foreground"
        >
          <Lock className="mt-0.5 size-[15px] flex-none" aria-hidden="true" />
          No tiene el servicio “{serviceName}” delegado en ARCA, por eso no se puede elegir.
        </p>
      ) : null}
    </li>
  );
}

const CONSTANCIA_NOTES: { Icon: typeof Info; text: string }[] = [
  {
    Icon: Clock,
    text: "Sin período ni tipo: ARCA la emite con los datos de hoy. Te avisamos antes de que venza.",
  },
  {
    Icon: Info,
    text: "Solo se ofrecen las personas que tienen el servicio “Sistema registral” delegado en ARCA.",
  },
  {
    Icon: Users,
    text: "«Monotributista» sale de la marca en la ficha del cliente o de una constancia anterior; en las personas representadas, solo de una constancia anterior.",
  },
];

/** What Datos registrales gets, instead of the tipo and period (design/datos-registrales/01). */
function DatosRegistralesExplanation() {
  return (
    <section
      aria-labelledby="t-op"
      className="flex flex-col gap-4 rounded-[10px] border border-border bg-card p-4"
    >
      <h2 id="t-op" className="text-sm font-semibold">
        Qué vas a obtener
      </h2>
      <ul className="flex flex-col gap-3.5">
        <li className="grid grid-cols-[36px_minmax(0,1fr)] items-start gap-3">
          <span className="grid size-9 place-items-center rounded-full bg-accent text-primary">
            <FileIcon className="size-[18px]" aria-hidden="true" />
          </span>
          <div>
            <b className="block font-semibold">
              Un PDF por persona: el reporte de Datos registrales
            </b>
            <span className="block text-sm text-muted-foreground">
              Tal cual lo exporta ARCA desde Sistema registral → Consulta → Datos registrales →
              Exportar. No lo editamos ni lo armamos de nuevo.
            </span>
          </div>
        </li>
        <li className="grid grid-cols-[36px_minmax(0,1fr)] items-start gap-3">
          <span className="grid size-9 place-items-center rounded-full bg-accent text-primary">
            <Clock className="size-[18px]" aria-hidden="true" />
          </span>
          <div>
            <b className="block font-semibold">Lo guardamos 183 días</b>
            <span className="block text-sm text-muted-foreground">
              Contados desde la descarga. Después el archivo se borra; la gestión y su resultado
              quedan en el historial.
            </span>
          </div>
        </li>
      </ul>
      <p className="flex items-start gap-1.5 rounded-md bg-accent px-2.5 py-2 text-[13px]">
        <Info className="mt-0.5 size-4 flex-none" aria-hidden="true" />
        <span>
          Sin período ni tipo: ARCA arma el reporte con los datos de hoy. Solo se ofrecen las
          personas que tienen el servicio “Sistema registral” delegado en ARCA.
        </span>
      </p>
      <p className="sr-only">
        Al elegir un cliente se eligen su persona y las representadas que tienen Sistema registral.
        Podés destildar personas desde la fila de cada cliente.
      </p>
    </section>
  );
}

/** What the constancia gets, instead of the tipo and period (design/constancia-inscripcion/01). */
function ConstanciaExplanation() {
  return (
    <section
      aria-labelledby="t-cons"
      className="flex flex-col gap-4 rounded-[10px] border border-border bg-card p-4"
    >
      <h2 id="t-cons" className="sr-only">
        Qué se descarga
      </h2>
      <ul className="flex flex-col gap-3.5">
        <li className="grid grid-cols-[36px_minmax(0,1fr)] items-start gap-3">
          <span className="grid size-9 place-items-center rounded-full bg-accent text-primary">
            <FileIcon className="size-[18px]" aria-hidden="true" />
          </span>
          <div>
            <b className="block font-semibold">Un PDF por persona: la Constancia de inscripción</b>
            <span className="block text-sm text-muted-foreground">
              El que ARCA imprime desde Sistema registral, sin cambios. Guardamos su vigencia y su
              verificador.
            </span>
          </div>
        </li>
        <li className="grid grid-cols-[36px_minmax(0,1fr)] items-start gap-3">
          <span className="grid size-9 place-items-center rounded-full bg-accent text-primary">
            <Users className="size-[18px]" aria-hidden="true" />
          </span>
          <div>
            <b className="block font-semibold">
              Monotributistas: también la de Opción, si ARCA lo confirma
            </b>
            <span className="block text-sm text-muted-foreground">
              ARCA tiene la última palabra. Si confirma al entrar que es monotributista, bajamos la
              de Opción - Monotributo y también la de Inscripción cuando ARCA la ofrece; si no, solo
              la de Inscripción. Si lo marcado no coincide con ARCA, te avisamos.
            </span>
            <span className="mt-1.5 flex flex-wrap gap-2">
              {[
                ["Inscripción", false],
                ["Opción - Monotributo", true],
              ].map(([label, dashed]) => (
                <span
                  key={String(label)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-card py-0.5 pr-2.5 pl-2 text-[13px] font-semibold",
                    dashed && "border-dashed",
                  )}
                >
                  <FileIcon className="size-3.5 text-primary" aria-hidden="true" />
                  {label}
                </span>
              ))}
            </span>
          </div>
        </li>
      </ul>
      {CONSTANCIA_NOTES.map(({ Icon, text }) => (
        <p
          key={text}
          className="flex items-start gap-1.5 rounded-md bg-accent px-2.5 py-2 text-[13px]"
        >
          <Icon className="mt-0.5 size-4 flex-none" aria-hidden="true" />
          <span>{text}</span>
        </p>
      ))}
    </section>
  );
}
