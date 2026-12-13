"use client";

import { Search } from "@gestion-arca/ui/components/icons";
import { Input } from "@gestion-arca/ui/components/input";
import { Label } from "@gestion-arca/ui/components/label";
import { cn } from "@gestion-arca/ui/lib/utils";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";

import type { IvaConditionKey } from "@/lib/client-labels";
import { serializeClientListQuery, type ClientListQuery } from "@/lib/client-list-query";
import { IVA_CONDITIONS } from "@/lib/client-validation";
import type { ClientCounts, ClientStatusFilter } from "@/lib/clients";

const IVA_OPTIONS = ["NONE", ...IVA_CONDITIONS] as const;

const SEARCH_DELAY_MS = 300;

const STATUS_OPTIONS: { value: ClientStatusFilter; label: string }[] = [
  { value: "active", label: "Activos" },
  { value: "inactive", label: "Inactivos" },
  { value: "all", label: "Todos" },
];

const IVA_PLURAL: Record<IvaConditionKey | "NONE", string> = {
  NONE: "No aplica",
  MONOTRIBUTISTA: "Monotributistas",
  RESPONSABLE_INSCRIPTO: "Responsables inscriptos",
};

/** Search, status segments and IVA select. The URL query is the only state (S8). */
export function ClientListFilters({
  query,
  counts,
}: {
  query: ClientListQuery;
  counts: ClientCounts;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = React.useState(query.search);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Follows the URL (back button, "Limpiar búsqueda y filtros") without fighting the typing.
  const [seenSearch, setSeenSearch] = React.useState(query.search);
  if (seenSearch !== query.search) {
    setSeenSearch(query.search);
    if (search.trim() !== query.search) setSearch(query.search);
  }

  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function hrefFor(next: ClientListQuery): string {
    const qs = serializeClientListQuery(next);
    return qs ? `${pathname}?${qs}` : pathname;
  }

  function onSearch(value: string) {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      router.replace(hrefFor({ ...query, search: value.trim() }), { scroll: false });
    }, SEARCH_DELAY_MS);
  }

  return (
    <search className="mt-7 mb-4 flex flex-wrap items-center gap-3">
      <form
        className="relative max-w-[420px] min-w-[260px] flex-1"
        onSubmit={(event) => {
          event.preventDefault();
          if (timer.current) clearTimeout(timer.current);
          router.replace(hrefFor({ ...query, search: search.trim() }), { scroll: false });
        }}
      >
        <Label htmlFor="client-search" className="sr-only">
          Buscar por nombre o CUIT
        </Label>
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id="client-search"
          type="search"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder="Buscar por nombre o CUIT"
          autoComplete="off"
          className="h-10 pl-10"
        />
      </form>

      <fieldset className="m-0 inline-flex min-w-0 gap-0.5 rounded-md border border-input bg-card p-[3px]">
        <legend className="sr-only">Mostrar</legend>
        {STATUS_OPTIONS.map((option) => {
          const current = query.status === option.value;
          return (
            <Link
              key={option.value}
              href={hrefFor({ ...query, status: option.value })}
              scroll={false}
              aria-current={current ? "true" : undefined}
              className={cn(
                "min-h-[34px] rounded-[4px] px-3 py-1.5 text-sm text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                current && "bg-accent font-semibold text-foreground",
              )}
            >
              {option.label} <span className="tabular-nums">{counts[option.value]}</span>
            </Link>
          );
        })}
      </fieldset>

      <Label htmlFor="client-iva" className="sr-only">
        Condición frente al IVA
      </Label>
      <select
        id="client-iva"
        value={query.ivaCondition ?? ""}
        onChange={(event) => {
          const value = event.target.value;
          const ivaCondition = IVA_OPTIONS.find((key) => key === value);
          router.push(hrefFor({ ...query, ivaCondition: ivaCondition ?? null }), {
            scroll: false,
          });
        }}
        className="h-10 min-w-[220px] rounded-md border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <option value="">Condición IVA: todas</option>
        {IVA_OPTIONS.map((key) => (
          <option key={key} value={key}>
            {IVA_PLURAL[key]}
          </option>
        ))}
      </select>
    </search>
  );
}
