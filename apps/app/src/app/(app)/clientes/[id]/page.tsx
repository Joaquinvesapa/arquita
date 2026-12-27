import { buttonVariants } from "@arquita/ui/components/button";
import { Pencil } from "@arquita/ui/components/icons";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/back-link";
import { Breadcrumb } from "@/components/breadcrumb";
import { ClientActiveToggle } from "@/components/client-active-toggle";
import { ClientRelations } from "@/components/client-relations";
import { ActivePill } from "@/components/client-status";
import { CredentialCheck } from "@/components/credential-check";
import { ClientConstancias } from "@/gestiones/constancia-inscripcion/client-constancias";
import { getClientConstancias } from "@/gestiones/constancia-inscripcion/constancias";
import { ivaLabel } from "@/lib/client-labels";
import { clientEditHref } from "@/lib/client-origin";
import { getClient } from "@/lib/clients";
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
        <div className="flex min-w-0 items-start gap-3">
          <BackLink href="/clientes" label="Volver a Clientes" />
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1 className="text-3xl font-semibold [overflow-wrap:anywhere]">{client.name}</h1>
            <p className="flex flex-wrap items-center gap-2.5 text-muted-foreground">
              <span className="font-mono text-sm tabular-nums">{cuit}</span>
              <span aria-hidden="true">·</span>
              <span>{ivaLabel(client.ivaCondition)}</span>
              <ActivePill active={client.active} />
            </p>
          </div>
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
        <section aria-labelledby="s-clave" className="border-t border-border pt-5">
          <h2 id="s-clave" className="mb-4 text-xl font-semibold">
            Clave fiscal
          </h2>
          <CredentialCheck
            clientId={client.id}
            clientName={client.name}
            view={view}
            lastLoginAt={client.credential?.lastLoginAt ?? null}
            editHref={clientEditHref(client.id, "ficha")}
          />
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
            Últimas gestiones
          </h2>
          {/* Real data arrives with the Gestiones feature; the user chose to show it empty (S8). */}
          <p className="border border-border bg-card px-5 py-7 text-muted-foreground">
            Sin gestiones todavía
          </p>
        </section>
      </div>
    </div>
  );
}
