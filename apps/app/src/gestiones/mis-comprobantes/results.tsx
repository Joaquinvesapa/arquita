import { buttonVariants } from "@arquita/ui/components/button";
import { LoaderCircle } from "@arquita/ui/components/icons";

import {
  chosenFilter,
  JobsTable,
  PeopleItems,
  phaseFilters,
  RunFiles,
  RunFilters,
  RunPage,
  RunSummary,
  SummaryItem,
} from "@/components/gestion-detail";
import { FileIcon, SheetIcon } from "@/components/gestion-icons";
import { isoToDisplay } from "@/lib/gestion-states";
import type { GestionJobView } from "@/lib/gestiones";

import type { ResultsProps } from "../types.ts";
import { kindsLabel } from "./meta.ts";
import { inclusiveDays } from "./presets.ts";
import { readKinds, readParams, type KindView } from "./server.ts";

const KIND_TITLES = { emitidos: "Emitidos", recibidos: "Recibidos" } as const;

/** The detail of Mis Comprobantes: the period, and the CSV and Excel of each kind. */
export function MisComprobantesResults({ run, estado }: ResultsProps) {
  const { kinds, dateFrom, dateTo } = readParams(run.params);
  const files = run.jobs
    .flatMap((job) => readKinds(job, kinds))
    .flatMap((kind) => [kind.csvId, kind.xlsxId])
    .filter((id) => id !== null).length;
  const filters = phaseFilters(run);
  const chosen = chosenFilter(filters, estado);
  return (
    <RunPage run={run}>
      <RunSummary run={run} kinds={kinds.length || 1}>
        <SummaryItem
          label="Período"
          value={`${isoToDisplay(dateFrom)} – ${isoToDisplay(dateTo)}`}
          note={`${inclusiveDays(dateFrom, dateTo) ?? 0} días · ARCA tiene datos hasta ayer`}
          numeric
        />
        <SummaryItem label="Tipos" value={kindsLabel(kinds)} />
        <PeopleItems run={run} />
      </RunSummary>
      <RunFiles run={run} files={files} />
      <RunFilters run={run} filters={filters} chosen={chosen} />
      <JobsTable
        run={run}
        jobs={run.jobs.filter(chosen.test)}
        title="Comprobantes y archivos"
        results={(job) => (
          <div className="flex flex-col gap-1.5">
            {readKinds(job, kinds).map((kind) => (
              <div
                key={kind.kind}
                className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1.5"
              >
                <span className="min-w-[72px] font-semibold">{KIND_TITLES[kind.kind]}</span>
                <KindResult job={job} kind={kind} />
              </div>
            ))}
          </div>
        )}
      />
    </RunPage>
  );
}

function KindResult({ job, kind }: { job: GestionJobView; kind: KindView }) {
  const title = KIND_TITLES[kind.kind];
  if (kind.state === "doing") {
    return (
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <LoaderCircle
          className="size-3.5 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
        Descargando…
      </span>
    );
  }
  if (kind.state === "wait")
    return <span className="text-sm text-muted-foreground">Pendiente</span>;
  if (kind.count === 0) {
    return <span className="text-sm text-muted-foreground">Sin comprobantes en el período</span>;
  }
  return (
    <>
      <span className="min-w-[120px] text-sm text-muted-foreground tabular-nums">
        {kind.warning
          ? "No pudimos generar el Excel: ARCA cambió el formato del archivo"
          : kind.count === null
            ? "Listo"
            : `${kind.count} comprobantes`}
      </span>
      <span className="flex flex-wrap gap-1 @max-md:-ml-2.5">
        {kind.csvId ? (
          <DownloadLink
            id={kind.csvId}
            label="CSV de ARCA"
            aria={`Descargar CSV de ARCA de ${title}, ${job.personName}`}
          >
            <FileIcon aria-hidden="true" />
          </DownloadLink>
        ) : null}
        {kind.xlsxId ? (
          <DownloadLink
            id={kind.xlsxId}
            label="Excel"
            aria={`Descargar Excel de ${title}, ${job.personName}`}
          >
            <SheetIcon aria-hidden="true" />
          </DownloadLink>
        ) : null}
      </span>
    </>
  );
}

function DownloadLink({
  id,
  label,
  aria,
  children,
}: {
  id: string;
  label: string;
  aria: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={`/api/artifacts/${id}`}
      download
      aria-label={aria}
      className={buttonVariants({ variant: "ghost", size: "sm" })}
    >
      {children}
      {label}
    </a>
  );
}
