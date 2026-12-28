"use client";

import { Badge } from "@arquita/ui/components/badge";
import { Button, buttonVariants } from "@arquita/ui/components/button";
import { Clock, LayoutGrid, Search } from "@arquita/ui/components/icons";
import { Input } from "@arquita/ui/components/input";
import { cn } from "@arquita/ui/lib/utils";
import Link from "next/link";
import * as React from "react";

import { OverallBadge, ProgressBar, progressTone } from "@/components/gestion-status";
import { Table, TableBody, TableCell, TableHead, TableRow, TableTitle } from "@/components/table";
import type { RunTexts } from "@/gestiones/types";
import type { OverallState, RunProgress } from "@/lib/gestion-states";
import {
  countHistoryStatuses,
  filterGestionesHistory,
  historyDetail,
  type HistoryStatusFilter,
} from "@/lib/gestiones-history";
import { serviceDisplayTitle } from "@/lib/services-catalog";

export interface SerializedGestionItem {
  id: string;
  operationId: string;
  operationLabel: string;
  launchedAt: string;
  progress: RunProgress;
  state: OverallState;
  queued: boolean;
  clientsCount: number;
  searchText: string;
  texts: RunTexts;
}

export interface ServiceOption {
  id: string;
  title: string;
}

/*
 * `@max-4xl:` is where the columns do not fit (896px of content, not of window: the sidebar takes
 * its part). There each run is a block, with its state on the right and its progress below, and
 * what is touched is at least 44px; below `lg`, where there is no sidebar, the titles of the columns
 * are only for a screen reader. From 896px to 1024px, the dates take two lines so that the
 * table fits.
 */
const THUMB =
  "@max-4xl:[&_:is(a,button,input,select)]:min-h-11 @max-4xl:[&_:is(a,button)]:min-w-11";
const BLOCK =
  "@max-4xl:grid @max-4xl:grid-cols-[minmax(0,1fr)_auto] @max-4xl:gap-x-3 @max-4xl:px-4";
const TH =
  "border-b border-border px-4 py-3 font-semibold whitespace-nowrap @max-4xl:border-0 @max-4xl:p-0";
