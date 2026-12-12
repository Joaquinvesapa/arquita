"use client";

import { Badge } from "@gestion-arca/ui/components/badge";
import { Button, buttonVariants } from "@gestion-arca/ui/components/button";
import { Clock, History, LayoutGrid, Search } from "@gestion-arca/ui/components/icons";
import { Input } from "@gestion-arca/ui/components/input";
import { cn } from "@gestion-arca/ui/lib/utils";
import Link from "next/link";
import * as React from "react";

import { OverallBadge, ProgressBar, progressTone } from "@/components/gestion-status";
import type { Kind } from "@/lib/gestion-form";
import {
  ccmaPeriodText,
  isoToDisplay,
  type OverallState,
  type RunProgress,
} from "@/lib/gestion-states";
import {
  countHistoryStatuses,
  filterGestionesHistory,
  historyDetail,
  type HistoryItemInput,
  type HistoryStatusFilter,
} from "@/lib/gestiones-history";
import { serviceDisplayTitle } from "@/lib/services-catalog";

export interface SerializedGestionItem {
  id: string;
  operationId: string;
  operationLabel: string;
  launchedAt: string;
  dateFrom: string;
  dateTo: string;
  kinds: Kind[];
  progress: RunProgress;
  state: OverallState;
  queued: boolean;
  clientsCount: number;
  searchText: string;
  ccma: HistoryItemInput["ccma"];
}

export interface ServiceOption {
  id: string;
  title: string;
}

const TH = "border-b border-border px-4 py-3 font-semibold whitespace-nowrap";
const PILL_PRESSED =
  "aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-foreground";

const STATUS_FILTERS: { id: HistoryStatusFilter; label: string }[] = [
  { id: "all", label: "Todas" },
  { id: "running", label: "En curso" },
  { id: "queued", label: "En cola" },
  { id: "completed", label: "Completadas" },
  { id: "failed", label: "Con errores" },
];

/**
 * Pure run history screen (design/servicios-y-gestiones/04-gestiones-historial.html):
 * search + service filter + status pills, dense run table, empty state pointing to /servicios.
 */
