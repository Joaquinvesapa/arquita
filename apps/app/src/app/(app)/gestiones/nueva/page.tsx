import { redirect } from "next/navigation";

import { publicOperationIds } from "@/lib/gestion-operations";
import { resolveNuevaGestionRedirect } from "@/lib/gestiones-history";
import { requireUser } from "@/lib/session";

/** Legacy route kept as a redirect to the new /servicios catalog or specific service page. */
export default async function LegacyNewGestionPage({
  searchParams,
}: PageProps<"/gestiones/nueva">) {
  await requireUser();
  const { operacion } = await searchParams;
  redirect(resolveNuevaGestionRedirect(operacion, publicOperationIds()));
}
