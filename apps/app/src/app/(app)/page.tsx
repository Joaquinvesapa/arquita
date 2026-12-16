import { getOperation, publicOperations } from "@arquita/arca";
import { Badge } from "@arquita/ui/components/badge";
import { Button } from "@arquita/ui/components/button";
import {
  ArrowRight,
  CircleX,
  Clock,
  History,
  Key,
  LayoutGrid,
  Plus,
  Users,
} from "@arquita/ui/components/icons";
import { cn } from "@arquita/ui/lib/utils";
import Link from "next/link";
import type * as React from "react";

import { Breadcrumb } from "@/components/breadcrumb";
import { ChevronRightIcon, CircleCheckIcon } from "@/components/gestion-icons";
import { GestionLive } from "@/components/gestion-live";
import { OverallBadge, ProgressBar } from "@/components/gestion-status";
import { ServiceIcon } from "@/components/service-icon";
import { getDashboard } from "@/lib/dashboard";
import { attentionItems, lastRunText, type AttentionItem } from "@/lib/dashboard-view";
import { serviceDisplayTitle, serviceMetaFor } from "@/lib/services-catalog";
import { requireUser } from "@/lib/session";

const numbers = new Intl.NumberFormat("es-AR");

/** Home dashboard: design/panel-inicio/03-lanzar-desde-el-panel.html. */
export default async function DashboardPage() {
  const user = await requireUser();
  const now = new Date();
  const data = await getDashboard(user.id, now);
  const services = publicOperations()
    .map((op) => ({ id: op.id, title: serviceDisplayTitle(op.id, op.label) }))
    .toSorted((a, b) => a.title.localeCompare(b.title, "es"));
  const attention = attentionItems(data.attention);
  const greeting = user.firstName?.trim() || user.name;

  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col">
      <GestionLive active={data.running.length > 0} />
      <Breadcrumb items={[{ label: "Panel" }]} />
      <h1 className="mt-1 mb-6 text-3xl font-semibold">Hola, {greeting}</h1>

      <nav
        aria-label="Atajos"
        className="mb-7 grid grid-cols-2 overflow-hidden rounded-xl border border-border lg:grid-cols-4"
      >
        <Figure href="/clientes" icon={<Users />} value={data.clients} label="Clientes" />
        <Figure href="/servicios" icon={<LayoutGrid />} value={services.length} label="Servicios" />
        <Figure
          href="/gestiones"
          icon={<History />}
          value={data.gestiones}
          label="Gestiones realizadas"
        />
        <Figure
          icon={<CircleCheckIcon />}
          value={data.completedJobs}
          label="Trabajos completados"
        />
      </nav>

      <section aria-labelledby="lanzar">
        <SectionHead
          id="lanzar"
          title="Lanzar gestión"
          href="/servicios"
          link="Todos los servicios"
        />
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-4">
          {services.map((service) => {
            const last = lastRunText(data.lastRunAt[service.id] ?? null, now);
            return (
              <li key={service.id}>
                <Link
                  href={`/servicios/${service.id}`}
                  className="flex h-full flex-col gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-border-strong hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="grid size-10 place-items-center rounded-xl bg-accent text-primary">
                    <ServiceIcon icon={serviceMetaFor(service.id).icon} className="size-5" />
                  </span>
                  <span className="leading-snug font-semibold">{service.title}</span>
                  <span className="mt-auto flex items-center justify-between gap-2 text-[13px] text-muted-foreground">
                    <span>{last ? `Última: ${last}` : null}</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-primary">
                      Lanzar
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {data.clients === 0 ? (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border-strong px-5 py-4 text-muted-foreground">
          <span>Cargá tu primer cliente para lanzar gestiones.</span>
          <Button asChild>
            <Link href="/clientes/nuevo">
              <Plus aria-hidden="true" />
              Agregar cliente
            </Link>
          </Button>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <section aria-labelledby="en-curso">
            <SectionHead id="en-curso" title="En curso" href="/gestiones" link="Gestiones" />
            {data.running.length === 0 ? (
              <p className="m-0 rounded-xl border border-border px-4 py-3.5 text-muted-foreground">
                Ninguna gestión en curso.
              </p>
            ) : (
              <ul className="m-0 list-none divide-y divide-border overflow-hidden rounded-xl border border-border bg-card p-0">
                {data.running.map((run) => {
                  const title = serviceDisplayTitle(
                    run.operationId,
                    getOperation(run.operationId).label,
                  );
                  return (
                    <li key={run.id}>
                      <Link
                        href={`/gestiones/${run.id}`}
                        className="flex flex-col gap-2 px-4 py-3.5 hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                      >
                        <span className="flex items-center justify-between gap-3">
                          <b className="font-semibold">{title}</b>
                          {run.queued ? (
                            <Badge variant="queued">
                              <Clock aria-hidden="true" />
                              En cola
                            </Badge>
                          ) : (
                            <OverallBadge state="running" />
                          )}
                        </span>
                        <ProgressBar
                          done={run.progress.done}
                          total={run.progress.total}
                          label={`Progreso de ${title}`}
                          tone="running"
                        />
                        <small className="text-[13px] text-muted-foreground tabular-nums">
                          {run.progress.done} / {run.progress.total} trabajos
                        </small>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="revisar">
            <SectionHead id="revisar" title="Para revisar" />
            {attention.length === 0 ? (
              <p className="m-0 flex items-center gap-2.5 rounded-xl border border-border px-4 py-3.5 text-muted-foreground">
                <CircleCheckIcon className="size-5 text-status-success" aria-hidden="true" />
                Nada para revisar.
              </p>
            ) : (
              <ul className="m-0 list-none divide-y divide-border overflow-hidden rounded-xl border border-border bg-card p-0">
                {attention.map((item) => (
                  <li key={item.id}>
                    <AttentionRow item={item} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function SectionHead({
  id,
  title,
  href,
  link,
}: {
  id: string;
  title: string;
  href?: string;
  link?: string;
}) {
  return (
    <div className="mb-3 flex min-h-6 flex-wrap items-center justify-between gap-3">
      <h2 id={id} className="m-0 font-serif text-lg font-semibold">
        {title}
      </h2>
      {href && link ? (
        <Link
          href={href}
          className="inline-flex items-center gap-1 rounded-sm text-sm font-semibold text-primary underline-offset-2 hover:underline"
        >
          {link}
          <ChevronRightIcon className="size-4" />
        </Link>
      ) : null}
    </div>
  );
}

function Figure({
  href,
  icon,
  value,
  label,
}: {
  href?: string;
  icon: React.ReactElement;
  value: number;
  label: string;
}) {
  const body = (
    <>
      <span
        aria-hidden="true"
        className="grid size-9 flex-none place-items-center rounded-xl bg-accent text-primary [&_svg]:size-5"
      >
        {icon}
      </span>
      <span className="min-w-0">
        <b className="block font-serif text-[22px] leading-tight font-semibold tabular-nums">
          {numbers.format(value)}
        </b>
        <small className="text-[13px] text-muted-foreground">{label}</small>
      </span>
    </>
  );
  const cell =
    "flex items-center gap-3 border-border px-[18px] py-3.5 [&:nth-child(n+3)]:border-t lg:[&:nth-child(n+3)]:border-t-0 [&:nth-child(even)]:border-l lg:[&:not(:first-child)]:border-l";
  return href ? (
    <Link
      href={href}
      className={cn(
        cell,
        "hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
      )}
    >
      {body}
    </Link>
  ) : (
    <div className={cell}>{body}</div>
  );
}

function AttentionRow({ item }: { item: AttentionItem }) {
  return (
    <Link
      href={item.href}
      className="flex items-center gap-3 px-4 py-3 hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <span
        aria-hidden="true"
        className={cn(
          "grid size-8 flex-none place-items-center rounded-full",
          item.tone === "failed"
            ? "bg-status-failed-bg text-status-failed"
            : "bg-status-running-bg text-status-running",
        )}
      >
        {item.id === "failed" ? <CircleX className="size-4" /> : <Key className="size-4" />}
      </span>
      <span className="flex-1">{item.label}</span>
      <b className="font-serif text-xl font-semibold tabular-nums">{item.count}</b>
    </Link>
  );
}
