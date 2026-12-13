"use client";

import { Badge } from "@gestion-arca/ui/components/badge";
import { Button, buttonVariants } from "@gestion-arca/ui/components/button";
import {
  ArrowRight,
  LayoutGrid,
  LoaderCircle,
  Pin,
  Search,
  X,
} from "@gestion-arca/ui/components/icons";
import { Input } from "@gestion-arca/ui/components/input";
import { cn } from "@gestion-arca/ui/lib/utils";
import Link from "next/link";
import * as React from "react";

import { FileIcon, SheetIcon } from "@/components/gestion-icons";
import { ProgressBar } from "@/components/gestion-status";
import {
  filterAndPartitionServices,
  parsePinnedIds,
  serviceCategories,
  togglePinnedId,
  type ServiceCatalogItem,
  type ServiceIconName,
} from "@/lib/services-catalog";

export interface RunningRunSummary {
  id: string;
  operationId: string;
  title: string;
  scope: string;
  done: number;
  total: number;
  icon: ServiceIconName;
}

const PIN_STORAGE_PREFIX = "gestion-arca:pinned-services:";
const CHIP_PRESSED =
  "aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-foreground";
const SPIN = "animate-spin motion-reduce:animate-none";

const pinListeners = new Set<() => void>();

function subscribePinned(callback: () => void): () => void {
  pinListeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith(PIN_STORAGE_PREFIX)) callback();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    pinListeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function readPinnedRaw(storageKey: string): string {
  try {
    return window.localStorage.getItem(storageKey) ?? "";
  } catch {
    return "";
  }
}

function writePinnedIds(storageKey: string, ids: readonly string[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(ids));
  } catch {
    // Ignore storage write errors (e.g., private browsing).
  }
  for (const listener of pinListeners) listener();
}

function ServiceIcon({ icon, className }: { icon: ServiceIconName; className?: string }) {
  if (icon === "sheet") return <SheetIcon className={className} aria-hidden="true" />;
  if (icon === "file") return <FileIcon className={className} aria-hidden="true" />;
  return <LayoutGrid className={className} aria-hidden="true" />;
}

function readyClientsText(count: number): string {
  return count === 1 ? "1 cliente listo" : `${count} clientes listos`;
}

/**
 * Services catalog (design/servicios-y-gestiones/05-servicios-combinado.html):
 * running strip (0 hidden, 1 single-row, 2+ grouped), search + category chips,
 * and strict partition between pinned services and the remaining catalog.
 */
