import { publicOperations } from "@arquita/arca";

import { Breadcrumb } from "@/components/breadcrumb";
import { GestionLive } from "@/components/gestion-live";
import { ServicesCatalog, type RunningRunSummary } from "@/components/services-catalog";
import { listGestionClients, listGestiones } from "@/lib/gestiones";
import { runTexts } from "@/lib/gestiones-history";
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
    .map((g) => ({
      id: g.id,
      operationId: g.operationId,
      title: serviceDisplayTitle(g.operationId, g.operationLabel),
      scope: runTexts(g).scope,
      done: g.progress.done,
      total: g.progress.total,
      icon: serviceMetaFor(g.operationId).icon,
    }));

  return (
    <div className="mx-auto flex max-w-[1140px] flex-col">
      <GestionLive active={runningRuns.length > 0} />
      <Breadcrumb items={[{ label: "Servicios" }]} />
      <ServicesCatalog userId={user.id} services={services} runningRuns={runningRuns} />
    </div>
  );
}
