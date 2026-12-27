"use client";

import { Badge } from "@arquita/ui/components/badge";
import { Button } from "@arquita/ui/components/button";
import { CircleX, Clock, Info, Lock, Search } from "@arquita/ui/components/icons";
import { Input } from "@arquita/ui/components/input";
import { InfoPopover } from "@arquita/ui/components/popover";
import { cn } from "@arquita/ui/lib/utils";
import Link from "next/link";
import * as React from "react";

import { ChevronRightIcon, CircleCheckIcon } from "@/components/gestion-icons";
import type { Launcher } from "@/components/gestion-launcher";
import { formatDate } from "@/lib/client-labels";
import { CREDENTIAL_STATUS_LABELS } from "@/lib/credential-status";
import { formatCuit } from "@/lib/cuit";
import {
  blockReason,
  LAUNCHER_BLOCK_MESSAGES,
  selectAllRunnable,
  setClientSelected,
  setPersonSelected,
} from "@/lib/gestion-form";
import type { LauncherClient, LauncherPerson } from "@/lib/gestion-states";

type ListFilter = "all" | "need" | "relations" | "off";

/** What one gestión adds to the table about each client and person. */
export interface ClientColumn {
  title: string;
  /** Its filter button, for the clients that need the gestión. */
  filter: { label: string; needs: (client: LauncherClient) => boolean };
  client: (client: LauncherClient) => React.ReactNode;
  person: (client: LauncherClient, person: LauncherPerson) => React.ReactNode;
  /** Next to the CUIT; null when there is nothing to say. */
  badge: (client: LauncherClient, person: LauncherPerson) => React.ReactNode;
}

const PILL =
  "inline-flex items-center rounded-full border border-border-strong bg-secondary px-2 py-px text-xs font-semibold whitespace-nowrap text-muted-foreground";
const INLINE_LINK = "font-medium text-primary underline-offset-2 hover:underline";
const PRESSED = "aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:font-semibold";

function hasRelations(c: LauncherClient): boolean {
  return c.hasRelations || c.persons.length > 1;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function digits(value: string): string {
  return value.replace(/\D/g, "");
}

const checkboxClass = "size-[18px] flex-none accent-primary";

/** The clients and persons to choose from: the same table for every gestión. */
export function LauncherClients({
  launcher: { meta, clients, runnable, counts, selection, setSelection },
  column,
}: {
  launcher: Launcher;
  column?: ClientColumn;
}) {
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<ListFilter>("all");
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const needsColumn = (c: LauncherClient) =>
    blockReason(c) === null && column !== undefined && column.filter.needs(c);

  const visible = clients.filter((c) => {
    const q = query.trim().toLowerCase();
    const matches = !q || c.name.toLowerCase().includes(q) || c.cuit.includes(digits(q));
    if (!matches) return false;
    if (filter === "need") return needsColumn(c);
    if (filter === "relations") return hasRelations(c);
    if (filter === "off") return blockReason(c) !== null;
    return true;
  });
  const filterCounts: Record<ListFilter, number> = {
    all: clients.length,
    need: clients.filter(needsColumn).length,
    relations: clients.filter(hasRelations).length,
    off: clients.length - runnable.length,
  };

  const allBox = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (allBox.current) {
      allBox.current.indeterminate = counts.clients > 0 && counts.clients < runnable.length;
    }
  }, [counts.clients, runnable.length]);

  return (
    <section aria-labelledby="t-cl" className="mt-6 rounded-[10px] border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5">
        <h2 id="t-cl" className="text-lg font-semibold">
          Clientes
        </h2>
        <span className="text-[13px] text-muted-foreground">
          {counts.clients} de {runnable.length} elegidos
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
              ...(column ? ([["need", column.filter.label]] as const) : []),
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
                {column ? (
                  <th scope="col" className="border-b border-border px-3.5 py-2.5 font-semibold">
                    {column.title}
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
                  column={column}
                  service={meta.service}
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
  column,
  service,
  selected,
  open: openState,
  onToggleClient,
  onTogglePerson,
  onToggleOpen,
}: {
  client: LauncherClient;
  column?: ClientColumn;
  service: string;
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
  const badge = column && ownPerson ? column.badge(client, ownPerson) : null;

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
          {badge ? <span className="ml-2">{badge}</span> : null}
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
              <span>{LAUNCHER_BLOCK_MESSAGES[reason]}</span>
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
              <small className="inline-flex items-center gap-1 text-[13px] text-muted-foreground">
                Leídas el {readOn}
                <InfoPopover>
                  Si cambiaron sus relaciones en ARCA, actualizalas desde su{" "}
                  <Link href={`/clientes/${client.id}`} className={INLINE_LINK}>
                    ficha
                  </Link>
                  .
                </InfoPopover>
              </small>
            ) : null}
          </div>
        </td>
        {column ? (
          <td className="px-3.5 py-2.5">{off ? "—" : (column.client(client) ?? "—")}</td>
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
          <td colSpan={column ? 6 : 5} className="p-0">
            <div className="ml-[58px] border-l-2 border-primary">
              {client.persons.length > 1 ? (
                <ul aria-label={`Personas de ${client.name}`}>
                  {client.persons.map((person, index) => (
                    <PersonRow
                      key={person.cuit}
                      client={client}
                      person={person}
                      column={column}
                      service={service}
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
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function PersonRow({
  client,
  person,
  column,
  service,
  first,
  checked,
  onChange,
}: {
  client: LauncherClient;
  person: LauncherPerson;
  column?: ClientColumn;
  service: string;
  first: boolean;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = `p-${client.id}-${person.cuit}`;
  const off = !person.hasService;
  return (
    <li
      className={cn(
        "grid items-start gap-x-3 gap-y-1 px-3.5 py-2.5",
        column ? "grid-cols-[18px_1fr_auto]" : "grid-cols-[18px_1fr]",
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
        {column?.badge(client, person)}
      </label>
      {column && !off ? column.person(client, person) : null}
      {off ? (
        <p
          id={`${id}-w`}
          className="col-span-2 col-start-2 flex items-start gap-1.5 text-[13px] text-muted-foreground"
        >
          <Lock className="mt-0.5 size-[15px] flex-none" aria-hidden="true" />
          Sin {service} delegado.
        </p>
      ) : null}
    </li>
  );
}
