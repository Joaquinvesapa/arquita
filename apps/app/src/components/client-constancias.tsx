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
import { Button, buttonVariants } from "@gestion-arca/ui/components/button";
import {
  CircleX,
  Clock,
  Info,
  Key,
  LoaderCircle,
  Lock,
  ShieldCheck,
  TriangleAlert,
  Users,
} from "@gestion-arca/ui/components/icons";
import { cn } from "@gestion-arca/ui/lib/utils";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { requestConstanciasAction } from "@/app/(app)/clientes/constancia-actions";
// Types only: constancias.ts reads the database and must never reach the browser bundle.
import type { ConstanciaPerson, ConstanciaState } from "@/lib/constancias";
import { CONSTANCIA_RETENTION_HINT, EXPIRED_PDF_NOTE } from "@/lib/retention-copy";

export interface ConstanciaPersonView extends ConstanciaPerson {
  /** Already formatted XX-XXXXXXXX-X. */
  cuitLabel: string;
}

const PILL =
  "inline-flex items-center rounded-full border border-border-strong bg-secondary px-2 py-px text-xs font-semibold whitespace-nowrap text-muted-foreground";

const BADGE: Record<
  Exclude<ConstanciaState, "sin-servicio">,
  { label: string; className: string; Icon: typeof Clock }
> = {
  vigente: {
    label: "Vigente",
    className: "bg-status-success-bg text-status-success",
    Icon: ShieldCheck,
  },
  "vence-pronto": {
    label: "Vence pronto",
    className: "bg-status-running-bg text-status-running",
    Icon: TriangleAlert,
  },
  vencida: { label: "Vencida", className: "bg-status-failed-bg text-status-failed", Icon: CircleX },
  nunca: {
    label: "Nunca descargada",
    className: "bg-status-queued-bg text-status-queued",
    Icon: Clock,
  },
  "sin-vigencia": {
    label: "Vigencia sin leer",
    className: "bg-status-queued-bg text-status-queued",
    Icon: Clock,
  },
};

const DOC_LABEL = {
  INSCRIPCION: "Inscripción",
  OPCION_MONOTRIBUTO: "Opción - Monotributo",
} as const;

function plural(n: number, one: string, many: string): string {
  return `${n} ${Math.abs(n) === 1 ? one : many}`;
}

