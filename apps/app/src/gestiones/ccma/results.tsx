import { ccmaMonthCount } from "@arquita/arca/operations/ccma";
import { Badge } from "@arquita/ui/components/badge";
import { buttonVariants } from "@arquita/ui/components/button";
import { CircleX, Info, LoaderCircle } from "@arquita/ui/components/icons";

import {
  chosenFilter,
  FilesDeleted,
  formatSize,
  JobNote,
  phaseFilters,
  ResultsRow,
  ResultsTable,
  RetryJob,
  RunFiles,
  RunFilters,
  RunPage,
  RunSummary,
  SummaryItem,
} from "@/components/gestion-detail";
import { CircleCheckIcon, DownloadIcon, FileIcon, SheetIcon } from "@/components/gestion-icons";
import { PhaseBadge } from "@/components/gestion-status";
import { isoToDisplay } from "@/lib/gestion-states";
import type { GestionDetail, GestionJobView } from "@/lib/gestiones";

import type { ResultsProps } from "../types.ts";
import {
  CCMA_OUTPUT_LABELS,
  CCMA_STATE_LABELS,
  ccmaCalculationText,
  ccmaCountsText,
  ccmaJobState,
  ccmaMonthsText,
  ccmaOutputsLabel,
  ccmaPeriodText,
  countCcmaStates,
  NO_CCMA_NOTE,
} from "./run.ts";
import { readCalculationDates, readFiles, readParams, type CcmaFileView } from "./server.ts";

/** «Sin CCMA» is its own state, not a failure (design/ccma/04-gestion-ccma.html). */
const withoutCcma = (job: GestionJobView) => ccmaJobState(job) === "no-ccma";

/** The detail of CCMA: the debt of each person at the day it ran, in Excel and PDF. */
export function CcmaResults({ run, estado }: ResultsProps) {
  const files = run.jobs.reduce((sum, job) => sum + readFiles(job).length, 0);
  const filters = [
    ...phaseFilters(run, { done: "Completados", fail: "Fallidos" }, withoutCcma),
    { value: "sin-ccma", label: "Sin CCMA", test: withoutCcma },
  ];
  const chosen = chosenFilter(filters, estado);
  return (
    <RunPage run={run}>
      <RunSummary run={run} excused={withoutCcma}>
        <CcmaItems run={run} />
      </RunSummary>
      <RunFiles run={run} files={files} excused={withoutCcma} />
      <RunFilters run={run} filters={filters} chosen={chosen} />
      <CcmaTable run={run} jobs={run.jobs.filter(chosen.test)} />
    </RunPage>
  );
}

/** Período, Fecha de cálculo, Salida and Trabajos. */
function CcmaItems({ run }: { run: GestionDetail }) {
  const params = readParams(run.params);
  const outputs = params?.outputs ?? [];
  const calculation = ccmaCalculationText(readCalculationDates(run.jobs));
  const counts = countCcmaStates(run.jobs);
  return (
    <>
      <SummaryItem
        label="Período"
        value={params ? ccmaPeriodText(params.periodFrom, params.periodTo) : "—"}
        note={params ? ccmaMonthsText(ccmaMonthCount(params)) : undefined}
        numeric
      />
      <SummaryItem
        label="Fecha de cálculo"
        value={calculation ?? "—"}
        note={calculation ? "El día en que corrió" : "El día en que corre cada trabajo"}
        numeric
      />
      <SummaryItem
        label="Salida"
        value={ccmaOutputsLabel(outputs)}
        note={outputs.length > 1 ? "Uno de cada por persona" : "Uno por persona"}
      />
      <SummaryItem label="Trabajos" value={counts.all} note={ccmaCountsText(counts)} numeric />
    </>
  );
}

