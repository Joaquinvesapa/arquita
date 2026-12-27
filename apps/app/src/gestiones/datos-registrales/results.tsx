import { buttonVariants } from "@arquita/ui/components/button";

import {
  chosenFilter,
  formatSize,
  JobsTable,
  PeopleItems,
  phaseFilters,
  RunFiles,
  RunFilters,
  RunPage,
  RunSummary,
  SummaryItem,
} from "@/components/gestion-detail";
import { DownloadIcon, FileIcon } from "@/components/gestion-icons";
import { isoToDisplay } from "@/lib/gestion-states";
import type { GestionJobFile, GestionJobView } from "@/lib/gestiones";

import { PendingPdf } from "../sistema-registral-results.tsx";
import type { ResultsProps } from "../types.ts";
import { readReport } from "./server.ts";

/** The detail of Datos registrales: the one PDF of each person (design/datos-registrales/02). */
export function DatosRegistralesResults({ run, estado }: ResultsProps) {
  const files = run.jobs.filter((job) => readReport(job) !== null).length;
  const filters = phaseFilters(run);
  const chosen = chosenFilter(filters, estado);
  return (
    <RunPage run={run}>
      <RunSummary run={run}>
        <PeopleItems run={run} />
        <SummaryItem
          label="Se guardan"
          value={
            <>
              <span className="tabular-nums">183</span> días
            </>
          }
          note="Desde la descarga"
        />
      </RunSummary>
      <RunFiles run={run} files={files} filesText={`${files} PDF`} />
      <RunFilters run={run} filters={filters} chosen={chosen} />
      <JobsTable
        run={run}
        jobs={run.jobs.filter(chosen.test)}
        title="Datos registrales en PDF"
        results={(job) => {
          if (job.phase !== "done") {
            return <PendingPdf title="Datos registrales" working={job.phase === "down"} />;
          }
          const report = readReport(job);
          return report ? <ReportCard job={job} report={report} /> : null;
        }}
      />
    </RunPage>
  );
}

/** The PDF: name, size, deletion date and the download. */
function ReportCard({ job, report }: { job: GestionJobView; report: GestionJobFile }) {
  return (
    <div className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 rounded-lg border border-border bg-card px-2.5 py-2">
      <FileIcon className="size-4 self-start text-primary" aria-hidden="true" />
      <span className="font-semibold">Datos registrales</span>
      <span className="col-start-3 row-span-3 row-start-1 self-center">
        <a
          href={`/api/artifacts/${report.id}`}
          download
          aria-label={`Descargar PDF de Datos registrales de ${job.personName}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <DownloadIcon aria-hidden="true" />
          PDF
        </a>
      </span>
      <span className="col-start-2 font-mono text-[13px] [overflow-wrap:anywhere]">
        {report.fileName}
      </span>
      <span className="col-start-2 text-[13px] text-muted-foreground">
        PDF
        {" · "}
        <span className="tabular-nums">{formatSize(report.sizeBytes)}</span>
        {report.deleteAfter ? (
          <>
            {" · Se borra el "}
            <span className="tabular-nums">{isoToDisplay(report.deleteAfter)}</span>
          </>
        ) : null}
      </span>
    </div>
  );
}
