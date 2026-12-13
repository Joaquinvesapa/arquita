import { buttonVariants } from "@gestion-arca/ui/components/button";
import { Pencil } from "@gestion-arca/ui/components/icons";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumb } from "@/components/breadcrumb";
import { ClientActiveToggle } from "@/components/client-active-toggle";
import { ClientConstancias } from "@/components/client-constancias";
import { ClientRelations } from "@/components/client-relations";
import { ActivePill } from "@/components/client-status";
import { CredentialCheck } from "@/components/credential-check";
import { formatDate, ivaLabel } from "@/lib/client-labels";
import { clientEditHref } from "@/lib/client-origin";
import { getClient } from "@/lib/clients";
import { getClientConstancias } from "@/lib/constancias";
import { credentialCheckView } from "@/lib/credential-check";
import { getActiveCredentialCheck } from "@/lib/credential-checks";
import { formatCuit } from "@/lib/cuit";
import { BLOCK_MESSAGES, blockReason } from "@/lib/gestion-form";
import { otherPeople, relationsErrorMessage, relationsView } from "@/lib/relations-state";
import { getClientRelations } from "@/lib/relations-sync";
import { requireUser } from "@/lib/session";

export default async function ClientPage({ params }: PageProps<"/clientes/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const client = await getClient(user.id, id);
  if (!client) notFound();

  const activeCheck = await getActiveCredentialCheck(user.id, client.id);
  const view = credentialCheckView({ credential: client.credential, activeCheck });
  const cuit = formatCuit(client.cuit);
  const relations = (await getClientRelations(user.id, client.id)) ?? {
    representees: [],
    activeSync: null,
  };
  const people = otherPeople(client.cuit, relations.representees);
  const relationsViewState = relationsView({
    hasRelations: client.hasRelations,
    syncedAt: client.relationsSyncedAt,
    syncError: client.relationsSyncError,
    others: people.length,
    credentialRejected: client.credential?.status === "rejected",
    activeSync: relations.activeSync,
  });

  const constancias = await getClientConstancias(user.id, client.id);
  const reason = blockReason({
    active: client.active,
    hasCredential: client.credential !== null,
    credentialStatus: client.credential?.status ?? "untested",
  });

  return (
    <div className="mx-auto flex max-w-[880px] flex-col pb-10">
      <Breadcrumb items={[{ label: "Clientes", href: "/clientes" }, { label: client.name }]} />
      <header className="flex items-end justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="text-3xl font-semibold [overflow-wrap:anywhere]">{client.name}</h1>
          <p className="flex flex-wrap items-center gap-2.5 text-muted-foreground">
            <span className="font-mono text-sm tabular-nums">{cuit}</span>
            <span aria-hidden="true">·</span>
            <span>{ivaLabel(client.ivaCondition)}</span>
            <ActivePill active={client.active} />
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={clientEditHref(client.id, "ficha")}
            className={buttonVariants({ size: "lg" })}
          >
            <Pencil aria-hidden="true" />
            Editar
          </Link>
          <ClientActiveToggle id={client.id} name={client.name} active={client.active} />
        </div>
      </header>

      <div className="mt-7 flex flex-col gap-8">
        <section aria-labelledby="s-datos" className="border-t border-border pt-5">
          <h2 id="s-datos" className="mb-4 text-xl font-semibold">
            Datos
          </h2>
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">
                Nombre o razón social
              </dt>
              <dd className="mt-0.5 [overflow-wrap:anywhere]">{client.name}</dd>
            </div>
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">CUIT</dt>
              <dd className="mt-0.5 font-mono text-sm tabular-nums">{cuit}</dd>
            </div>
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">
                Condición frente al IVA
              </dt>
              <dd className="mt-0.5">{ivaLabel(client.ivaCondition)}</dd>
            </div>
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">Estado</dt>
              <dd className="mt-0.5">{client.active ? "Activo" : "Inactivo"}</dd>
            </div>
            <div>
              <dt className="text-[13px] font-semibold text-muted-foreground">Cargado el</dt>
              <dd className="mt-0.5">{formatDate(client.createdAt)}</dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="s-clave" className="border-t border-border pt-5">
          <h2 id="s-clave" className="mb-4 text-xl font-semibold">
            Clave fiscal de ARCA
          </h2>
          <CredentialCheck
            clientId={client.id}
            clientName={client.name}
            view={view}
            lastLoginAt={client.credential?.lastLoginAt ?? null}
            editHref={clientEditHref(client.id, "ficha")}
          />
          <p className="mt-2.5 text-[13px] text-muted-foreground">
            La clave se guarda cifrada y no se puede ver. También se confirma sola en la primera
            gestión de este cliente.
          </p>
        </section>

        <ClientRelations
          clientId={client.id}
          clientName={client.name}
          clientCuit={cuit}
          view={relationsViewState}
          activeSync={relations.activeSync}
          syncedAt={client.relationsSyncedAt}
          errorMessage={
            relationsViewState === "failed"
              ? relationsErrorMessage(client.relationsSyncError)
              : null
          }
          people={people.map((person) => ({ ...person, cuit: formatCuit(person.cuit) }))}
          editHref={clientEditHref(client.id, "ficha")}
        />

        {constancias ? (
          <ClientConstancias
            clientId={client.id}
            clientName={client.name}
            people={constancias.people.map((person) => ({
              ...person,
              cuitLabel: formatCuit(person.cuit),
            }))}
            blocked={reason ? BLOCK_MESSAGES[reason] : null}
            editHref={clientEditHref(client.id, "ficha")}
          />
        ) : null}

        <section aria-labelledby="s-gestiones" className="border-t border-border pt-5">
          <h2 id="s-gestiones" className="mb-4 text-xl font-semibold">
            Últimas gestiones de este cliente
          </h2>
          {/* Real data arrives with the Gestiones feature; the user chose to show it empty (S8). */}
          <p className="border border-border bg-card px-5 py-7 text-muted-foreground">
            Todavía no participó en ninguna gestión
          </p>
        </section>
      </div>
    </div>
  );
}
