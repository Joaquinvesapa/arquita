import { notFound } from "next/navigation";

import { gestionScreens } from "@/gestiones/screens";
import { getGestion } from "@/lib/gestiones";
import { requireUser } from "@/lib/session";

export default async function GestionPage({ params, searchParams }: PageProps<"/gestiones/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const run = await getGestion(user.id, id);
  const screens = gestionScreens.find((gestion) => gestion.id === run?.operationId);
  if (!run || !screens) notFound();

  const { estado } = await searchParams;
  return screens.results({ run, estado: Array.isArray(estado) ? estado[0] : estado });
}
