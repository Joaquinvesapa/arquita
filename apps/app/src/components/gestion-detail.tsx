import { buttonVariants } from "@arquita/ui/components/button";
import { Info } from "@arquita/ui/components/icons";
import { cn } from "@arquita/ui/lib/utils";
import Link from "next/link";
import type * as React from "react";

import { BackLink } from "@/components/back-link";
import { Breadcrumb } from "@/components/breadcrumb";
import { ArchiveIcon, ArrowRightIcon } from "@/components/gestion-icons";
import { GestionLive } from "@/components/gestion-live";
import { GestionRetry } from "@/components/gestion-retry";
import { OverallBadge, PhaseBadge, ProgressBar, progressTone } from "@/components/gestion-status";
import { gestionMeta, operationTitle, phaseLabel } from "@/gestiones/metas";
import { formatDateTime } from "@/lib/client-labels";
import { clientEditHref } from "@/lib/client-origin";
import { formatEstimate } from "@/lib/gestion-form";
import { jobMessage, PHASES } from "@/lib/gestion-states";
import type { GestionDetail, GestionJobView } from "@/lib/gestiones";
import { FILES_DELETED_LABEL, filesDeletedCallout } from "@/lib/retention-copy";

/*
 * The shared parts of a gestión's detail (/gestiones/[id]). Each gestión composes them in its
 * results.tsx: RunPage around RunSummary, RunFiles, RunFilters and its table (JobsTable, or its
 * own).
 */

export const TH = "border-b border-border px-5 py-3 font-semibold";
const PILL =
  "inline-flex items-center rounded-full border border-border-strong bg-secondary px-2 py-px text-xs font-semibold whitespace-nowrap text-muted-foreground";

/** A failed job that is not a failure for the accountant (CCMA's «Sin CCMA»). */
type Excused = (job: GestionJobView) => boolean;
const NOBODY: Excused = () => false;

/** Breadcrumb, title and state, around the parts of a detail. */
export function RunPage({ run, children }: { run: GestionDetail; children: React.ReactNode }) {
  const title = operationTitle(run.operationId, run.operationLabel);
  const [launchedDate = "", launchedTime = ""] = formatDateTime(run.createdAt).split(" ");
  return (
    <div className="mx-auto flex max-w-[1180px] flex-col pb-10">
      <GestionLive active={run.progress.active > 0} />
      <Breadcrumb
        items={[
          { label: "Gestiones", href: "/gestiones" },
          { label: `${title} · ${launchedDate}` },
        ]}
      />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <BackLink href="/gestiones" label="Volver a Gestiones" />
          <div>
            <h1 className="text-3xl font-semibold">{title}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-2.5 text-muted-foreground">
              <span>
                Lanzada el {launchedDate} a las {launchedTime} por {run.launchedBy}
              </span>
              <OverallBadge state={run.state} />
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href={`/servicios/${run.operationId}`}
            className={buttonVariants({ variant: "outline" })}
          >
            Volver a lanzar
          </Link>
        </div>
      </header>

      {children}
    </div>
  );
}

/** One figure of the summary. */
export function SummaryItem({
  label,
  value,
  note,
  numeric = false,
}: {
  label: string;
  value: React.ReactNode;
  note?: string;
  numeric?: boolean;
}) {
  return (
    <div>
      <dt className="text-[13px] font-semibold text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5", numeric && "tabular-nums")}>{value}</dd>
      {note ? <dd className="text-[13px] text-muted-foreground">{note}</dd> : null}
    </div>
  );
}

/** How many clients and persons the run has. */
export function PeopleItems({ run }: { run: GestionDetail }) {
  return (
    <>
      <SummaryItem label="Clientes" value={run.clients} numeric />
      <SummaryItem label="Personas (trabajos)" value={run.progress.total} numeric />
    </>
  );
}

