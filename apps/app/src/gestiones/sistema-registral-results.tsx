import { LoaderCircle } from "@arquita/ui/components/icons";

import { FileIcon } from "@/components/gestion-icons";

/** A PDF that Sistema registral has not generated yet. */
export function PendingPdf({ title, working }: { title: string; working: boolean }) {
  return (
    <div className="grid grid-cols-[20px_minmax(0,1fr)] items-center gap-x-2.5 rounded-lg border border-dashed border-border bg-secondary px-2.5 py-2">
      <FileIcon className="size-4 self-start text-muted-foreground" aria-hidden="true" />
      <span className="font-medium text-muted-foreground">{title}</span>
      <span className="col-start-2 flex items-center gap-1.5 text-[13px] text-muted-foreground">
        {working ? (
          <>
            <LoaderCircle
              className="size-3.5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            Generando el PDF…
          </>
        ) : (
          "Pendiente"
        )}
      </span>
    </div>
  );
}
