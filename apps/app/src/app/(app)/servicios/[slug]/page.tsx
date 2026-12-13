import {
  buenosAiresToday,
  CCMA_MESSAGES,
  CCMA_MIN_PERIOD,
  CCMA_OPERATION,
  ccmaPeriodPresets,
  getOperation,
} from "@gestion-arca/arca";
import { notFound } from "next/navigation";

import { GestionLauncher } from "@/components/gestion-launcher";
import { isPublicOperation } from "@/lib/gestion-operations";
import { listGestionClients } from "@/lib/gestiones";
import { requireUser } from "@/lib/session";

export default async function ServicioConfigPage({ params }: PageProps<"/servicios/[slug]">) {
  const user = await requireUser();
  const { slug } = await params;
  if (!isPublicOperation(slug)) notFound();

  const op = getOperation(slug);
  const clients = await listGestionClients(user.id);
  const today = buenosAiresToday();
  // The CCMA launcher's quick choices and copy come from the operation (client-safe props).
  const ccma =
    op.id === CCMA_OPERATION
      ? {
          presets: ccmaPeriodPresets(today).map(({ id, label, periodFrom, periodTo }) => ({
            id,
            label,
            periodFrom,
            periodTo,
          })),
          minPeriod: CCMA_MIN_PERIOD,
          noOutputs: CCMA_MESSAGES.noOutputs,
        }
      : undefined;

  return (
    <GestionLauncher
      clients={clients}
      operation={{ id: op.id, label: op.label, description: op.description }}
      today={today}
      ccma={ccma}
    />
  );
}
