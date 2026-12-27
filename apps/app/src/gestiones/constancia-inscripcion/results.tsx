import { buttonVariants } from "@arquita/ui/components/button";
import { TriangleAlert } from "@arquita/ui/components/icons";
import { InfoPopover } from "@arquita/ui/components/popover";
import Link from "next/link";

import { MonotributistaPill } from "@/components/constancia-status";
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
import { DownloadIcon, FileIcon } from "@/components/gestion-icons";
import { clientEditHref } from "@/lib/client-origin";
import { isoToDisplay } from "@/lib/gestion-states";
import type { GestionJobView } from "@/lib/gestiones";

import { PendingPdf } from "../sistema-registral-results.tsx";
import type { ResultsProps } from "../types.ts";
import { loadConstancias, type ConstanciaJob, type DocumentView } from "./server.ts";

/** The detail of the constancia: its PDFs, with vigencia and verificador, and the notices. */
export async function constanciaResults({ run, estado }: ResultsProps) {
  const constancias = await loadConstancias(run.jobs);
  const of = (job: GestionJobView) => constancias.get(job.id)!;
  const files = [...constancias.values()]
    .flatMap(({ documents }) => documents)
    .filter((doc) => doc.artifactId !== null).length;
  const filters = [
    ...phaseFilters(run),
    {
      value: "warn",
      label: "Con aviso",
      test: (job: GestionJobView) => of(job).notice !== null,
      // The link says `warn` and the page only understands `aviso`: known, not fixed yet.
      param: "aviso",
    },
  ];
  const chosen = chosenFilter(filters, estado);
  return (
    <RunPage run={run}>
      <RunSummary run={run}>
        <SummaryItem
          label="Monotributistas detectados"
          value={run.jobs.filter((job) => of(job).monotributista).length}
          numeric
        />
        <PeopleItems run={run} />
      </RunSummary>
      <RunFiles run={run} files={files} filesText={`${files} PDF`} />
      <RunFilters run={run} filters={filters} chosen={chosen} />
      <JobsTable
        run={run}
        jobs={run.jobs.filter(chosen.test)}
        title={
          <span className="inline-flex items-center gap-1">
            Constancias en PDF
            <InfoPopover>
              El verificador es el número que ARCA imprime en la constancia: sirve para comprobar
              que es auténtica.
            </InfoPopover>
          </span>
        }
        pill={(job) =>
          of(job).monotributista ? (
            <span className="mt-1 block">
              <MonotributistaPill why="constancia" />
            </span>
          ) : null
        }
        notice={(job) => <Notice job={job} notice={of(job).notice} />}
        results={(job) => (
          <div className="flex flex-col gap-2">
            {of(job).documents.map((doc) => (
              <DocumentCard key={doc.kind} job={job} doc={doc} />
            ))}
          </div>
        )}
      />
    </RunPage>
  );
}

const NOTICES = {
  unmarked: {
    title: "No está marcado como monotributista",
    body: "Actualizá su condición IVA.",
  },
  marked: {
    title: "Marcado como monotributista, pero ARCA no lo muestra como monotributista",
    body: "Revisá su condición IVA.",
  },
} as const;

/** Informative mismatch between the client's marking and ARCA (S6); the job stays successful. */
function Notice({ job, notice: kind }: { job: GestionJobView; notice: ConstanciaJob["notice"] }) {
  if (!kind) return null;
  const notice = NOTICES[kind];
  return (
    <div
      role="note"
      className="mt-2 flex max-w-[44ch] items-start gap-2 rounded-md border border-border-strong bg-accent px-2.5 py-2 text-[13px]"
    >
      <TriangleAlert className="mt-0.5 size-4 flex-none text-primary" aria-hidden="true" />
      <div>
        <b className="block font-semibold">{notice.title}</b>
        {notice.body}{" "}
        <Link
          href={clientEditHref(job.clientId, "ficha")}
          className="font-semibold text-primary underline-offset-2 hover:underline"
        >
          Editar cliente
        </Link>
      </div>
    </div>
  );
}

/** One PDF of a job: title, vigencia, verificador and the download. */
function DocumentCard({ job, doc }: { job: GestionJobView; doc: DocumentView }) {
  if (doc.state !== "done") return <PendingPdf title={doc.title} working={doc.state === "doing"} />;
  // A finished PDF without its artifact was removed by retention (S8): it disappears.
  if (doc.artifactId === null) return null;
  return (
    <div className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 rounded-lg border border-border bg-card px-2.5 py-2">
      <FileIcon className="size-4 self-start text-primary" aria-hidden="true" />
      <span className="font-semibold">{doc.title}</span>
      <span className="col-start-3 row-span-2 row-start-1 self-center">
        <a
          href={`/api/artifacts/${doc.artifactId}`}
          download
          aria-label={`Descargar PDF de ${doc.title}, ${job.personName}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <DownloadIcon aria-hidden="true" />
          PDF
        </a>
      </span>
      <span className="col-start-2 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-muted-foreground">
        <span>
          Vigente hasta{" "}
          <b className="font-semibold text-foreground tabular-nums">
            {doc.validUntil ? isoToDisplay(doc.validUntil) : "—"}
          </b>
        </span>
        <span>
          Verificador{" "}
          <span className="font-mono text-foreground tabular-nums">{doc.verifier ?? "—"}</span>
        </span>
      </span>
    </div>
  );
}