export function GestionesHistory({
  items,
  services,
  initialService = "all",
}: {
  items: SerializedGestionItem[];
  services: ServiceOption[];
  initialService?: string;
}) {
  const [query, setQuery] = React.useState("");
  const [service, setService] = React.useState(initialService);
  const [status, setStatus] = React.useState<HistoryStatusFilter>("all");

  const counts = React.useMemo(() => countHistoryStatuses(items), [items]);
  const visible = React.useMemo(
    () => filterGestionesHistory({ items, query, service, status }),
    [items, query, service, status],
  );
  const hasFilters = Boolean(query.trim() || service !== "all" || status !== "all");

  function resetFilters() {
    setQuery("");
    setService("all");
    setStatus("all");
  }

  return (
    <div className="flex flex-col">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] leading-tight font-semibold">Gestiones</h1>
          <p className="mt-1 max-w-[64ch] text-muted-foreground">
            Historial de corridas ejecutadas desde Servicios. Entramos a ARCA de a un cliente por
            vez.
          </p>
        </div>
        <Link href="/servicios" className={buttonVariants({ variant: "outline" })}>
          <LayoutGrid aria-hidden="true" />
          Ir a Servicios
        </Link>
      </header>

      {items.length === 0 ? (
        <div className="mt-6 flex flex-col items-center gap-2 rounded-[10px] border border-dashed border-border-strong bg-background px-6 py-12 text-center">
          <span className="mb-1 grid size-12 place-items-center rounded-full bg-accent text-primary">
            <History className="size-6" aria-hidden="true" />
          </span>
          <h2 className="text-[21px] font-semibold">Todavía no lanzaste ninguna gestión</h2>
          <p className="max-w-[50ch] text-muted-foreground">
            Elegí un servicio en el catálogo de <b className="text-foreground">Servicios</b>,
            configurá los clientes y lanzá tu primera corrida. Acá vas a poder seguir el avance y
            descargar los archivos listos.
          </p>
          <Link href="/servicios" className={buttonVariants({ size: "lg", className: "mt-2" })}>
            <LayoutGrid aria-hidden="true" />
            Explorar servicios
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <label htmlFor="gestiones-search" className="sr-only">
                Buscar corridas por servicio, cliente, CUIT o período
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="gestiones-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por servicio, cliente, CUIT o período…"
                autoComplete="off"
                className="h-[38px] bg-background pl-9"
              />
            </div>

            <label htmlFor="gestiones-service-filter" className="sr-only">
              Filtrar por servicio
            </label>
            <select
              id="gestiones-service-filter"
              value={service}
              onChange={(e) => setService(e.target.value)}
              className="h-[38px] cursor-pointer rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <option value="all">Todos los servicios</option>
              {services.map((svc) => (
                <option key={svc.id} value={svc.id}>
                  {svc.title}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="mt-3 flex min-w-0 flex-wrap gap-1.5 border-0 p-0">
            <legend className="sr-only">Filtrar por estado</legend>
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={status === f.id}
                onClick={() => setStatus(f.id)}
                className={cn(
                  "inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-border-strong px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  PILL_PRESSED,
                )}
              >
                <span>{f.label}</span>
                <span className="tabular-nums">{counts[f.id]}</span>
              </button>
            ))}
          </fieldset>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted-foreground">
            <output>
              Mostrando {visible.length} de {items.length}{" "}
              {items.length === 1 ? "corrida" : "corridas"} · Más recientes primero
            </output>
            {hasFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="cursor-pointer border-0 bg-transparent px-1 py-0.5 font-semibold text-primary underline underline-offset-2"
              >
                Limpiar filtros
              </button>
            ) : null}
          </div>

          {visible.length === 0 ? (
            <div className="mt-4 flex flex-col items-center gap-2.5 rounded-[10px] border border-dashed border-border-strong bg-background px-6 py-10 text-center">
              <h2 className="text-xl font-semibold">Sin corridas que coincidan</h2>
              <p className="max-w-[48ch] text-muted-foreground">
                Probá ajustando el filtro de servicio o estado, o limpiá la búsqueda para ver todo
                el historial.
              </p>
              <Button type="button" variant="outline" onClick={resetFilters}>
                Limpiar filtros
              </Button>
            </div>
          ) : (
            <div className="mt-2.5 overflow-x-auto rounded-[10px] border border-border">
              <table className="w-full border-collapse">
                <caption className="sr-only">Historial de corridas lanzadas</caption>
                <thead>
                  <tr className="bg-secondary text-left text-xs tracking-wider text-muted-foreground uppercase">
                    <th scope="col" className={TH}>
                      Servicio
                    </th>
                    <th scope="col" className={TH}>
                      Lanzada
                    </th>
                    <th scope="col" className={TH}>
                      Alcance / Período
                    </th>
                    <th scope="col" className={TH}>
                      Progreso
                    </th>
                    <th scope="col" className={TH}>
                      Estado
                    </th>
                    <th scope="col" className={TH}>
                      <span className="sr-only">Acción</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((g) => {
                    const title = serviceDisplayTitle(g.operationId, g.operationLabel);
                    const detail = historyDetail(g, g.clientsCount);
                    return (
                      <tr
                        key={g.id}
                        className="border-t border-border align-middle hover:bg-secondary/60"
                      >
                        <td className="px-4 py-3.5">
                          <Link
                            href={`/gestiones/${g.id}`}
                            className="font-semibold text-primary underline-offset-2 hover:underline"
                          >
                            {title}
                          </Link>
                          <span className="mt-0.5 block text-[12.5px] text-muted-foreground">
                            {detail}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">
                          {g.launchedAt}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">
                          {g.ccma
                            ? ccmaPeriodText(g.ccma.periodFrom, g.ccma.periodTo)
                            : g.dateFrom
                              ? `${isoToDisplay(g.dateFrom)} – ${isoToDisplay(g.dateTo)}`
                              : "Sin período"}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex min-w-[130px] flex-col gap-1.5">
                            <ProgressBar
                              done={g.progress.done}
                              total={g.progress.total}
                              label={`Progreso de ${title}`}
                              tone={progressTone(g.state)}
                            />
                            <small className="text-[12.5px] text-muted-foreground tabular-nums">
                              {g.progress.done} de {g.progress.total} trabajos
                              {g.progress.failed > 0 ? ` · ${g.progress.failed} con error` : ""}
                            </small>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          {g.queued ? (
                            <Badge variant="queued">
                              <Clock aria-hidden="true" />
                              En cola
                            </Badge>
                          ) : (
                            <OverallBadge state={g.state} />
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <Link
                            href={`/gestiones/${g.id}`}
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                          >
                            Ver corrida
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