/** The card at the top: the figures of the gestión (`children`) and the progress. */
export function RunSummary({
  run,
  kinds = 2,
  excused = NOBODY,
  children,
}: {
  run: GestionDetail;
  /** Downloads per person, for the estimate; the same default as `useLauncher`. */
  kinds?: number;
  excused?: Excused;
  children: React.ReactNode;
}) {
  const { total, done, active } = run.progress;
  const failures = realFailures(run, excused);
  const waiting = run.jobs.filter((job) => job.phase !== "done" && job.phase !== "fail");
  const remaining = {
    clients: new Set(waiting.map((job) => job.clientId)).size,
    persons: waiting.length,
    kinds,
  };
  const estimate = gestionMeta(run.operationId).estimate(remaining);
  const help =
    active > 0
      ? estimate
        ? remainingText(formatEstimate(estimate, remaining))
        : ""
      : failures > 0
        ? `${failures} ${failures === 1 ? "trabajo falló" : "trabajos fallaron"}`
        : "Terminó sin fallas";
  return (
    <section
      aria-labelledby="sum-t"
      className="mt-6 rounded-[10px] border border-border bg-card p-5"
    >
      <h2 id="sum-t" className="sr-only">
        Resumen de la gestión
      </h2>
      <dl className="grid gap-x-7 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">{children}</dl>
      <div className="mt-5 border-t border-border pt-4.5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-3">
          <b className="text-xl font-semibold tabular-nums">
            {done} de {total} trabajos listos
          </b>
          <span className="text-[13px] text-muted-foreground">{help}</span>
        </div>
        <ProgressBar
          done={done}
          total={total}
          label="Avance de la gestión"
          tone={progressTone(run.state)}
          thick
        />
      </div>
      {active > 0 ? (
        <p className="mt-2.5 text-[13px] text-muted-foreground">Podés cerrar esta pantalla.</p>
      ) : null}
    </section>
  );
}

/** «Quedan 1 min a 2 min aproximados», «Queda 1 min aproximado». */
function remainingText(estimate: string): string {
  return estimate === "1 min" ? `Queda ${estimate} aproximado` : `Quedan ${estimate} aproximados`;
}

function realFailures(run: GestionDetail, excused: Excused): number {
  return run.progress.failed - run.jobs.filter(excused).length;
}

/** Why some failures are not retried, and what the accountant can do about it. */
function blockedNote(run: GestionDetail, excused: Excused): string | null {
  const blocked = realFailures(run, excused) - run.retryableJobs;
  if (blocked === 0) return null;
  // Only failures with a clave or relations cause are the accountant's to fix.
  const fixable = run.jobs.filter(
    (job) => job.phase === "fail" && !excused(job) && !job.retryable && job.advice !== null,
  );
  const reason =
    fixable.length !== blocked
      ? "el motivo está en la lista"
      : fixable.every((job) => job.advice === "clave")
        ? `corregí ${blocked === 1 ? "su clave" : "sus claves"}`
        : "corregí su clave o sus relaciones";
  return `${blocked} ${blocked === 1 ? "no se reintenta" : "no se reintentan"}: ${reason}.`;
}

