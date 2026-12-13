import { buttonVariants } from "@gestion-arca/ui/components/button";
import { Pencil, Plus, Users } from "@gestion-arca/ui/components/icons";
import { cn } from "@gestion-arca/ui/lib/utils";
import Link from "next/link";

import { ClientListFilters } from "@/components/client-list-filters";
import { ActivePill, KeyStatus } from "@/components/client-status";
import { ivaLabel } from "@/lib/client-labels";
import {
  clearedQuery,
  describeQuery,
  parseClientListQuery,
  serializeClientListQuery,
} from "@/lib/client-list-query";
import { clientEditHref } from "@/lib/client-origin";
import { listClients } from "@/lib/clients";
import { formatCuit } from "@/lib/cuit";
import { requireUser } from "@/lib/session";

export default async function ClientsPage({ searchParams }: PageProps<"/clientes">) {
  const user = await requireUser();
  const query = parseClientListQuery(await searchParams);
  const { clients, counts } = await listClients(user.id, {
    search: query.search,
    status: query.status,
    ivaCondition: query.ivaCondition ?? undefined,
  });
  const narrowed = query.search !== "" || query.ivaCondition !== null;
  // Search and IVA narrow the chip counts; the header summary always shows the whole portfolio.
  const totals = narrowed ? (await listClients(user.id, { status: "all" })).counts : counts;
  const empty = totals.all === 0;
  const clearHref = (() => {
    const qs = serializeClientListQuery(clearedQuery());
    return qs ? `/clientes?${qs}` : "/clientes";
  })();

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col">
      <header className="flex items-end justify-between gap-6">
        <div>
          <h1 className="text-3xl font-semibold">Clientes</h1>
          <p className="mt-1.5 text-muted-foreground">
            {empty
              ? "Acá vas a ver a tus clientes y el estado de su clave fiscal."
              : `${totals.all} ${totals.all === 1 ? "cliente" : "clientes"} · ${totals.active} ${totals.active === 1 ? "activo" : "activos"}`}
          </p>
        </div>
        {empty ? null : (
          <Link href="/clientes/nuevo" className={buttonVariants({ size: "lg" })}>
            <Plus aria-hidden="true" />
            Nuevo cliente
          </Link>
        )}
      </header>

      {empty ? (
        <div className="mt-12 flex max-w-[520px] flex-col items-start gap-2.5">
          <span className="grid size-12 place-items-center rounded-xl bg-accent text-primary">
            <Users className="size-6" aria-hidden="true" />
          </span>
          <h2 className="mt-1.5 text-2xl font-semibold">Todavía no cargaste clientes</h2>
          <p className="mb-2 text-muted-foreground">
            Cargá el primero con su CUIT, su condición frente al IVA y su clave fiscal para poder
            incluirlo en tus gestiones.
          </p>
          <Link href="/clientes/nuevo" className={buttonVariants({ size: "lg" })}>
            <Plus aria-hidden="true" />
            Cargar el primer cliente
          </Link>
        </div>
      ) : (
        <>
          <ClientListFilters query={query} counts={counts} />
          {clients.length === 0 ? (
            <output className="flex flex-col items-start gap-3 rounded-lg border border-border bg-card px-5 py-8">
              <p>No hay clientes que coincidan con: {describeQuery(query)}.</p>
              <Link href={clearHref} className={buttonVariants({ variant: "outline", size: "lg" })}>
                Limpiar búsqueda y filtros
              </Link>
            </output>
          ) : (
            <table className="w-full border-collapse border border-border bg-card">
              <caption className="sr-only">Tus clientes</caption>
              <thead>
                <tr className="bg-secondary text-left text-xs tracking-wider text-muted-foreground uppercase">
                  <th scope="col" className="border-b border-border px-5 py-3 font-semibold">
                    Cliente
                  </th>
                  <th scope="col" className="border-b border-border px-5 py-3 font-semibold">
                    CUIT
                  </th>
                  <th scope="col" className="border-b border-border px-5 py-3 font-semibold">
                    Condición IVA
                  </th>
                  <th scope="col" className="border-b border-border px-5 py-3 font-semibold">
                    Clave fiscal
                  </th>
                  <th scope="col" className="border-b border-border px-5 py-3">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {clients.map((client) => (
                  <tr
                    key={client.id}
                    className="border-b border-border last:border-b-0 hover:bg-background"
                  >
                    <td className="px-5 py-2.5 font-medium">
                      <Link
                        href={`/clientes/${client.id}`}
                        className={
                          client.active
                            ? "hover:underline"
                            : "text-muted-foreground hover:underline"
                        }
                      >
                        {client.name}
                      </Link>
                      {client.active ? null : (
                        <span className="ml-2 align-[1px]">
                          <ActivePill active={false} />
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-2.5 font-mono text-sm whitespace-nowrap tabular-nums">
                      {formatCuit(client.cuit)}
                    </td>
                    <td
                      className={cn(
                        "px-5 py-2.5",
                        client.ivaCondition === null && "text-muted-foreground",
                      )}
                    >
                      {ivaLabel(client.ivaCondition)}
                    </td>
                    <td className="px-5 py-2.5">
                      <KeyStatus status={client.credentialStatus} />
                    </td>
                    <td className="w-px px-5 py-2.5 text-right whitespace-nowrap">
                      <Link
                        href={clientEditHref(client.id, "lista")}
                        aria-label={`Editar ${client.name}`}
                        className={buttonVariants({ variant: "ghost", size: "sm" })}
                      >
                        <Pencil aria-hidden="true" />
                        Editar
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}
