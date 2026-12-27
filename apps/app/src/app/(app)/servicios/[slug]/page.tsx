import { buenosAiresToday } from "@arquita/arca";
import { notFound } from "next/navigation";

import { gestionScreens } from "@/gestiones/screens";
import { isPublicOperation } from "@/lib/gestion-operations";
import { listGestionClients } from "@/lib/gestiones";
import { requireUser } from "@/lib/session";

export default async function ServicioConfigPage({ params }: PageProps<"/servicios/[slug]">) {
  const user = await requireUser();
  const { slug } = await params;
  const screens = gestionScreens.find(({ id }) => id === slug);
  if (!screens || !isPublicOperation(slug)) notFound();

  const clients = await listGestionClients(user.id);
  return <screens.Launcher clients={clients} today={buenosAiresToday()} />;
}