/** The download of everything, the retry, and the notice of the deleted files. */
export function RunFiles({
  run,
  files,
  filesText = `${files} ${files === 1 ? "archivo" : "archivos"}`,
  excused = NOBODY,
}: {
  run: GestionDetail;
  /** Files of the finished jobs: what "Descargar todo (ZIP)" holds. */
  files: number;
  filesText?: string;
  excused?: Excused;
}) {
  const { active } = run.progress;
  const note = blockedNote(run, excused);
  return (
    <>
      {run.filesDeletedJobs > 0 ? (
        <FilesDeletedCallout operationId={run.operationId} onlySome={files > 0} />
      ) : null}

      <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
        {/* Nothing left to zip after the cleanup: no button, the callout says why. */}
        {files === 0 && run.filesDeletedJobs > 0 ? null : (
          <div>
            {files > 0 ? (
              <a
                href={`/api/artifacts/runs/${run.id}/zip`}
                download
                className={buttonVariants({
                  variant: active > 0 ? "outline" : "default",
                  size: "lg",
                })}
              >
                <ArchiveIcon aria-hidden="true" />
                Descargar todo (ZIP)
              </a>
            ) : (
              <button
                type="button"
                disabled
                className={buttonVariants({ variant: "outline", size: "lg" })}
              >
                <ArchiveIcon aria-hidden="true" />
                Descargar todo (ZIP)
              </button>
            )}
            <p className="mt-1.5 text-[13px] text-muted-foreground tabular-nums">{filesText}</p>
          </div>
        )}
        {realFailures(run, excused) > 0 && active === 0 ? (
          <div>
            <GestionRetry runId={run.id} count={run.retryableJobs} />
            {note ? (
              <p className="mt-1.5 max-w-[46ch] text-[13px] text-muted-foreground">{note}</p>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}

export interface JobFilter {
  /** As the URL says it: `?estado=<value>`. */
  value: string;
  label: string;
  test: (job: GestionJobView) => boolean;
}

/** Every job, and the jobs of each state. */
export function phaseFilters(
  run: GestionDetail,
  labels: { done: string; fail: string } = { done: "Listos", fail: "Fallaron" },
  excused: Excused = NOBODY,
): JobFilter[] {
  return [
    { value: "all", label: "Todos", test: () => true },
    ...PHASES.map((phase): JobFilter => ({
      value: phase,
      label:
        phase === "done" || phase === "fail" ? labels[phase] : phaseLabel(phase, run.operationId),
      test: (job) => job.phase === phase && !(phase === "fail" && excused(job)),
    })),
  ];
}

/** The filter the URL asks for; every job when it asks for none of them. */
export function chosenFilter(filters: readonly JobFilter[], estado: string | undefined): JobFilter {
  return filters.find(({ value }) => value === estado) ?? filters[0]!;
}

export function RunFilters({
  run,
  filters,
  chosen,
}: {
  run: GestionDetail;
  filters: readonly JobFilter[];
  chosen: JobFilter;
}) {
  const shown = filters
    .map((filter) => ({ ...filter, count: run.jobs.filter(filter.test).length }))
    .filter(({ value, count }) => value === "all" || count > 0 || value === chosen.value);
  return (
    <nav aria-label="Filtrar trabajos por estado" className="mt-4.5 flex flex-wrap gap-2">
      {shown.map(({ value, label, count }) => (
        <Link
          key={value}
          href={value === "all" ? `/gestiones/${run.id}` : `/gestiones/${run.id}?estado=${value}`}
          aria-current={chosen.value === value ? "true" : undefined}
          className={cn(
            "inline-flex min-h-9 items-center gap-2 rounded-full border border-border-strong bg-card px-3 py-1 text-sm hover:bg-secondary",
            chosen.value === value && "border-primary bg-accent font-semibold",
          )}
        >
          {label} <span className="text-muted-foreground tabular-nums">{count}</span>
        </Link>
      ))}
    </nav>
  );
}

/** One row per client and person: who, the state and the results of the gestión. */
export function JobsTable({
  run,
  jobs,
  title,
  pill,
  notice,
  results,
}: {
  run: GestionDetail;
  jobs: readonly GestionJobView[];
  /** Of the results column. */
  title: React.ReactNode;
  /** Under the person. */
  pill?: (job: GestionJobView) => React.ReactNode;
  /** Under the state. */
  notice?: (job: GestionJobView) => React.ReactNode;
  /** Of a job that did not fail and keeps its files. */
  results: (job: GestionJobView) => React.ReactNode;
}) {
  return (
    <table className="mt-3.5 w-full table-fixed border-collapse border border-border bg-card">
      <caption className="sr-only">Trabajos de la gestión: uno por cliente y persona</caption>
      <thead>
        <tr className="bg-secondary text-left text-xs tracking-wider text-muted-foreground uppercase">
          <th scope="col" className={cn(TH, "w-[30%]")}>
            Cliente → persona
          </th>
          <th scope="col" className={cn(TH, "w-[30%]")}>
            Estado
          </th>
          <th scope="col" className={TH}>
            {title}
          </th>
        </tr>
      </thead>
      <tbody>
        {jobs.map((job) => (
          <tr key={job.id} className="border-b border-border align-top last:border-b-0">
            <td className="px-5 py-3.5">
              <Who job={job} pill={pill?.(job)} />
            </td>
            <td className="px-5 py-3.5">
              <PhaseBadge phase={job.phase} operation={run.operationId} />
              <JobNote job={job} notice={notice?.(job)} />
              {job.retryable ? (
                <div className="mt-2">
                  <RetryJob run={run} job={job} />
                </div>
              ) : null}
            </td>
            <td className="px-5 py-3.5">
              <Results job={job} results={results} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Who({ job, pill }: { job: GestionJobView; pill?: React.ReactNode }) {
  if (job.own) {
    return (
      <div>
        <b className="block font-semibold [overflow-wrap:anywhere]">{job.clientName}</b>
        <span className="font-mono text-[13px] text-muted-foreground tabular-nums">{job.cuit}</span>
        {pill}
      </div>
    );
  }
  return (
    <div>
      <b className="block font-semibold [overflow-wrap:anywhere]">{job.clientName}</b>
      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        <ArrowRightIcon className="size-3.5" aria-hidden="true" />
        <span>{job.personName}</span>
        <span className={PILL}>Representada</span>
      </span>
      <span className="font-mono text-[13px] text-muted-foreground tabular-nums">{job.cuit}</span>
      {pill}
    </div>
  );
}

export function JobNote({ job, notice = null }: { job: GestionJobView; notice?: React.ReactNode }) {
  const message = jobMessage(job.phase, job.retrying, job.error);
  if (!message) return notice;
  const failed = job.phase === "fail";
  return (
    <>
      <span
        className={cn(
          "mt-1.5 block max-w-[44ch] text-[13px]",
          failed ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {message}
        {failed && job.advice ? (
          <>
            {" "}
            <Link
              href={
                job.advice === "clave"
                  ? clientEditHref(job.clientId, "ficha")
                  : `/clientes/${job.clientId}`
              }
              className="font-semibold text-primary underline-offset-2 hover:underline"
            >
              {job.advice === "clave" ? "Ir a la ficha" : "Ir a las relaciones"}
            </Link>
          </>
        ) : null}
      </span>
      {notice}
    </>
  );
}

/** Retries one job. */
export function RetryJob({ run, job }: { run: GestionDetail; job: GestionJobView }) {
  return (
    <GestionRetry
      runId={run.id}
      count={1}
      job={{ id: job.id, label: `${job.clientName} → ${job.personName}` }}
    />
  );
}

function FilesDeletedCallout({
  operationId,
  onlySome,
}: {
  operationId: string;
  onlySome: boolean;
}) {
  const callout = filesDeletedCallout(operationId, onlySome);
  return (
    <div className="mt-4 flex gap-3 rounded-[10px] border border-border-strong bg-accent px-4 py-3.5">
      <Info className="mt-0.5 size-5 flex-none text-primary" aria-hidden="true" />
      <div>
        <b className="block font-semibold">{callout.title}</b>
        <span className="text-sm text-muted-foreground">
          {callout.body}{" "}
          <Link
            href={callout.link.href}
            className="font-semibold text-primary underline-offset-2 hover:underline"
          >
            {callout.link.label}
          </Link>
        </span>
      </div>
    </div>
  );
}

function Results({
  job,
  results,
}: {
  job: GestionJobView;
  results: (job: GestionJobView) => React.ReactNode;
}) {
  if (job.phase === "fail") {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">—</span>
        <span className="sr-only">Sin archivos</span>
      </span>
    );
  }
  if (job.filesDeleted) return <FilesDeleted />;
  return results(job);
}

/** In place of the files of a job when the retention cleanup deleted them. */
export function FilesDeleted() {
  return <span className="text-muted-foreground">{FILES_DELETED_LABEL}</span>;
}

/** "41 KB", "1,2 MB": the size line of a file card. */
export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
