import { Badge } from "@gestion-arca/ui/components/badge";
import { buttonVariants } from "@gestion-arca/ui/components/button";
import {
  ArrowLeft,
  CircleX,
  Clock,
  Info,
  LoaderCircle,
  TriangleAlert,
} from "@gestion-arca/ui/components/icons";
import { cn } from "@gestion-arca/ui/lib/utils";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumb } from "@/components/breadcrumb";
import { MonotributistaPill } from "@/components/constancia-status";
import {
  ArchiveIcon,
  ArrowRightIcon,
  CircleCheckIcon,
  DownloadIcon,
  FileIcon,
  SheetIcon,
} from "@/components/gestion-icons";
import { GestionLive } from "@/components/gestion-live";
import { GestionRetry } from "@/components/gestion-retry";
import { OverallBadge, PhaseBadge, ProgressBar, progressTone } from "@/components/gestion-status";
import { formatDateTime } from "@/lib/client-labels";
import { clientEditHref } from "@/lib/client-origin";
import { estimateSeconds, formatEstimate } from "@/lib/gestion-form";
import {
  CCMA_OUTPUT_LABELS,
  CCMA_STATE_LABELS,
  ccmaCalculationText,
  ccmaCountsText,
  ccmaJobState,
  ccmaMonthsText,
  ccmaOutputsLabel,
  ccmaPeriodText,
  CONSTANCIA_OPERATION_ID,
  countByPhase,
  countCcmaStates,
  NO_CCMA_NOTE,
  DATOS_REGISTRALES_OPERATION_ID,
  estimateConstanciaSeconds,
  estimateDatosRegistralesSeconds,
  isoToDisplay,
  jobMessage,
  kindsLabel,
  operationTitle,
  PHASES,
  phaseLabel,
  type Phase,
} from "@/lib/gestion-states";
import {
  getGestion,
  type GestionCcmaFileView,
  type GestionDetail,
  type GestionDocumentView,
  type GestionJobView,
  type GestionKindView,
  type GestionReportView,
} from "@/lib/gestiones";
import { FILES_DELETED_LABEL, filesDeletedCallout } from "@/lib/retention-copy";
import { serviceDisplayTitle } from "@/lib/services-catalog";
import { requireUser } from "@/lib/session";

const KIND_TITLES = { emitidos: "Emitidos", recibidos: "Recibidos" } as const;
const TH = "border-b border-border px-5 py-3 font-semibold";
const PILL =
  "inline-flex items-center rounded-full border border-border-strong bg-secondary px-2 py-px text-xs font-semibold whitespace-nowrap text-muted-foreground";

type Filter = Phase | "all" | "warn" | "sin-ccma";

function parseFilter(
  value: string | string[] | undefined,
  constancia: boolean,
  ccma = false,
): Filter {
  const first = Array.isArray(value) ? value[0] : value;
  if (constancia && first === "aviso") return "warn";
  if (ccma && first === "sin-ccma") return "sin-ccma";
  return PHASES.find((phase) => phase === first) ?? "all";
}

