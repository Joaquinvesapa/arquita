import { publicOperations } from "@gestion-arca/arca";

import { Breadcrumb } from "@/components/breadcrumb";
import { GestionLive } from "@/components/gestion-live";
import {
  GestionesHistory,
  type SerializedGestionItem,
  type ServiceOption,
} from "@/components/gestiones-history";
import { formatDateTime } from "@/lib/client-labels";
import { listGestiones } from "@/lib/gestiones";
import { parseServiceFilter } from "@/lib/gestiones-history";
import { serviceDisplayTitle } from "@/lib/services-catalog";
import { requireUser } from "@/lib/session";

export default async function GestionesPage({ searchParams }: PageProps<"/gestiones">) {
  const user = await requireUser();
  const [gestiones, params] = await Promise.all([listGestiones(user.id), searchParams]);
  const active = gestiones.some((g) => g.state === "running");

  const services: ServiceOption[] = publicOperations()
    .map((op) => ({
      id: op.id,
      title: serviceDisplayTitle(op.id, op.label),
    }))
    .toSorted((a, b) => a.title.localeCompare(b.title, "es"));

  const initialService = parseServiceFilter(
    params.servicio,
    services.map((s) => s.id),
  );

  const items: SerializedGestionItem[] = gestiones.map((g) => ({
    id: g.id,
    operationId: g.operationId,
    operationLabel: g.operationLabel,
    launchedAt: formatDateTime(g.createdAt),
    dateFrom: g.dateFrom,
    dateTo: g.dateTo,
    kinds: g.kinds,
    progress: g.progress,
    state: g.state,
    queued: g.queued,
    clientsCount: g.clientsCount,
    searchText: g.searchText,
    ccma: g.ccma,
  }));

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col">
      <GestionLive active={active} />
      <Breadcrumb items={[{ label: "Gestiones" }]} />
      <GestionesHistory items={items} services={services} initialService={initialService} />
    </div>
  );
}
