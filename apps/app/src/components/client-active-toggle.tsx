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
  TriangleAlert,
} from "@gestion-arca/ui/components/alert-dialog";
import { Button } from "@gestion-arca/ui/components/button";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { setClientActive } from "@/app/(app)/clientes/actions";

/** "Desactivar cliente" (asks first, S7) / "Activar cliente" (no confirmation). */
export function ClientActiveToggle({
  id,
  name,
  active,
}: {
  id: string;
  name: string;
  active: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();

  function change(next: boolean) {
    startTransition(async () => {
      const result = await setClientActive({ id, active: next });
      setOpen(false);
      if (!result.ok) {
        toast.error(result.formError ?? "No pudimos cambiar el estado. Probá de nuevo.");
        return;
      }
      toast.success(next ? "Cliente activado" : "Cliente desactivado");
      router.refresh();
    });
  }

  if (!active) {
    return (
      <Button
        type="button"
        variant="outline"
        size="lg"
        disabled={pending}
        onClick={() => change(true)}
      >
        Activar cliente
      </Button>
    );
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button type="button" variant="outline" size="lg" onClick={() => setOpen(true)}>
        Desactivar cliente
      </Button>
      <AlertDialogContent>
        <AlertDialogIcon>
          <TriangleAlert aria-hidden="true" />
        </AlertDialogIcon>
        <AlertDialogTitle>¿Desactivar a {name}?</AlertDialogTitle>
        <AlertDialogDescription>
          Los clientes inactivos no aparecen al elegir clientes para una gestión. Podés reactivarlo
          cuando quieras.
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={(event) => {
              // Keep the dialog open until the action answers.
              event.preventDefault();
              change(false);
            }}
          >
            Desactivar cliente
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