export default async function GestionPage({ params, searchParams }: PageProps<"/gestiones/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const detail = await getGestion(user.id, id);
  if (!detail) notFound();

  const constancia = detail.operationId === CONSTANCIA_OPERATION_ID;
  const datos = detail.operationId === DATOS_REGISTRALES_OPERATION_ID;
  // CCMA: «Sin CCMA» is its own state, not a failure (design/ccma/04-gestion-ccma.html).
  const ccma = detail.ccma;
  const title = operationTitle(detail.operationId, detail.operationLabel);
  const filter = parseFilter((await searchParams).estado, constancia, ccma !== null);
  const phases = detail.jobs.map((job) => job.phase);
  const noCcmaJobs = detail.jobs.filter((job) => job.noCcma).length;
  const byPhase = countByPhase(phases);
  const counts = {
    ...byPhase,
    fail: byPhase.fail - noCcmaJobs,
    warn: detail.jobs.filter((j) => j.notice).length,
    "sin-ccma": noCcmaJobs,
  };
  const ccmaCounts = ccma
    ? countCcmaStates(
        detail.jobs.map((job) => ({
          phase: job.phase,
          errorCode: job.noCcma ? "NO_CCMA" : null,
        })),
      )
    : null;
  const { total, done, failed, active } = detail.progress;
  const rows = detail.jobs.filter((job) =>
    filter === "all"
      ? true
      : filter === "warn"
        ? job.notice !== null
        : filter === "sin-ccma"
          ? job.noCcma
          : job.phase === filter && !(filter === "fail" && job.noCcma),
  );
  const monotributistas = detail.jobs.filter((job) => job.phase === "done" && job.monotributista);
  const [launchedDate = "", launchedTime = ""] = formatDateTime(detail.createdAt).split(" ");
  // «Sin CCMA» jobs need nothing from the accountant: they are not counted as blocked failures.
  const blocked = failed - noCcmaJobs - detail.retryableJobs;
  // Only failures with a clave or relations cause are the accountant's to fix.
  const blockedByAccountant = detail.jobs.filter(
    (job) => job.phase === "fail" && !job.noCcma && !job.retryable && job.advice !== null,
  ).length;
  const realFailures = failed - noCcmaJobs;

  const waiting = detail.jobs.filter((job) => job.phase !== "done" && job.phase !== "fail");
  const remaining = {
    clients: new Set(waiting.map((job) => job.clientId)).size,
    persons: waiting.length,
    kinds: detail.kinds.length || 1,
  };
  const remainingEstimate = constancia
    ? estimateConstanciaSeconds(remaining)
    : datos || ccma
      ? estimateDatosRegistralesSeconds(remaining)
      : estimateSeconds(remaining);

  const help =
    active > 0
      ? remainingEstimate
        ? `Quedan ${formatEstimate(remainingEstimate, remaining)} aproximados`
        : ""
      : realFailures > 0
        ? `${realFailures} ${realFailures === 1 ? "trabajo falló" : "trabajos fallaron"}`
        : "Terminó sin fallas";

  const filterLabels: [Filter, string][] = ccma
    ? [
        ["all", "Todos"],
        ["queue", phaseLabel("queue")],
        ["turn", phaseLabel("turn")],
        ["login", phaseLabel("login")],
        ["down", phaseLabel("down", detail.operationId)],
        ["done", "Completados"],
        ["fail", "Fallidos"],
        ["sin-ccma", "Sin CCMA"],
      ]
    : [
        ["all", "Todos"],
        ["queue", phaseLabel("queue")],
        ["turn", phaseLabel("turn")],
        ["login", phaseLabel("login")],
        ["down", phaseLabel("down", detail.operationId)],
        ["done", "Listos"],
        ["fail", "Fallaron"],
        ...(constancia ? ([["warn", "Con aviso"]] as [Filter, string][]) : []),
      ];

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col pb-10">
      <GestionLive active={active > 0} />
      <Breadcrumb
        items={[
          { label: "Gestiones", href: "/gestiones" },
          { label: `${title} · ${launchedDate}` },
        ]}
      />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">{title}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-2.5 text-muted-foreground">
            <span>
              Lanzada el {launchedDate} a las {launchedTime} por {detail.launchedBy}
            </span>
            <OverallBadge state={detail.state} />
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href={`/servicios/${detail.operationId}`}
            className={buttonVariants({ variant: "outline" })}
          >
            Volver a lanzar {serviceDisplayTitle(detail.operationId, detail.operationLabel)}
          </Link>
          <Link href="/gestiones" className={buttonVariants({ variant: "outline" })}>
            <ArrowLeft aria-hidden="true" />
            Volver a Gestiones
          </Link>
        </div>
      </header>

      <section
        aria-labelledby="sum-t"
        className="mt-6 rounded-[10px] border border-border bg-card p-5"
      >
        <h2 id="sum-t" className="sr-only">
          Resumen de la gestión
        </h2>
        <dl className="grid gap-x-7 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          {ccma && ccmaCounts ? (
            <CcmaSummary ccma={ccma} counts={ccmaCounts} />
          ) : datos ? (
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">Qué se descarga</dt>
              <dd className="mt-0.5">Datos registrales</dd>
              <dd className="text-[13px] text-muted-foreground">
                El reporte de ARCA en PDF, tal cual lo exporta
              </dd>
            </div>
          ) : constancia ? (
            <>
              <div>
                <dt className="text-[13px] font-semibold text-muted-foreground">Qué se descarga</dt>
                <dd className="mt-0.5">Constancia de inscripción</dd>
                <dd className="text-[13px] text-muted-foreground">
                  PDF oficial de ARCA, sin período
                </dd>
              </div>
              <div>
                <dt className="text-[13px] font-semibold text-muted-foreground">
                  Monotributistas detectados
                </dt>
                <dd className="mt-0.5 tabular-nums">{monotributistas.length}</dd>
                <dd className="text-[13px] text-muted-foreground">
                  {monotributistas.length === 1
                    ? "Con su constancia de Opción - Monotributo"
                    : "Cada uno con su constancia de Opción - Monotributo"}
                  {active > 0 ? " · se descubren al entrar a ARCA" : ""}
                </dd>
              </div>
            </>
          ) : (
            <>
              <div>
                <dt className="text-[13px] font-semibold text-muted-foreground">Período</dt>
                <dd className="mt-0.5 tabular-nums">
                  {isoToDisplay(detail.dateFrom)} – {isoToDisplay(detail.dateTo)}
                </dd>
                <dd className="text-[13px] text-muted-foreground">
                  {detail.days} días · ARCA tiene datos hasta ayer
                </dd>
              </div>
              <div>
                <dt className="text-[13px] font-semibold text-muted-foreground">Tipos</dt>
                <dd className="mt-0.5">{kindsLabel(detail.kinds)}</dd>
              </div>
            </>
          )}
          {ccma ? null : (
            <>
              <div>
                <dt className="text-[13px] font-semibold text-muted-foreground">Clientes</dt>
                <dd className="mt-0.5 tabular-nums">{detail.clients}</dd>
              </div>
              <div>
                <dt className="text-[13px] font-semibold text-muted-foreground">
                  Personas (trabajos)
                </dt>
                <dd className="mt-0.5 tabular-nums">{total}</dd>
              </div>
            </>
          )}
          {datos ? (
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">Se guardan</dt>
              <dd className="mt-0.5">
                <span className="tabular-nums">183</span> días
              </dd>
              <dd className="text-[13px] text-muted-foreground">Desde la descarga</dd>
            </div>
          ) : null}
        </dl>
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
            tone={progressTone(detail.state)}
            thick
          />
        </div>
        {active > 0 ? (
          <div className="mt-4 flex gap-3 rounded-[10px] border border-border-strong bg-accent px-4 py-3.5">
            <Clock className="mt-0.5 size-5 flex-none text-primary" aria-hidden="true" />
            <div>
              <b className="block font-semibold">Esto lleva su tiempo, y es a propósito</b>
              <span className="text-sm text-muted-foreground">
                Entramos a ARCA de a un cliente por vez, con 45 a 120 segundos entre ingresos, para
                que no nos tome como un robot. Podés cerrar esta pantalla: la gestión sigue y los
                archivos quedan guardados.
              </span>
            </div>
          </div>
        ) : null}
      </section>

      {detail.filesDeletedJobs > 0 ? (
        <FilesDeletedCallout operationId={detail.operationId} />
      ) : null}

      <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
        {/* Nothing left to zip after the cleanup: no button, the callout says why. */}
        {detail.files === 0 && detail.filesDeletedJobs > 0 ? null : (
          <div>
            {detail.files > 0 ? (
              <a
                href={`/api/artifacts/runs/${detail.id}/zip`}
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
            <p className="mt-1.5 text-[13px] text-muted-foreground">
              {active > 0 ? "Por ahora incluye " : "Incluye "}
              {ccma ? (
                <>
                  <b>
                    {detail.files} {detail.files === 1 ? "archivo" : "archivos"}
                  </b>{" "}
                  de los {done} trabajos completados: {ccmaOutputsLabel(ccma.outputs)}. Cada archivo
                  se guarda 183 días desde su descarga.
                </>
              ) : datos ? (
                <>
                  <b>{detail.files} PDF</b> de los {done} trabajos listos. Cada PDF se guarda 183
                  días desde su descarga.
                </>
              ) : constancia ? (
                <>
                  <b>{detail.files} PDF</b> de los {done} trabajos listos. Cada constancia vale
                  hasta la fecha que dice su vigencia; te avisamos en la ficha del cliente antes de
                  que venza.
                </>
              ) : (
                <>
                  {detail.files} {detail.files === 1 ? "archivo" : "archivos"} de los {done}{" "}
                  trabajos listos: CSV de ARCA y Excel.
                </>
              )}
            </p>
          </div>
        )}
        {realFailures > 0 && active === 0 ? (
          <div>
            <GestionRetry runId={detail.id} count={detail.retryableJobs} />
            <p className="mt-1.5 max-w-[46ch] text-[13px] text-muted-foreground">
              {blocked === 0
                ? "Solo se vuelven a correr los trabajos que fallaron."
                : blockedByAccountant === blocked
                  ? `${blocked} ${blocked === 1 ? "falló por algo que tenés que corregir primero" : "fallaron por algo que tenés que corregir primero"} (clave o relaciones): no se reintentan hasta entonces.`
                  : `${blocked} ${blocked === 1 ? "falló por algo que reintentar no arregla" : "fallaron por algo que reintentar no arregla"}: no se reintentan. El motivo de cada uno está en la lista.`}
            </p>
          </div>
        ) : null}
      </div>

      <nav aria-label="Filtrar trabajos por estado" className="mt-4.5 flex flex-wrap gap-2">
        {filterLabels
          .filter(([value]) => value === "all" || counts[value] > 0 || filter === value)
          .map(([value, label]) => (
            <Link
              key={value}
              href={
                value === "all"
                  ? `/gestiones/${detail.id}`
                  : `/gestiones/${detail.id}?estado=${value}`
              }
              aria-current={filter === value ? "true" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center gap-2 rounded-full border border-border-strong bg-card px-3 py-1 text-sm hover:bg-secondary",
                filter === value && "border-primary bg-accent font-semibold",
              )}
            >
              {label} <span className="text-muted-foreground tabular-nums">{counts[value]}</span>
            </Link>
          ))}
      </nav>

      {ccma ? (
        <CcmaTable runId={detail.id} jobs={rows} operation={detail.operationId} />
      ) : (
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
                {datos
                  ? "Datos registrales en PDF"
                  : constancia
                    ? "Constancias en PDF"
                    : "Comprobantes y archivos"}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((job) => (
              <tr key={job.id} className="border-b border-border align-top last:border-b-0">
                <td className="px-5 py-3.5">
                  <Who job={job} constancia={constancia} />
                </td>
                <td className="px-5 py-3.5">
                  <PhaseBadge phase={job.phase} operation={detail.operationId} />
                  <JobNote job={job} operation={detail.operationId} />
                  {job.retryable ? (
                    <div className="mt-2">
                      <GestionRetry
                        runId={detail.id}
                        count={1}
                        job={{ id: job.id, label: `${job.clientName} → ${job.personName}` }}
                      />
                    </div>
                  ) : null}
                </td>
                <td className="px-5 py-3.5">
                  <Results job={job} constancia={constancia} datos={datos} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-3.5 text-[13px] text-muted-foreground">
        {ccma
          ? "Los archivos se guardan 183 días. El Excel trae una fila por período e impuesto; el PDF es la página «Última deuda calculada» de ARCA."
          : datos
            ? "Cada trabajo es un cliente y una persona. El PDF es el reporte de Datos registrales que exporta ARCA, sin cambios."
            : constancia
              ? "Cada trabajo es un cliente y una persona. El PDF es la constancia que imprime ARCA, sin cambios. El verificador es el número que ARCA imprime en la constancia: sirve para comprobar que es auténtica. Los avisos son informativos: el trabajo se completó igual. ARCA decide quién es monotributista; si lo marcado no coincide, te lo avisamos."
              : "Cada trabajo es un cliente y una persona. Los que comparten cliente comparten el ingreso a ARCA. El CSV es el original de ARCA; el Excel lo generamos nosotros a partir de él."}
      </p>
    </div>
  );
}

function Who({ job, constancia }: { job: GestionJobView; constancia: boolean }) {
  const pill =
    constancia && job.monotributista ? (
      <span className="mt-1 block">
        <MonotributistaPill why="constancia" />
      </span>
    ) : null;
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

const NOTICES = {
  unmarked: {
    title: "No está marcado como monotributista",
    body: "ARCA sí lo muestra como monotributista: bajamos su constancia de Opción - Monotributo. Actualizá su condición IVA en la ficha.",
  },
  marked: {
    title: "Marcado como monotributista, pero ARCA no lo muestra como monotributista",
    body: "Bajamos solo la de Inscripción. Revisá su condición IVA en la ficha.",
  },
} as const;

/** Informative mismatch between the client's marking and ARCA (S6); the job stays successful. */
function Notice({ job }: { job: GestionJobView }) {
  if (!job.notice) return null;
  const notice = NOTICES[job.notice];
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

function JobNote({ job, operation }: { job: GestionJobView; operation: string }) {
  const message = jobMessage(job.phase, job.retrying, job.error, operation);
  if (!message) return <Notice job={job} />;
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
      <Notice job={job} />
    </>
  );
}

function FilesDeletedCallout({ operationId }: { operationId: string }) {
  const callout = filesDeletedCallout(operationId);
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
  constancia,
  datos,
}: {
  job: GestionJobView;
  constancia: boolean;
  datos: boolean;
}) {
  if (job.phase === "fail") return <span className="text-muted-foreground">Sin archivos</span>;
  if (job.filesDeleted) {
    return <span className="text-muted-foreground">{FILES_DELETED_LABEL}</span>;
  }
  if (datos) return job.report ? <ReportCard job={job} report={job.report} /> : null;
  if (constancia) {
    return (
      <div className="flex flex-col gap-2">
        {job.documents.map((doc) => (
          <DocumentCard key={doc.kind} job={job} doc={doc} />
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      {job.kinds.map((kind) => (
        <div key={kind.kind} className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="min-w-[72px] font-semibold">{KIND_TITLES[kind.kind]}</span>
          <KindResult job={job} kind={kind} />
        </div>
      ))}
    </div>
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

/** One PDF of a constancia job: title, vigencia, verificador and the download. */
function DocumentCard({ job, doc }: { job: GestionJobView; doc: GestionDocumentView }) {
  // A finished PDF without its artifact was removed by retention (S8): it disappears.
  if (doc.state === "done" && doc.artifactId === null) return null;
  if (doc.state !== "done" || doc.artifactId === null) {
    return (
      <div className="grid grid-cols-[20px_minmax(0,1fr)] items-center gap-x-2.5 rounded-lg border border-dashed border-border bg-secondary px-2.5 py-2">
        <FileIcon className="size-4 self-start text-muted-foreground" aria-hidden="true" />
        <span className="font-medium text-muted-foreground">{doc.title}</span>
        <span className="col-start-2 flex items-center gap-1.5 text-[13px] text-muted-foreground">
          {doc.state === "doing" ? (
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

/** "41 KB", "1,2 MB": the size line of a PDF card (design/datos-registrales/02). */
function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** The one PDF of a Datos registrales job: name, size, deletion date and the download. */
function ReportCard({ job, report }: { job: GestionJobView; report: GestionReportView }) {
  // A finished PDF without its artifact was removed by retention: nothing to show.
  if (report.state === "done" && report.artifactId === null) return null;
  if (report.state !== "done" || report.artifactId === null) {
    return (
      <div className="grid grid-cols-[20px_minmax(0,1fr)] items-center gap-x-2.5 rounded-lg border border-dashed border-border bg-secondary px-2.5 py-2">
        <FileIcon className="size-4 self-start text-muted-foreground" aria-hidden="true" />
        <span className="font-medium text-muted-foreground">Datos registrales</span>
        <span className="col-start-2 flex items-center gap-1.5 text-[13px] text-muted-foreground">
          {report.state === "doing" ? (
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
  return (
    <div className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 rounded-lg border border-border bg-card px-2.5 py-2">
      <FileIcon className="size-4 self-start text-primary" aria-hidden="true" />
      <span className="font-semibold">Datos registrales</span>
      <span className="col-start-3 row-span-3 row-start-1 self-center">
        <a
          href={`/api/artifacts/${report.artifactId}`}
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
        {report.sizeBytes !== null ? (
          <>
            {" · "}
            <span className="tabular-nums">{formatSize(report.sizeBytes)}</span>
          </>
        ) : null}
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

function KindResult({ job, kind }: { job: GestionJobView; kind: GestionKindView }) {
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
      <span className="flex flex-wrap gap-1">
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

type CcmaDetail = NonNullable<GestionDetail["ccma"]>;

/** Período, Fecha de cálculo, Salida and Trabajos (design/ccma/04-gestion-ccma.html). */
function CcmaSummary({
  ccma,
  counts,
}: {
  ccma: CcmaDetail;
  counts: ReturnType<typeof countCcmaStates>;
}) {
  const calculation = ccmaCalculationText(ccma.calculationDates);
  const items: [string, React.ReactNode, string, boolean][] = [
    ["Período", ccmaPeriodText(ccma.periodFrom, ccma.periodTo), ccmaMonthsText(ccma.months), true],
    [
      "Fecha de cálculo",
      calculation ?? "—",
      calculation ? "El día en que corrió" : "El día en que corre cada trabajo",
      true,
    ],
    [
      "Salida",
      ccmaOutputsLabel(ccma.outputs),
      ccma.outputs.length > 1 ? "Uno de cada por persona" : "Uno por persona",
      false,
    ],
    ["Trabajos", String(counts.all), ccmaCountsText(counts), true],
  ];
  return (
    <>
      {items.map(([label, value, note, numeric]) => (
        <div key={label}>
          <dt className="text-[13px] font-semibold text-muted-foreground">{label}</dt>
          <dd className={cn("mt-0.5", numeric && "tabular-nums")}>{value}</dd>
          {note ? <dd className="text-[13px] text-muted-foreground">{note}</dd> : null}
        </div>
      ))}
    </>
  );
}

/** One row per person: who, the state and the files (design/ccma/04-gestion-ccma.html). */
function CcmaTable({
  runId,
  jobs,
  operation,
}: {
  runId: string;
  jobs: GestionJobView[];
  operation: string;
}) {
  return (
    <table className="mt-3.5 w-full table-fixed border-collapse border border-border bg-card">
      <caption className="sr-only">Resultado por persona</caption>
      <thead>
        <tr className="bg-secondary text-left text-xs tracking-wider text-muted-foreground uppercase">
          <th scope="col" className={cn(TH, "w-[30%]")}>
            Persona
          </th>
          <th scope="col" className={cn(TH, "w-[18%]")}>
            Estado
          </th>
          <th scope="col" className={TH}>
            Archivos
          </th>
        </tr>
      </thead>
      <tbody>
        {jobs.map((job) => {
          const state = ccmaJobState({
            phase: job.phase,
            errorCode: job.noCcma ? "NO_CCMA" : null,
          });
          return (
            <tr key={job.id} className="border-b border-border align-top last:border-b-0">
              <td className="px-5 py-3.5">
                <b className="block font-semibold [overflow-wrap:anywhere]">{job.personName}</b>
                <span className="font-mono text-[13px] text-muted-foreground tabular-nums">
                  {job.cuit}
                </span>
                {job.own ? null : (
                  <small className="block text-[13px] text-muted-foreground">
                    representada por {job.clientName}
                  </small>
                )}
              </td>
              <td className="px-5 py-3.5">
                {state === "done" ? (
                  <Badge variant="success">
                    <CircleCheckIcon aria-hidden="true" />
                    {CCMA_STATE_LABELS.done}
                  </Badge>
                ) : state === "fail" ? (
                  <Badge variant="failed">
                    <CircleX aria-hidden="true" />
                    {CCMA_STATE_LABELS.fail}
                  </Badge>
                ) : state === "no-ccma" ? (
                  <Badge variant="queued">
                    <Info aria-hidden="true" />
                    {CCMA_STATE_LABELS["no-ccma"]}
                  </Badge>
                ) : (
                  <>
                    <PhaseBadge phase={job.phase} operation={operation} />
                    <JobNote job={job} operation={operation} />
                  </>
                )}
              </td>
              <td className="px-5 py-3.5">
                <CcmaFiles runId={runId} job={job} state={state} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function CcmaFiles({
  runId,
  job,
  state,
}: {
  runId: string;
  job: GestionJobView;
  state: ReturnType<typeof ccmaJobState>;
}) {
  if (state === "no-ccma") {
    return <p className="text-[13px] text-muted-foreground">{NO_CCMA_NOTE}</p>;
  }
  if (state === "fail") {
    return (
      <div className="flex flex-col items-start gap-2.5">
        <JobNote job={job} operation="ccma" />
        {job.retryable ? (
          <GestionRetry
            runId={runId}
            count={1}
            job={{ id: job.id, label: `${job.clientName} → ${job.personName}` }}
          />
        ) : null}
      </div>
    );
  }
  if (job.filesDeleted) {
    return <span className="text-muted-foreground">{FILES_DELETED_LABEL}</span>;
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
      {job.ccmaFiles.map((file) => (
        <CcmaFileCard key={file.artifactId} file={file} />
      ))}
    </div>
  );
}

function CcmaFileCard({ file }: { file: GestionCcmaFileView }) {
  const Icon = file.output === "xlsx" ? SheetIcon : FileIcon;
  return (
    <div className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 rounded-lg border border-border bg-card px-2.5 py-2">
      <Icon className="size-4 self-start text-primary" aria-hidden="true" />
      <b className="font-mono text-[13px] font-semibold [overflow-wrap:anywhere]">
        {file.fileName}
      </b>
      <span className="col-start-3 row-span-2 row-start-1 self-center">
        <a
          href={`/api/artifacts/${file.artifactId}`}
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
