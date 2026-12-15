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
  AlertDialogTrigger,
} from "@arquita/ui/components/alert-dialog";
import { Button, buttonVariants } from "@arquita/ui/components/button";
import {
  CircleAlert,
  Clock,
  Info,
  Key,
  LoaderCircle,
  Lock,
  Pencil,
  Search,
  ShieldCheck,
  Users,
} from "@arquita/ui/components/icons";
import { InfoPopover } from "@arquita/ui/components/popover";
import { cn } from "@arquita/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { syncClientRelations } from "@/app/(app)/clientes/actions";
import type { PhaseState } from "@/lib/credential-check";
import {
  formatSyncDate,
  hasMisComprobantes,
  isRelationsActive,
  relationsActionLabel,
  relationsMeta,
  relationsPhases,
  type ActiveSync,
  type RelationsView,
} from "@/lib/relations-state";

/** While a read runs, the page asks the server for its state this often. */
const POLL_MS = 3_000;

export interface RelationsPersonView {
  /** Already formatted XX-XXXXXXXX-X. */
  cuit: string;
  name: string | null;
  services: string[];
}

const PHASES = [
  { label: "En espera", Icon: Clock },
  { label: "Ingresando a ARCA", Icon: Lock },
  { label: "Leyendo relaciones", Icon: Search },
  { label: "Resultado", Icon: ShieldCheck },
] as const;

const PHASE_STYLE: Record<PhaseState, string> = {
  todo: "border-border bg-card text-muted-foreground",
  now: "border-transparent bg-status-running-bg font-semibold text-status-running",
  done: "border-transparent bg-status-success-bg text-status-success",
  bad: "border-transparent bg-status-failed-bg font-semibold text-status-failed",
};

const PILL =
  "inline-flex items-center rounded-full border border-border-strong bg-secondary px-2 py-px text-xs font-semibold whitespace-nowrap text-muted-foreground";

function peopleLabel(count: number): string {
  return count === 1 ? "1 persona" : `${count} personas`;
}

function PersonIcon({ children }: { children: React.ReactNode }) {
  return (
    <span className="grid size-9 flex-none place-items-center rounded-full bg-secondary text-muted-foreground [&>svg]:size-5">
      {children}
    </span>
  );
}

function Empty({
  icon,
  title,
  info,
}: {
  icon: React.ReactNode;
  title: string;
  /** Help useful only sometimes, behind an (i) next to the title. */
  info?: string;
}) {
  return (
    <div className="mt-4 flex items-center gap-3.5 rounded-[10px] border border-dashed border-border-strong bg-card px-5 py-[22px]">
      <span className="grid size-9 flex-none place-items-center rounded-full bg-accent text-primary [&>svg]:size-5">
        {icon}
      </span>
      <b className="flex items-center gap-1 text-base">
        {title}
        {info ? <InfoPopover>{info}</InfoPopover> : null}
      </b>
    </div>
  );
}

