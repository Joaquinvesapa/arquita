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
import { Button } from "@gestion-arca/ui/components/button";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { retryGestionJobsAction } from "@/app/(app)/gestiones/actions";
import { RetryIcon } from "@/components/gestion-icons";

/**
 * "Reintentar fallidos" for a whole gestión (no `job`) or "Reintentar" for one job: only
 * failures a new attempt can fix are ever re-enqueued (the server decides).
 */
export function GestionRetry({
  runId,
  job,
  count,
}: {
  runId: string;
  /** One job to retry; omit to retry every retryable failure of the run. */
  job?: { id: string; label: string };
  /** How many jobs this retries; the whole-gestión button is disabled at 0. */
  count: number;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const single = job !== undefined;

  function retry() {
    startTransition(async () => {
      const result = await retryGestionJobsAction({ runId, jobIds: job ? [job.id] : undefined });
      setOpen(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        result.retried === 1 ? "Reintentando 1 trabajo" : `Reintentando ${result.retried} trabajos`,
      );
      router.refresh();
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size={single ? "sm" : "default"}
          disabled={count === 0}
        >
          <RetryIcon aria-hidden="true" />
          {single ? "Reintentar" : `Reintentar fallidos (${count})`}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogIcon className="bg-accent text-primary">
          <RetryIcon aria-hidden="true" />
        </AlertDialogIcon>
        <AlertDialogTitle>¿Reintentar los trabajos fallidos?</AlertDialogTitle>
        <AlertDialogDescription asChild>
          <div className="flex flex-col gap-3">
            <p>
              Vamos a volver a correr solo {single ? "este trabajo" : "estos trabajos"}. Los que ya
              están listos no se tocan.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {single ? <li>{job.label}</li> : null}
              <li>Vuelve a esperar su turno: puede tardar unos minutos.</li>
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
              retry();
            }}
          >
            {pending ? "Reintentando…" : "Reintentar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
