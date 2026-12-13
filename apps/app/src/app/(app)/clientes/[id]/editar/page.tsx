import { notFound } from "next/navigation";

import { ClientForm } from "@/components/client-form";
import { formatDate, keyStateTitle } from "@/lib/client-labels";
import { parseClientOrigin } from "@/lib/client-origin";
import { getClient } from "@/lib/clients";
import { formatCuit } from "@/lib/cuit";
import { otherPeople } from "@/lib/relations-state";
import { getClientRelations } from "@/lib/relations-sync";
import { requireUser } from "@/lib/session";

export default async function EditClientPage({
  params,
  searchParams,
}: PageProps<"/clientes/[id]/editar">) {
  const user = await requireUser();
  const { id } = await params;
  const origin = parseClientOrigin((await searchParams).desde);
  const client = await getClient(user.id, id);
  if (!client) notFound();

  const credential = client.credential;
  const relations = await getClientRelations(user.id, client.id);
  return (
    <ClientForm
      mode="edit"
      origin={origin}
      client={{
        id: client.id,
        name: client.name,
        cuit: formatCuit(client.cuit),
        ivaCondition: client.ivaCondition,
        active: client.active,
        loadedOn: formatDate(client.createdAt),
        hasRelations: client.hasRelations,
        relationsSyncedAt: client.relationsSyncedAt ? formatDate(client.relationsSyncedAt) : null,
        relationsCount: otherPeople(client.cuit, relations?.representees ?? []).length,
        stored: credential
          ? {
              status: credential.status,
              title: keyStateTitle(credential.status, credential.lastLoginAt),
            }
          : null,
      }}
    />
  );
}
