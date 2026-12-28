import { LoaderCircle } from "@arquita/ui/components/icons";

import { FileIcon } from "@/components/gestion-icons";

/** A PDF that Sistema registral has not generated yet; one line where the rows are blocks. */
export function PendingPdf({ title, working }: { title: string; working: boolean }) {
  return (
    <div className="grid grid-cols-[20px_minmax(0,1fr)] items-center gap-x-2.5 rounded-lg border border-dashed border-border bg-secondary px-2.5 py-2 @max-4xl:grid-cols-[20px_minmax(0,1fr)_auto] @max-4xl:py-1">
      <FileIcon
        className="size-4 self-start text-muted-foreground @max-4xl:self-center"
        aria-hidden="true"
      />
      <span className="font-medium text-muted-foreground @max-4xl:text-sm">{title}</span>
      <span className="col-start-2 flex items-center gap-1.5 text-[13px] text-muted-foreground @max-4xl:col-start-3">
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