/** One row per person: who, the state and the files (design/ccma/04-gestion-ccma.html). */
function CcmaTable({ run, jobs }: { run: GestionDetail; jobs: readonly GestionJobView[] }) {
  return (
    <ResultsTable
      caption="Resultado por persona"
      titles={["Persona", "Estado", "Archivos"]}
      stateWidth="w-[18%]"
    >
      {jobs.map((job) => {
        const state = ccmaJobState(job);
        return (
          <ResultsRow
            key={job.id}
            who={
              <>
                <b className="block font-semibold [overflow-wrap:anywhere]">{job.personName}</b>
                <span className="font-mono text-[13px] text-muted-foreground tabular-nums">
                  {job.cuit}
                </span>
                {job.own ? null : (
                  <small className="block text-[13px] text-muted-foreground">
                    representada por {job.clientName}
                  </small>
                )}
              </>
            }
            state={<CcmaBadge run={run} job={job} state={state} />}
            // The reason of a failure goes with the files.
            note={state === "fail" || state === "no-ccma" ? null : <JobNote job={job} />}
            results={<CcmaFiles run={run} job={job} state={state} />}
          />
        );
      })}
    </ResultsTable>
  );
}

interface CcmaJobProps {
  run: GestionDetail;
  job: GestionJobView;
  state: ReturnType<typeof ccmaJobState>;
}

function CcmaBadge({ run, job, state }: CcmaJobProps) {
  switch (state) {
    case "done":
      return (
        <Badge variant="success">
          <CircleCheckIcon aria-hidden="true" />
          {CCMA_STATE_LABELS.done}
        </Badge>
      );
    case "fail":
      return (
        <Badge variant="failed">
          <CircleX aria-hidden="true" />
          {CCMA_STATE_LABELS.fail}
        </Badge>
      );
    case "no-ccma":
      return (
        <Badge variant="queued">
          <Info aria-hidden="true" />
          {CCMA_STATE_LABELS["no-ccma"]}
        </Badge>
      );
    default:
      return <PhaseBadge phase={job.phase} operation={run.operationId} />;
  }
}

function CcmaFiles({ run, job, state }: CcmaJobProps) {
  if (state === "no-ccma") {
    return <p className="text-[13px] text-muted-foreground">{NO_CCMA_NOTE}</p>;
  }
  if (state === "fail") {
    return (
      <div className="flex flex-col items-start gap-2.5">
        <JobNote job={job} />
        {job.retryable ? <RetryJob run={run} job={job} /> : null}
      </div>
    );
  }
  if (job.filesDeleted) {
    return <FilesDeleted />;
  }
  if (state !== "done") {
    return (
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
        {state === "down" ? (
          <>
            <LoaderCircle
              className="size-3.5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            Calculando la deuda…
          </>
        ) : (
          "Pendiente"
        )}
      </span>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {readFiles(job).map((file) => (
        <CcmaFileCard key={file.id} file={file} />
      ))}
    </div>
  );
}

function CcmaFileCard({ file }: { file: CcmaFileView }) {
  const Icon = file.output === "xlsx" ? SheetIcon : FileIcon;
  return (
    <div className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 rounded-lg border border-border bg-card px-2.5 py-2">
      <Icon className="size-4 self-start text-primary" aria-hidden="true" />
      <b className="font-mono text-[13px] font-semibold [overflow-wrap:anywhere]">
        {file.fileName}
      </b>
      <span className="col-start-3 row-span-2 row-start-1 self-center @max-md:col-start-2 @max-md:row-span-1 @max-md:row-start-3 @max-md:mt-1.5">
        <a
          href={`/api/artifacts/${file.id}`}
          download
          aria-label={`Descargar ${file.fileName}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <DownloadIcon aria-hidden="true" />
          Descargar
        </a>
      </span>
      <small className="col-start-2 text-[13px] text-muted-foreground">
        {CCMA_OUTPUT_LABELS[file.output]} ·{" "}
        <span className="tabular-nums">{formatSize(file.sizeBytes)}</span>
        {file.deleteAfter ? (
          <>
            {" · se borra el "}
            <span className="tabular-nums">{isoToDisplay(file.deleteAfter)}</span>
          </>
        ) : null}
      </small>
    </div>
  );
}
