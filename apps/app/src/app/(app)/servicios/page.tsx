import { publicOperations } from "@gestion-arca/arca";

import { Breadcrumb } from "@/components/breadcrumb";
import { GestionLive } from "@/components/gestion-live";
import { ServicesCatalog, type RunningRunSummary } from "@/components/services-catalog";
import {
  ccmaOutputsLabel,
  ccmaPeriodText,
  isoToDisplay,
  isRegistralOperation,
  kindsLabel,
} from "@/lib/gestion-states";
import { listGestionClients, listGestiones } from "@/lib/gestiones";
import { buildServiceCatalog, serviceDisplayTitle, serviceMetaFor } from "@/lib/services-catalog";
import { requireUser } from "@/lib/session";

export default async function ServiciosPage() {
  const user = await requireUser();
  const [clients, gestiones] = await Promise.all([
    listGestionClients(user.id),
    listGestiones(user.id),
  ]);

  const services = buildServiceCatalog(
    publicOperations().map(({ id, label, description }) => ({ id, label, description })),
    clients,
  );

  const runningRuns: RunningRunSummary[] = gestiones
    .filter((g) => g.state === "running")
    .map((g) => {
      const scope = g.ccma
        ? `${ccmaPeriodText(g.ccma.periodFrom, g.ccma.periodTo)} · ${ccmaOutputsLabel(g.ccma.outputs)}`
        : isRegistralOperation(g.operationId)
          ? `${g.clientsCount} ${g.clientsCount === 1 ? "cliente" : "clientes"} · PDF oficial`
          : g.dateFrom
            ? `${isoToDisplay(g.dateFrom)} – ${isoToDisplay(g.dateTo)} · ${kindsLabel(g.kinds)}`
            : kindsLabel(g.kinds);
      return {
        id: g.id,
        operationId: g.operationId,
        title: serviceDisplayTitle(g.operationId, g.operationLabel),
        scope,
        done: g.progress.done,
        total: g.progress.total,
        icon: serviceMetaFor(g.operationId).icon,
      };
    });

  return (
    <div className="mx-auto flex max-w-[1140px] flex-col">
      <GestionLive active={runningRuns.length > 0} />
      <Breadcrumb items={[{ label: "Servicios" }]} />
      <ServicesCatalog userId={user.id} services={services} runningRuns={runningRuns} />
    </div>
  );
}