/** YYYY-MM-DD → dd/mm/aaaa. */
function isoDay(value: string): string {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function downloadedOn(iso: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

function whenText(person: ConstanciaPersonView): string | null {
  const left = person.daysLeft;
  if (left === null) return null;
  if (left < 0) return `Venció hace ${plural(-left, "día", "días")}`;
  if (left === 0) return "Vence hoy";
  return `Quedan ${plural(left, "día", "días")}`;
}

function Notice({ person, editHref }: { person: ConstanciaPersonView; editHref: string }) {
  if (!person.notice) return null;
  const marked = person.notice === "marked-not-in-arca";
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-md bg-status-running-bg px-2.5 py-2 text-[13px]"
    >
      <TriangleAlert className="mt-0.5 size-4 flex-none text-status-running" aria-hidden="true" />
      <span>
        <b className="block font-semibold">
          {marked
            ? "Marcado como monotributista, pero ARCA no lo muestra como monotributista"
            : "No está marcado como monotributista"}
        </b>
        {marked
          ? "La última constancia trae solo la de Inscripción. Revisá su condición IVA. "
          : "ARCA sí lo muestra como monotributista en la última constancia. Actualizá su condición IVA. "}
        <Link
          href={editHref}
          className="font-semibold text-primary underline-offset-2 hover:underline"
        >
          Editar cliente
        </Link>
      </span>
    </p>
  );
}

/** The latest constancia's PDF was deleted by the retention cleanup: vigencia and verificador stay. */
function DeletedNote({ person }: { person: ConstanciaPersonView }) {
  const doc = person.docs[0];
  if (!doc) return null;
  return (
    <p className="flex items-start gap-1.5 text-[13px] text-muted-foreground">
      <Info className="mt-0.5 size-4 flex-none" aria-hidden="true" />
      <span>
        {EXPIRED_PDF_NOTE}
        {doc.validUntil ? (
          <>
            {" "}
            Vigencia hasta el{" "}
            <b className="text-foreground tabular-nums">{isoDay(doc.validUntil)}</b>
          </>
        ) : null}
        {doc.verifier ? (
          <>
            {" "}
            · Verificador <span className="font-mono tabular-nums">{doc.verifier}</span>
          </>
        ) : null}
      </span>
    </p>
  );
}

function Docs({ person }: { person: ConstanciaPersonView }) {
  const available = person.docs.filter(
    (doc): doc is typeof doc & { artifactId: string } => doc.artifactId !== null,
  );
  return (
    <ul className="flex flex-col gap-2" aria-label="Constancias descargadas">
      {available.map((doc) => (
        <li
          key={doc.artifactId}
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-lg border border-border bg-card px-2.5 py-2"
        >
          <div className="flex min-w-0 flex-col">
            <span className="font-semibold">{DOC_LABEL[doc.kind]}</span>
            <span className="flex flex-wrap gap-x-4 text-[13px] text-muted-foreground">
              {doc.validUntil ? (
                <span>
                  Vigente hasta{" "}
                  <b className="text-foreground tabular-nums">{isoDay(doc.validUntil)}</b>
                </span>
              ) : null}
              {doc.verifier ? (
                <span>
                  Verificador <span className="font-mono tabular-nums">{doc.verifier}</span>
                </span>
              ) : null}
            </span>
          </div>
          <a
            href={`/api/artifacts/${doc.artifactId}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
            aria-label={`Descargar PDF de ${DOC_LABEL[doc.kind]}, ${person.name ?? person.cuitLabel}`}
          >
            PDF
          </a>
        </li>
      ))}
    </ul>
  );
}

export function ClientConstancias({
  clientId,
  clientName,
  people,
  blocked,
  editHref,
}: {
  clientId: string;
  clientName: string;
  people: ConstanciaPersonView[];
  /** Why the client cannot run a gestión (inactive, no clave, rejected); null when it can. */
  blocked: string | null;
  editHref: string;
}) {
  const [asking, setAsking] = React.useState<ConstanciaPersonView[] | null>(null);
  const [pending, startTransition] = React.useTransition();

  const needing = people.filter((p) => p.needsRequest);
  const counts = {
    vigente: people.filter((p) => p.state === "vigente").length,
    "vence-pronto": people.filter((p) => p.state === "vence-pronto").length,
    vencida: people.filter((p) => p.state === "vencida").length,
    nunca: people.filter((p) => p.state === "nunca" || p.state === "sin-vigencia").length,
  };

  function confirm() {
    if (!asking) return;
    const cuits = asking.map((p) => p.cuit);
    startTransition(async () => {
      // On success the action redirects to the new gestión and this never resumes.
      const result = await requestConstanciasAction({ clientId, cuits });
      if (result && !result.ok) {
        toast.error(result.error);
        setAsking(null);
      }
    });
  }

  return (
    <section aria-labelledby="s-constancia" className="border-t border-border pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="s-constancia" className="text-xl font-semibold">
          Constancia de inscripción
        </h2>
        {needing.length >= 2 ? (
          <Button type="button" disabled={blocked !== null} onClick={() => setAsking(needing)}>
            Pedir las {needing.length} que lo necesitan
          </Button>
        ) : null}
      </div>
      <p className="mt-2 text-[13px] text-muted-foreground">
        Es el PDF que ARCA imprime desde Sistema registral, con su vigencia. Te avisamos cuando
        falten 7 días para que venza.
      </p>
      {blocked ? (
        <p className="mt-2 flex items-start gap-1.5 text-[13px] text-status-failed" role="note">
          <Lock className="mt-0.5 size-4 flex-none" aria-hidden="true" />
          <span>{blocked}</span>
        </p>
      ) : null}

      <ul className="mt-3 flex flex-wrap gap-2" aria-label="Resumen">
        {(
          [
            ["vigente", "vigente", "vigentes"],
            ["vence-pronto", "vence pronto", "vencen pronto"],
            ["vencida", "vencida", "vencidas"],
            ["nunca", "sin descargar", "sin descargar"],
          ] as const
        )
          .filter(([key]) => counts[key] > 0)
          .map(([key, one, many]) => (
            <li
              key={key}
              className={cn(
                "inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-medium",
                BADGE[key].className,
              )}
            >
              {counts[key]} {counts[key] === 1 ? one : many}
            </li>
          ))}
      </ul>

      <ul
        aria-label="Constancia de cada persona"
        className="mt-4 divide-y divide-border overflow-hidden rounded-[10px] border border-border bg-card"
      >
        {people.map((person) => {
          const off = person.state === "sin-servicio";
          const badge = person.state === "sin-servicio" ? null : BADGE[person.state];
          const when = whenText(person);
          return (
            <li
              key={person.cuit}
              className={cn(
                "grid grid-cols-[36px_minmax(0,1fr)_auto] items-start gap-3.5 p-4",
                person.state === "vence-pronto" && "bg-status-running-bg",
                off && "bg-secondary",
              )}
            >
              <span className="grid size-9 place-items-center rounded-full bg-secondary text-muted-foreground [&>svg]:size-5">
                {person.own ? <Key aria-hidden="true" /> : <Users aria-hidden="true" />}
              </span>
              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <b
                    className={cn(
                      "font-semibold [overflow-wrap:anywhere]",
                      off && "font-medium text-muted-foreground",
                    )}
                  >
                    {person.name ?? "Sin nombre"}
                  </b>
                  <span className="font-mono text-[13px] text-muted-foreground tabular-nums">
                    {person.cuitLabel}
                  </span>
                  <span className={PILL}>{person.own ? "Propia" : "Representada"}</span>
                  {person.monotributista ? <span className={PILL}>Monotributista</span> : null}
                </div>
                {off ? (
                  <>
                    <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-status-queued-bg px-2.5 py-0.5 text-[13px] font-medium text-status-queued">
                      <Lock className="size-3.5" aria-hidden="true" />
                      Sin servicio
                    </span>
                    <p className="flex items-start gap-1.5 text-[13px] text-muted-foreground">
                      <Info className="mt-0.5 size-4 flex-none" aria-hidden="true" />
                      <span>
                        No tiene el servicio “Sistema registral” delegado en ARCA, por eso no se
                        puede pedir su constancia. Si ya lo delegó, actualizá las relaciones.
                      </span>
                    </p>
                  </>
                ) : badge ? (
                  <>
                    <p className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-sm text-muted-foreground">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-medium",
                          badge.className,
                        )}
                      >
                        <badge.Icon className="size-3.5" aria-hidden="true" />
                        {badge.label}
                      </span>
                      {person.downloadedAt ? (
                        <>
                          {when ? <b className="font-semibold text-foreground">{when}</b> : null}
                          <span>Descargada el {downloadedOn(person.downloadedAt)}</span>
                        </>
                      ) : (
                        <span>Todavía no pedimos su constancia.</span>
                      )}
                    </p>
                    {person.filesDeleted ? (
                      <DeletedNote person={person} />
                    ) : person.docs.length > 0 ? (
                      <Docs person={person} />
                    ) : null}
                    <Notice person={person} editHref={editHref} />
                  </>
                ) : null}
              </div>
              <div>
                {off ? null : (
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      person.state === "vigente" || person.state === "vence-pronto"
                        ? "outline"
                        : "default"
                    }
                    disabled={blocked !== null}
                    onClick={() => setAsking([person])}
                  >
                    {person.state === "nunca" ? "Pedir constancia" : "Pedir una nueva"}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <p className="mt-3 text-[13px] text-muted-foreground">
        Mostramos «Monotributista» cuando marcaste así al cliente o cuando ARCA nos entregó la
        constancia de Opción - Monotributo. Solo se pueden pedir las personas que tienen el servicio
        “Sistema registral” delegado en ARCA.
      </p>
      <p className="mt-1 text-[13px] text-muted-foreground">
        {CONSTANCIA_RETENTION_HINT}{" "}
        <Link
          href="/gestiones"
          className="font-semibold text-primary underline-offset-2 hover:underline"
        >
          Ver gestiones
        </Link>
      </p>

      <AlertDialog
        open={asking !== null}
        onOpenChange={(open) => (open || pending ? null : setAsking(null))}
      >
        <AlertDialogContent>
          <AlertDialogIcon className="bg-accent text-primary">
            <ShieldCheck aria-hidden="true" />
          </AlertDialogIcon>
          <AlertDialogTitle>
            {asking && asking.length > 1
              ? `¿Pedir ${asking.length} constancias?`
              : "¿Pedir una constancia nueva?"}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-3">
              <p>
                Vamos a{" "}
                <b className="font-semibold text-foreground">
                  entrar a ARCA con la clave fiscal de {clientName}
                </b>{" "}
                para imprimir{" "}
                {asking && asking.length === 1
                  ? `la constancia de inscripción de ${asking[0]!.name ?? asking[0]!.cuitLabel}.`
                  : "la constancia de inscripción de cada persona."}
              </p>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {asking && asking.length > 1
                  ? asking.map((p) => <li key={p.cuit}>{p.name ?? p.cuitLabel}</li>)
                  : null}
                <li>
                  Si es monotributista, bajamos la de Opción - Monotributo (y la de Inscripción si
                  ARCA la ofrece).
                </li>
                <li>
                  Se lanza como una gestión: la ves en Gestiones y, cuando termina, la constancia
                  nueva aparece acá.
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
                confirm();
              }}
            >
              {pending ? (
                <LoaderCircle
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : null}
              Pedir constancia
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