const TD = "px-4 py-3.5 @max-4xl:p-0";
const DATES = "whitespace-nowrap @max-5xl:whitespace-normal @max-4xl:whitespace-nowrap";
/** Where each column goes in the block. */
const AT = {
  launched: "@max-4xl:col-start-1 @max-4xl:row-start-3",
  period: "@max-4xl:col-start-1 @max-4xl:row-start-4",
  progress: "@max-4xl:col-span-2 @max-4xl:row-start-2",
  state: "@max-4xl:col-start-2 @max-4xl:row-start-1",
  // Without its left padding the table fits in a window of 1440px.
  action:
    "@max-[66rem]:pl-0 @max-4xl:col-start-2 @max-4xl:row-span-2 @max-4xl:row-start-3 @max-4xl:self-center",
};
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
    <div className="@container flex flex-col">
      <header className={cn("flex flex-wrap items-end justify-between gap-4", THUMB)}>
        <h1 className="text-[30px] leading-tight font-semibold">Gestiones</h1>
        <Link href="/servicios" className={buttonVariants({ variant: "outline" })}>
          <LayoutGrid aria-hidden="true" />
          Ir a Servicios
        </Link>
      </header>

      {items.length === 0 ? (
        <div
          className={cn(
            "mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-border p-5.5 text-muted-foreground",
            THUMB,
          )}
        >
          <h2 className="text-base font-normal">Sin gestiones todavía</h2>
          <Link href="/servicios" className={buttonVariants({ size: "sm" })}>
            <LayoutGrid aria-hidden="true" />
            Explorar servicios
          </Link>
        </div>
      ) : (
        <>
          <div className={cn("mt-5 flex flex-wrap items-center gap-2.5", THUMB)}>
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

          <fieldset className={cn("mt-3 flex min-w-0 flex-wrap gap-1.5 border-0 p-0", THUMB)}>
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

          <div
            className={cn(
              "mt-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted-foreground",
              THUMB,
            )}
          >
            <output>
              {visible.length} de {items.length} {items.length === 1 ? "corrida" : "corridas"}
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
            <div
              className={cn(
                "mt-4 flex flex-col items-center gap-2.5 rounded-[10px] border border-dashed border-border-strong bg-background px-6 py-10 text-center",
                THUMB,
              )}
            >
              <h2 className="text-xl font-semibold">Sin corridas que coincidan</h2>
              <Button type="button" variant="outline" onClick={resetFilters}>
                Limpiar filtros
              </Button>
            </div>
          ) : (
            <div className="mt-2.5 overflow-x-auto rounded-[10px] border border-border">
              <Table className={cn("w-full border-collapse @max-4xl:block", THUMB)}>
                <caption className="sr-only">Historial de corridas lanzadas</caption>
                <TableHead className="@max-4xl:block max-lg:@max-4xl:sr-only">
                  <TableRow
                    className={cn(
                      "bg-secondary text-left text-xs tracking-wider text-muted-foreground uppercase @max-4xl:py-2.5",
                      BLOCK,
                    )}
                  >
                    <TableTitle className={TH}>Servicio</TableTitle>
                    <TableTitle className={cn(TH, DATES, AT.launched)}>Lanzada</TableTitle>
                    <TableTitle className={cn(TH, DATES, AT.period)}>Alcance / Período</TableTitle>
                    <TableTitle className={cn(TH, AT.progress)}>Progreso</TableTitle>
                    <TableTitle className={cn(TH, AT.state)}>Estado</TableTitle>
                    <TableTitle className={cn(TH, AT.action)}>
                      <span className="sr-only">Acción</span>
                    </TableTitle>
                  </TableRow>
                </TableHead>
                <TableBody className="@max-4xl:block">
                  {visible.map((g) => {
                    const title = serviceDisplayTitle(g.operationId, g.operationLabel);
                    const detail = historyDetail(g, g.clientsCount);
                    return (
                      <TableRow
                        key={g.id}
                        className={cn(
                          "border-t border-border align-middle hover:bg-secondary/60 @max-4xl:pt-1 @max-4xl:pb-3 max-lg:@max-4xl:first:border-t-0",
                          BLOCK,
                        )}
                      >
                        <TableCell className={TD}>
                          <Link
                            href={`/gestiones/${g.id}`}
                            className="font-semibold text-primary underline-offset-2 hover:underline @max-4xl:block @max-4xl:py-2.5"
                          >
                            {title}
                          </Link>
                          <span className="mt-0.5 block text-[12.5px] text-muted-foreground @max-4xl:-mt-1.5">
                            {detail}
                          </span>
                        </TableCell>
                        <TableCell
                          className={cn(
                            TD,
                            "tabular-nums @max-4xl:mt-2.5 @max-4xl:text-[13px]",
                            DATES,
                            AT.launched,
                          )}
                        >
                          {g.launchedAt}
                        </TableCell>
                        <TableCell
                          className={cn(TD, "tabular-nums @max-4xl:text-[13px]", DATES, AT.period)}
                        >
                          {g.texts.period ?? "Sin período"}
                        </TableCell>
                        <TableCell className={cn(TD, "@max-4xl:mt-2.5", AT.progress)}>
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
                        </TableCell>
                        <TableCell
                          className={cn(
                            TD,
                            "@max-4xl:flex @max-4xl:h-11 @max-4xl:items-center @max-4xl:justify-self-end",
                            AT.state,
                          )}
                        >
                          {g.queued ? (
                            <Badge variant="queued">
                              <Clock aria-hidden="true" />
                              En cola
                            </Badge>
                          ) : (
                            <OverallBadge state={g.state} />
                          )}
                        </TableCell>
                        <TableCell className={cn(TD, "text-right whitespace-nowrap", AT.action)}>
                          <Link
                            href={`/gestiones/${g.id}`}
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                          >
                            Ver corrida
                          </Link>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