export function ServicesCatalog({
  userId,
  services,
  runningRuns,
}: {
  userId: string;
  services: ServiceCatalogItem[];
  runningRuns: RunningRunSummary[];
}) {
  const storageKey = `${PIN_STORAGE_PREFIX}${userId}`;
  const validIds = React.useMemo(() => new Set(services.map((s) => s.id)), [services]);
  const rawPinned = React.useSyncExternalStore(
    subscribePinned,
    () => readPinnedRaw(storageKey),
    () => "",
  );
  const pinnedIds = React.useMemo(
    () => parsePinnedIds(rawPinned || null, validIds),
    [rawPinned, validIds],
  );
  const [query, setQuery] = React.useState("");
  const [category, setCategory] = React.useState("all");
  const searchRef = React.useRef<HTMLInputElement>(null);

  function handleTogglePin(id: string) {
    writePinnedIds(storageKey, togglePinnedId(pinnedIds, id));
  }

  function resetFilters() {
    setQuery("");
    setCategory("all");
    searchRef.current?.focus();
  }

  const categories = React.useMemo(() => serviceCategories(services), [services]);
  const { pinned, rest, total, allPinned } = React.useMemo(
    () => filterAndPartitionServices({ services, query, category, pinnedIds }),
    [services, query, category, pinnedIds],
  );

  return (
    <div className="flex flex-col">
      {runningRuns.length > 0 ? <RunningStrip runs={runningRuns} /> : null}

      <header>
        <h1 className="text-[30px] leading-tight font-semibold">Servicios</h1>
        <p className="mt-1 max-w-[64ch] text-muted-foreground">
          Elegí un servicio de ARCA para configurar los clientes y lanzar la gestión en lote. Fijá
          arriba los que usás todos los meses.
        </p>
      </header>

      <div className="mt-5 flex flex-col gap-3">
        <div className="relative flex items-center">
          <label htmlFor="servicios-search" className="sr-only">
            Buscar servicios por nombre, rubro o descripción
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 size-[18px] text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            ref={searchRef}
            id="servicios-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscá un servicio por nombre o descripción…"
            autoComplete="off"
            className="h-11 rounded-lg bg-background pr-10 pl-10 text-[15px]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
              aria-label="Limpiar búsqueda"
              className="absolute right-1.5 grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {categories.length > 1 ? (
            <fieldset className="flex min-w-0 flex-wrap gap-1.5 border-0 p-0">
              <legend className="sr-only">Filtrar por rubro</legend>
              <button
                type="button"
                aria-pressed={category === "all"}
                onClick={() => setCategory("all")}
                className={cn(
                  "inline-flex min-h-[34px] items-center rounded-full border border-border-strong px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  CHIP_PRESSED,
                )}
              >
                Todos
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={category === cat}
                  onClick={() => setCategory(cat)}
                  className={cn(
                    "inline-flex min-h-[34px] items-center rounded-full border border-border-strong px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    CHIP_PRESSED,
                  )}
                >
                  {cat}
                </button>
              ))}
            </fieldset>
          ) : null}
          <output className="text-[13px] text-muted-foreground">
            {total === 0
              ? "0 coincidencias"
              : `Mostrando ${total} ${total === 1 ? "servicio" : "servicios"}`}
          </output>
        </div>
      </div>

      {pinned.length > 0 ? (
        <section aria-labelledby="sec-pinned" className="mt-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="sec-pinned"
              className="inline-flex items-center gap-1.5 font-sans text-xs font-semibold tracking-wider text-muted-foreground uppercase"
            >
              <Pin className="size-3.5 text-primary" aria-hidden="true" />
              <span>
                Fijados del estudio (<span className="tabular-nums">{pinned.length}</span>)
              </span>
            </h2>
            <span className="text-[13px] text-muted-foreground">
              Tocá el pin para mover un servicio entre Fijados y el catálogo
            </span>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {pinned.map((service) => (
              <ServiceCard
                key={service.id}
                service={service}
                pinned
                onTogglePin={handleTogglePin}
              />
            ))}
          </div>
        </section>
      ) : null}

      {rest.length > 0 ? (
        <section aria-labelledby="sec-rest" className="mt-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="sec-rest"
              className="font-sans text-xs font-semibold tracking-wider text-muted-foreground uppercase"
            >
              {pinned.length > 0 ? (
                <>
                  Más servicios (<span className="tabular-nums">{rest.length}</span>)
                </>
              ) : (
                <>
                  Todos los servicios (<span className="tabular-nums">{rest.length}</span>)
                </>
              )}
            </h2>
            <span className="text-[13px] text-muted-foreground">
              {pinned.length > 0
                ? "Orden alfabético · sin repetir los fijados"
                : "Orden alfabético"}
            </span>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map((service) => (
              <ServiceCard
                key={service.id}
                service={service}
                pinned={false}
                onTogglePin={handleTogglePin}
              />
            ))}
          </div>
        </section>
      ) : null}

      {allPinned ? (
        <p className="mt-4 rounded-[10px] border border-dashed border-border-strong bg-background px-4 py-3.5 text-[13.5px] text-muted-foreground">
          Todos los servicios visibles ya están fijados arriba.
        </p>
      ) : null}

      {total === 0 ? (
        <div className="mt-5 flex flex-col items-center gap-2.5 rounded-[10px] border border-dashed border-border-strong bg-background px-6 py-10 text-center">
          <h2 className="text-xl font-semibold">Sin resultados para los filtros actuales</h2>
          <p className="max-w-[48ch] text-muted-foreground">
            Probá con otro nombre de servicio de ARCA o limpiá los filtros para volver a ver el
            catálogo.
          </p>
          <Button type="button" variant="outline" onClick={resetFilters}>
            Limpiar filtros
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function RunningStrip({ runs }: { runs: RunningRunSummary[] }) {
  const single = runs.length === 1;
  return (
    <section
      aria-label="Gestiones en curso"
      className="mb-5 overflow-hidden rounded-[10px] border border-border-strong bg-background"
    >
      {!single ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-secondary px-3.5 py-2 text-[13px]">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant="running">
              <LoaderCircle className={SPIN} aria-hidden="true" />
              <span className="tabular-nums">{runs.length} gestiones en curso</span>
            </Badge>
            <span className="text-muted-foreground">Ejecutándose en segundo plano sobre ARCA</span>
          </div>
          <Link
            href="/gestiones"
            className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-2 hover:underline"
          >
            Ver todas en Gestiones
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      <ul className="m-0 list-none divide-y divide-border p-0">
        {runs.map((run) => (
          <li
            key={run.id}
            className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 bg-card px-3.5 py-2.5"
          >
            {single ? (
              <Badge variant="running">
                <LoaderCircle className={SPIN} aria-hidden="true" />
                En curso
              </Badge>
            ) : null}

            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="grid size-7 flex-none place-items-center rounded-md bg-accent text-primary">
                <ServiceIcon icon={run.icon} className="size-4" />
              </span>
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <b className="text-sm font-semibold text-foreground">{run.title}</b>
                <span className="text-[13px] text-muted-foreground">{run.scope}</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-[100px]">
                <ProgressBar
                  done={run.done}
                  total={run.total}
                  label={`Progreso de ${run.title}`}
                  tone="running"
                />
              </div>
              <span className="min-w-[100px] text-right text-[13px] text-muted-foreground tabular-nums">
                {run.done} / {run.total} trabajos
              </span>
            </div>

            <Link
              href={`/gestiones/${run.id}`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Ver corrida
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ServiceCard({
  service,
  pinned,
  onTogglePin,
}: {
  service: ServiceCatalogItem;
  pinned: boolean;
  onTogglePin: (id: string) => void;
}) {
  return (
    <article
      className={cn(
        "group relative flex min-h-[184px] flex-col rounded-[10px] border p-[18px] pb-3.5 transition-colors hover:border-primary hover:bg-accent",
        pinned ? "border-border-strong bg-card" : "border-border bg-background",
      )}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={cn(
              "grid size-[34px] flex-none place-items-center rounded-md text-primary",
              pinned ? "bg-accent" : "bg-secondary",
            )}
          >
            <ServiceIcon icon={service.icon} className="size-[18px]" />
          </span>
          <span className="truncate text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            {service.eyebrow}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onTogglePin(service.id)}
          aria-pressed={pinned}
          aria-label={`${pinned ? "Desfijar" : "Fijar"} ${service.title}`}
          title={pinned ? "Quitar de fijados" : "Fijar arriba"}
          className={cn(
            "relative z-[2] grid size-[34px] flex-none place-items-center rounded-md border border-transparent text-muted-foreground transition-colors hover:border-border-strong hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            pinned && "bg-accent text-primary",
          )}
        >
          <Pin className={cn("size-4", pinned && "fill-current/30")} aria-hidden="true" />
        </button>
      </div>

      <h3 className="mb-1.5 text-lg leading-snug font-semibold text-foreground">
        <Link
          href={`/servicios/${service.id}`}
          className="text-inherit no-underline outline-none after:absolute after:inset-0 after:z-[1] after:rounded-[10px] focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
        >
          {service.title}
        </Link>
      </h3>

      <p className="flex-1 text-[13.5px] leading-relaxed text-muted-foreground">
        {service.description}
      </p>

      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-[12.5px] text-muted-foreground">
        <span className="font-medium text-foreground tabular-nums">
          {readyClientsText(service.readyClients)} · {service.output}
        </span>
        <span
          aria-hidden="true"
          className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
        >
          Configurar
          <ArrowRight className="size-3.5" />
        </span>
      </div>
    </article>
  );
}