function People({
  label,
  ownName,
  ownCuit,
  people,
}: {
  label: string;
  ownName: string;
  ownCuit: string;
  people: RelationsPersonView[];
}) {
  return (
    <ul
      aria-label={label}
      className="mt-4 divide-y divide-border overflow-hidden rounded-[10px] border border-border bg-card"
    >
      <li className="flex gap-3.5 p-4">
        <PersonIcon>
          <Key aria-hidden="true" />
        </PersonIcon>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <b className="font-semibold [overflow-wrap:anywhere]">{ownName}</b>
            <span className="font-mono text-sm tabular-nums">{ownCuit}</span>
            <span className={PILL}>Titular</span>
          </div>
        </div>
      </li>
      {people.map((person) => {
        const mc = hasMisComprobantes(person.services);
        return (
          <li key={person.cuit} className="flex gap-3.5 p-4">
            <PersonIcon>
              <Users aria-hidden="true" />
            </PersonIcon>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <b className="font-semibold [overflow-wrap:anywhere]">
                  {person.name ?? "Sin nombre"}
                </b>
                <span className="font-mono text-sm tabular-nums">{person.cuit}</span>
                <span className={PILL}>Representada</span>
                {!mc ? (
                  <span className="inline-flex items-center gap-1 self-center rounded-full bg-status-queued-bg px-2 py-px text-xs font-semibold whitespace-nowrap text-status-queued">
                    <Lock className="size-3.5" aria-hidden="true" />
                    Sin Mis Comprobantes
                  </span>
                ) : null}
              </div>
              {person.services.length > 0 ? (
                <ul aria-label="Servicios delegados" className="mt-2 flex flex-wrap gap-1.5">
                  {person.services.map((service) => (
                    <li
                      key={service}
                      className={cn(
                        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] whitespace-nowrap",
                        hasMisComprobantes([service])
                          ? "border-primary bg-accent font-semibold text-foreground"
                          : "border-border bg-secondary text-muted-foreground",
                      )}
                    >
                      {service}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function List({
  view,
  ownName,
  ownCuit,
  people,
  lastGoodAt,
}: {
  view: RelationsView;
  ownName: string;
  ownCuit: string;
  people: RelationsPersonView[];
  lastGoodAt: Date | null;
}) {
  const list = (
    <People
      label={`Personas que representa ${ownName}`}
      ownName={ownName}
      ownCuit={ownCuit}
      people={people}
    />
  );
  if (view === "synced") return list;
  if ((view === "syncing" || view === "failed") && lastGoodAt) {
    return (
      <>
        <p className="mt-[18px] text-[13px] font-semibold text-muted-foreground">
          Última lectura correcta: {formatSyncDate(lastGoodAt)}
        </p>
        {list}
      </>
    );
  }
  return null;
}

/**
 * "Personas que representa" on the client page (design/mis-comprobantes/04, ficha): the persons
 * the client's clave represents in ARCA, the last read, and "Actualizar relaciones".
 */
export function ClientRelations({
  clientId,
  clientName,
  clientCuit,
  view,
  activeSync,
  syncedAt,
  errorMessage,
  people,
  editHref,
}: {
  clientId: string;
  clientName: string;
  /** Already formatted XX-XXXXXXXX-X. */
  clientCuit: string;
  view: RelationsView;
  activeSync: ActiveSync | null;
  /** Last good read; null = never read. */
  syncedAt: Date | null;
  /** Spanish message for the last failed read; only used in the `failed` view. */
  errorMessage: string | null;
  /** The represented persons other than the client itself. */
  people: RelationsPersonView[];
  editHref: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const active = isRelationsActive(view);
  const busy = active || pending;
  const previous = React.useRef({ view, count: people.length });

  React.useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [active, router]);

  React.useEffect(() => {
    if (isRelationsActive(previous.current.view) && !active) {
      if (view === "synced" || view === "empty") {
        toast.success(
          people.length > 0
            ? `Relaciones actualizadas: ${peopleLabel(people.length)}`
            : "Relaciones actualizadas: ARCA no devolvió otras personas",
        );
      } else if (view === "failed") toast.error("No pudimos leer las relaciones");
      else if (view === "bad") toast.error(`ARCA rechazó la clave de ${clientName}`);
    }
    previous.current = { view, count: people.length };
  }, [view, active, clientName, people.length]);

  function start() {
    startTransition(async () => {
      const result = await syncClientRelations({ id: clientId });
      setOpen(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  const phases = relationsPhases(view, activeSync);
  const meta = relationsMeta(view, syncedAt);
  const showSteps = view === "syncing" || view === "failed";
  const liveText = active
    ? `Leyendo relaciones. ${PHASES[phases.findIndex((state) => state === "now")]?.label ?? "En espera"}.`
    : "";
  const disabled = busy || view === "bad";

  return (
    <section
      aria-labelledby="s-relaciones"
      aria-busy={active}
      className="border-t border-border pt-5"
    >
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-4">
        <h2 id="s-relaciones" className="text-xl font-semibold">
          Personas que representa
        </h2>
        {view !== "off" ? (
          <AlertDialog open={open} onOpenChange={setOpen}>
            {/* A Trigger, so Radix returns focus to it when the dialog closes. */}
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant={view === "never" ? "default" : "outline"}
                disabled={disabled}
              >
                {busy ? (
                  <LoaderCircle
                    className="animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <Search aria-hidden="true" />
                )}
                {pending ? "Leyendo…" : relationsActionLabel(view)}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogIcon className="bg-accent text-primary">
                <Users aria-hidden="true" />
              </AlertDialogIcon>
              <AlertDialogTitle className="flex items-center gap-1">
                ¿Actualizar las relaciones?
                <InfoPopover>Solo lee: no cambia ni revoca nada en ARCA.</InfoPopover>
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  <li>Puede tardar hasta 2 minutos.</li>
                  <li>Las personas que ARCA ya no lista dejan de ofrecerse en las gestiones.</li>
                </ul>
              </AlertDialogDescription>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  disabled={pending}
                  onClick={(event) => {
                    // Keep the dialog open until the action answers.
                    event.preventDefault();
                    start();
                  }}
                >
                  Actualizar relaciones
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null}
      </div>
      {meta ? <p className="text-[13px] text-muted-foreground">{meta}</p> : null}
      <output className="sr-only" aria-live="polite">
        {liveText}
      </output>

      {active ? (
        <div className="mt-3.5 flex items-center gap-3 rounded-lg border border-input bg-card p-3">
          <span className="grid size-9 flex-none place-items-center rounded-full bg-status-running-bg text-status-running">
            <LoaderCircle
              className="size-5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          </span>
          <div className="min-w-0 flex-1">
            <b className="block text-sm">Leyendo relaciones en ARCA</b>
          </div>
        </div>
      ) : null}

      {view === "failed" ? (
        <div
          role="alert"
          className="mt-3.5 flex gap-3 rounded-[10px] bg-status-failed-bg px-4 py-3.5"
        >
          <CircleAlert className="mt-0.5 size-5 flex-none text-status-failed" aria-hidden="true" />
          <div className="flex flex-col text-sm">
            <b className="font-semibold">No pudimos leer las relaciones</b>
            <span>{errorMessage}</span>
          </div>
        </div>
      ) : null}

      {showSteps ? (
        <ol
          aria-label="Avance de la lectura"
          className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {PHASES.map(({ label, Icon }, index) => {
            const state = phases[index] ?? "todo";
            return (
              <li
                key={label}
                aria-current={state === "now" ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-md border px-2.5 py-2 text-[13px]",
                  PHASE_STYLE[state],
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </li>
            );
          })}
        </ol>
      ) : null}

      {view === "bad" ? (
        <p className="mt-2.5 text-[13px] text-muted-foreground">
          Actualizar relaciones necesita una clave aceptada por ARCA. Cambiá la clave primero.
        </p>
      ) : null}

      <List
        view={view}
        ownName={clientName}
        ownCuit={clientCuit}
        people={people}
        lastGoodAt={syncedAt}
      />

      {view === "never" ? (
        <Empty icon={<Users aria-hidden="true" />} title="Sin leer todavía" />
      ) : null}
      {view === "empty" ? (
        <>
          <People label="Personas" ownName={clientName} ownCuit={clientCuit} people={[]} />
          <Empty
            icon={<Info aria-hidden="true" />}
            title="ARCA no devolvió otras personas"
            info="Revisá que la relación esté aceptada en ARCA."
          />
        </>
      ) : null}
      {view === "bad" ? (
        <Empty icon={<Lock aria-hidden="true" />} title="No podemos leer las relaciones todavía" />
      ) : null}
      {view === "off" ? (
        <div className="mt-4 flex items-center justify-between gap-3 border border-border bg-card px-5 py-4 text-muted-foreground">
          <span>Solo su persona</span>
          <Link href={editHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Pencil aria-hidden="true" />
            Editar
          </Link>
        </div>
      ) : null}
    </section>
  );
}
