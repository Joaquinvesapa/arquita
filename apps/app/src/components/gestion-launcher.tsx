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
} from "@arquita/ui/components/alert-dialog";
import { Badge } from "@arquita/ui/components/badge";
import { Button, buttonVariants } from "@arquita/ui/components/button";
import { CircleAlert, Clock, History, LayoutGrid, ShieldCheck } from "@arquita/ui/components/icons";
import { InfoPopover } from "@arquita/ui/components/popover";
import { Play } from "@arquita/ui/components/sidebar";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { launchGestionAction } from "@/app/(app)/gestiones/actions";
import { BackLink } from "@/components/back-link";
import { Breadcrumb } from "@/components/breadcrumb";
import { CircleCheckIcon, FileIcon, SheetIcon } from "@/components/gestion-icons";
import { canUse } from "@/gestiones/metas";
import type { GestionMeta } from "@/gestiones/types";
import { formatCuit } from "@/lib/cuit";
import {
  blockReason,
  formatEstimate,
  summarizeSelection,
  type Selection,
} from "@/lib/gestion-form";
import type { LauncherClient } from "@/lib/gestion-states";

/*
 * The shared parts of the launchers (/servicios/[slug]). Each gestión composes them in its
 * setup.tsx: LauncherPage around its own form, LauncherClients (launcher-clients.tsx) and
 * LaunchBar.
 */

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Who is chosen and how long it takes. `kinds` is how many downloads each person needs, for the
 * gestiones where the accountant chooses it; two or more never says «menos de 1 minuto».
 */
export function useLauncher(meta: GestionMeta, allClients: LauncherClient[], kinds = 2) {
  const [selection, setSelection] = React.useState<Selection>({});
  // The service each gestión needs decides which persons can be chosen.
  const clients = React.useMemo(
    () =>
      allClients.map((c) => ({
        ...c,
        persons: c.persons.map((p) => ({ ...p, hasService: canUse(p, meta.id) })),
      })),
    [allClients, meta],
  );
  const runnable = clients.filter((c) => blockReason(c) === null);
  const counts = summarizeSelection(selection);
  const estimateInput = { ...counts, kinds };
  const estimate = meta.estimate(estimateInput);
  return {
    meta,
    clients,
    runnable,
    selection,
    setSelection,
    counts,
    estimateText: estimate ? formatEstimate(estimate, estimateInput) : null,
    /** The blocker every launcher has. */
    noClients: counts.clients === 0 ? "Elegí al menos un cliente." : null,
  };
}

export type Launcher = ReturnType<typeof useLauncher>;

/** Breadcrumb, title and link to the history, around the parts of a launcher. */
export function LauncherPage({
  meta,
  info,
  children,
}: {
  meta: GestionMeta;
  /** The (i) next to the title. */
  info?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-[1140px] flex-col">
      <Breadcrumb items={[{ label: "Servicios", href: "/servicios" }, { label: meta.title }]} />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <BackLink href="/servicios" label="Volver a Servicios" className="mt-0.5 -mr-1.5" />
          <span className="mt-0.5 grid size-11 flex-none place-items-center rounded-lg bg-accent text-primary">
            {meta.card.icon === "sheet" ? (
              <SheetIcon className="size-5" aria-hidden="true" />
            ) : meta.card.icon === "file" ? (
              <FileIcon className="size-5" aria-hidden="true" />
            ) : (
              <LayoutGrid className="size-5" aria-hidden="true" />
            )}
          </span>
          <div>
            <h1 className="text-[30px] leading-tight font-semibold">
              {meta.title}
              {info ? (
                <>
                  {" "}
                  <InfoPopover>{info}</InfoPopover>
                </>
              ) : null}
            </h1>
            <p className="mt-1 max-w-[64ch] text-muted-foreground">{meta.subtitle}</p>
          </div>
        </div>
        <Link
          href={`/gestiones?servicio=${meta.id}`}
          className={buttonVariants({ variant: "outline" })}
        >
          <History aria-hidden="true" />
          Historial
        </Link>
      </header>

      {children}
    </div>
  );
}

/** The summary at the bottom, with the confirmation and the result of launching. */
export function LaunchBar({
  launcher: { meta, clients, selection, setSelection, counts, estimateText },
  params,
  blocker,
  checking = false,
  confirm,
  children,
}: {
  launcher: Launcher;
  /** What the gestión asks the server for, besides the persons. */
  params: Record<string, unknown>;
  /** Why it cannot be launched yet. */
  blocker: string | null;
  /** The server has not answered whether the params are valid. */
  checking?: boolean;
  /** Its own lines of the confirmation. */
  confirm: [label: string, value: string][];
  /** Its own part of the summary. */
  children?: React.ReactNode;
}) {
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [launched, setLaunched] = React.useState<{
    runId: string;
    estimate: string;
    jobs: number;
    preview: { id: string; name: string; cuit: string; via: string | null }[];
  } | null>(null);

  const canLaunch = blocker === null && !checking && !pending;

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
      const result = await launchGestionAction({ operation: meta.id, ...params, targets });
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
    <>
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
        {children}
        {estimateText ? <span>Tarda {estimateText}</span> : null}
        {blocker ? (
          <span className="flex items-center gap-1.5 text-sm font-medium text-destructive">
            <CircleAlert className="size-4" aria-hidden="true" />
            {blocker}
          </span>
        ) : null}
        <span className="flex-1" />
        <Button type="button" size="lg" disabled={!canLaunch} onClick={() => setConfirmOpen(true)}>
          <Play aria-hidden="true" />
          Lanzar
        </Button>
      </section>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="w-[560px]">
          <AlertDialogIcon className="bg-accent text-primary">
            <ShieldCheck aria-hidden="true" />
          </AlertDialogIcon>
          <AlertDialogTitle>¿Lanzar {meta.title}?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-3.5">
              <ul className="rounded-lg border border-border bg-secondary px-3.5 py-1">
                {[
                  ["Servicio", meta.title],
                  ...confirm,
                  ["Clientes", String(counts.clients)],
                  ["Personas", String(counts.persons)],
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
              <p className="text-sm">
                Podés cerrar esta pantalla: la gestión sigue en segundo plano y la ves en Gestiones.
              </p>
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
                Tarda <b>{launched?.estimate}</b>. Podés cerrar esta pantalla.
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
    </>
  );
}
