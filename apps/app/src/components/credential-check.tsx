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
} from "@gestion-arca/ui/components/alert-dialog";
import { Button, buttonVariants } from "@gestion-arca/ui/components/button";
import {
  CircleAlert,
  CircleX,
  Clock,
  Key,
  LoaderCircle,
  Lock,
  ShieldCheck,
  TriangleAlert,
} from "@gestion-arca/ui/components/icons";
import { cn } from "@gestion-arca/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { testClientCredential } from "@/app/(app)/clientes/actions";
import {
  checkPhases,
  credentialCheckCopy,
  isCheckActive,
  type CheckView,
  type PhaseState,
} from "@/lib/credential-check";

/** While a check runs, the page asks the server for its state this often. */
const POLL_MS = 3_000;

const ICON: Record<CheckView, React.ComponentType<{ className?: string }>> = {
  untested: Clock,
  queued: LoaderCircle,
  login: LoaderCircle,
  retrying: CircleAlert,
  confirmed: ShieldCheck,
  rejected: CircleX,
  human: TriangleAlert,
  failed: CircleAlert,
};

const ICON_STYLE: Record<CheckView, string> = {
  untested: "bg-status-queued-bg text-status-queued",
  queued: "bg-status-running-bg text-status-running",
  login: "bg-status-running-bg text-status-running",
  retrying: "bg-status-running-bg text-status-running",
  confirmed: "bg-status-success-bg text-status-success",
  rejected: "bg-status-failed-bg text-status-failed",
  human: "bg-status-running-bg text-status-running",
  failed: "bg-status-running-bg text-status-running",
};

const PHASES = [
  { label: "En espera", Icon: Clock },
  { label: "Ingresando a ARCA", Icon: Lock },
  { label: "Resultado", Icon: ShieldCheck },
] as const;

const PHASE_STYLE: Record<PhaseState, string> = {
  todo: "border-border bg-card text-muted-foreground",
  now: "border-transparent bg-status-running-bg font-semibold text-status-running",
  done: "border-transparent bg-status-success-bg text-status-success",
  bad: "border-transparent bg-status-failed-bg font-semibold text-status-failed",
};

function announceResult(view: CheckView, clientName: string): void {
  if (view === "confirmed") toast.success("Clave confirmada: ARCA la aceptó");
  else if (view === "rejected") toast.error(`ARCA rechazó la clave de ${clientName}`);
  else if (view === "human") toast.warning("ARCA pidió una verificación manual");
  else if (view === "failed") toast.error("No pudimos confirmar la clave");
}

/** The client's clave fiscal card with "Probar clave" (design/prueba-clave-fiscal/04). */
export function CredentialCheck({
  clientId,
  clientName,
  view,
  lastLoginAt,
  editHref,
}: {
  clientId: string;
  clientName: string;
  view: CheckView;
  lastLoginAt: Date | null;
  editHref: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [triggered, setTriggered] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const active = isCheckActive(view);
  const busy = active || pending;
  const previous = React.useRef(view);

  React.useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [active, router]);

  React.useEffect(() => {
    if (isCheckActive(previous.current) && !active) announceResult(view, clientName);
    previous.current = view;
  }, [view, active, clientName]);

  function start() {
    startTransition(async () => {
      const result = await testClientCredential({ id: clientId });
      setOpen(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setTriggered(true);
      router.refresh();
    });
  }

  const { title, description } = credentialCheckCopy(view, lastLoginAt);
  const Icon = ICON[view];
  const spinning = view === "queued" || view === "login";
  const showPhases = view !== "untested" && (active || triggered);
  const phases = checkPhases(view);
  const warn = view === "human" || view === "failed" || view === "retrying";

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center gap-3 rounded-lg border border-input bg-card p-3">
        <span
          className={cn("grid size-9 flex-none place-items-center rounded-full", ICON_STYLE[view])}
        >
          <Icon
            className={cn("size-5", spinning && "animate-spin motion-reduce:animate-none")}
            aria-hidden="true"
          />
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-sm">{title}</b>
          <span
            className={cn(
              "block text-[13px] text-muted-foreground",
              view === "rejected" && "text-destructive",
              warn && "text-foreground",
            )}
          >
            {description}
          </span>
        </div>
        <div className="flex flex-none items-center gap-2">
          <AlertDialog open={open} onOpenChange={setOpen}>
            {/* A Trigger, so Radix returns focus to it when the dialog closes. */}
            <AlertDialogTrigger asChild>
              <Button type="button" variant="outline" size="sm" disabled={busy}>
                <ShieldCheck aria-hidden="true" />
                {busy ? "Probando…" : view === "confirmed" ? "Probar de nuevo" : "Probar clave"}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogIcon className="bg-accent text-primary">
                <ShieldCheck aria-hidden="true" />
              </AlertDialogIcon>
              <AlertDialogTitle>¿Probar la clave en ARCA?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="flex flex-col gap-3">
                  <p>
                    Vamos a entrar a ARCA una vez con el CUIT y la clave de{" "}
                    <b className="font-semibold text-foreground">{clientName}</b>.
                  </p>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    <li>
                      Puede tardar hasta 2 minutos: esperamos entre ingresos para que ARCA no nos
                      tome como un robot.
                    </li>
                    <li>Muchos intentos seguidos pueden hacer que ARCA bloquee la clave.</li>
                    <li>Podés seguir usando la app mientras tanto.</li>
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
                    start();
                  }}
                >
                  Probar clave
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <Link href={editHref} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <Key aria-hidden="true" />
            Cambiar clave
          </Link>
        </div>
      </div>
      {showPhases ? (
        <ol aria-label="Avance de la prueba" className="grid grid-cols-3 gap-2">
          {PHASES.map(({ label, Icon: PhaseIcon }, index) => {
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
                <PhaseIcon className="size-4" aria-hidden="true" />
                {label}
              </li>
            );
          })}
        </ol>
      ) : null}
      <output className="sr-only" aria-live="polite">
        {title}
      </output>
    </div>
  );
}
