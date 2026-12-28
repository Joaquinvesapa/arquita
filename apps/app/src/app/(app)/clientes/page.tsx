import { buttonVariants } from "@arquita/ui/components/button";
import { Pencil, Plus, Users } from "@arquita/ui/components/icons";
import { cn } from "@arquita/ui/lib/utils";
import Link from "next/link";

import { ClientListFilters } from "@/components/client-list-filters";
import { ActivePill, KeyStatus } from "@/components/client-status";
import { Table, TableBody, TableCell, TableHead, TableRow, TableTitle } from "@/components/table";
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

/*
 * `@max-[51rem]:` is where the columns do not fit (816px of content, not of window: the sidebar
 * takes its part). There each client is a block, with the state of the clave on the right, and
 * what is touched is at least 44px. Below `lg`, where there is no sidebar, the titles of the columns
 * are only for a screen reader.
 */
const THUMB =
  "@max-[51rem]:[&_:is(a,button,input,select)]:min-h-11 @max-[51rem]:[&_:is(a,button)]:min-w-11";
const BLOCK =
  "@max-[51rem]:grid @max-[51rem]:grid-cols-[minmax(0,1fr)_auto] @max-[51rem]:items-center @max-[51rem]:gap-x-3 @max-[51rem]:px-4";
const TH = "border-b border-border px-5 py-3 font-semibold @max-[51rem]:border-0 @max-[51rem]:p-0";
const TD = "px-5 py-2.5 @max-[51rem]:p-0";
/** Where each column goes in the block. */
const AT = {
  cuit: "@max-[51rem]:col-start-1",
  iva: "@max-[51rem]:col-start-1",
  key: "@max-[51rem]:col-start-2 @max-[51rem]:row-start-1 @max-[51rem]:self-start",
  actions:
    "@max-[51rem]:col-start-2 @max-[51rem]:row-span-2 @max-[51rem]:row-start-2 @max-[51rem]:w-auto",
};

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
    <div className="@container mx-auto flex max-w-[1180px] flex-col">
      <header className={cn("flex items-end justify-between gap-6", THUMB)}>
        <div>
          <h1 className="text-3xl font-semibold">Clientes</h1>
          {empty ? null : (
            <p className="mt-1.5 text-muted-foreground">
              {`${totals.all} ${totals.all === 1 ? "cliente" : "clientes"} · ${totals.active} ${totals.active === 1 ? "activo" : "activos"}`}
            </p>
          )}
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
          <h2 className="mt-1.5 mb-2 text-2xl font-semibold">Sin clientes todavía</h2>
          <Link href="/clientes/nuevo" className={buttonVariants({ size: "lg" })}>
            <Plus aria-hidden="true" />
            Nuevo cliente
          </Link>
        </div>
      ) : (
        <>
          <div className={THUMB}>
            <ClientListFilters query={query} counts={counts} />
          </div>
          {clients.length === 0 ? (
            <output
              className={cn(
                "flex flex-col items-start gap-3 rounded-lg border border-border bg-card px-5 py-8",
                THUMB,
              )}
            >
              <p>No hay clientes que coincidan con: {describeQuery(query)}.</p>
              <Link href={clearHref} className={buttonVariants({ variant: "outline", size: "lg" })}>
                Limpiar filtros
              </Link>
            </output>
          ) : (
            <Table
              className={cn(
                "w-full border-collapse border border-border bg-card @max-[51rem]:block",
                THUMB,
              )}
            >
              <caption className="sr-only">Tus clientes</caption>
              <TableHead className="@max-[51rem]:block max-lg:@max-[51rem]:sr-only">
                <TableRow
                  className={cn(
                    "bg-secondary text-left text-xs tracking-wider text-muted-foreground uppercase",
                    "@max-[51rem]:border-b @max-[51rem]:border-border @max-[51rem]:py-2.5",
                    BLOCK,
                  )}
                >
                  <TableTitle className={TH}>Cliente</TableTitle>
                  <TableTitle className={cn(TH, AT.cuit)}>CUIT</TableTitle>
                  <TableTitle className={cn(TH, AT.iva)}>Condición IVA</TableTitle>
                  <TableTitle className={cn(TH, AT.key)}>Clave fiscal</TableTitle>
                  <TableTitle className={cn(TH, AT.actions)}>
                    <span className="sr-only">Acciones</span>
                  </TableTitle>
                </TableRow>
              </TableHead>
              <TableBody className="@max-[51rem]:block">
                {clients.map((client) => (
                  <TableRow
                    key={client.id}
                    className={cn(
                      "border-b border-border last:border-b-0 hover:bg-background @max-[51rem]:pt-1 @max-[51rem]:pb-2",
                      BLOCK,
                    )}
                  >
                    <TableCell
                      className={cn(
                        TD,
                        "font-medium @max-[51rem]:flex @max-[51rem]:flex-wrap @max-[51rem]:items-center @max-[51rem]:gap-x-2",
                      )}
                    >
                      <Link
                        href={`/clientes/${client.id}`}
                        className={cn(
                          "hover:underline @max-[51rem]:py-2.5 @max-[51rem]:[overflow-wrap:anywhere]",
                          !client.active && "text-muted-foreground",
                        )}
                      >
                        {client.name}
                      </Link>
                      {client.active ? null : (
                        <span className="ml-2 align-[1px] @max-[51rem]:ml-0">
                          <ActivePill active={false} />
                        </span>
                      )}
                    </TableCell>
                    <TableCell
                      className={cn(
                        TD,
                        AT.cuit,
                        "font-mono text-sm whitespace-nowrap tabular-nums",
                      )}
                    >
                      {formatCuit(client.cuit)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        TD,
                        AT.iva,
                        "@max-[51rem]:text-sm",
                        client.ivaCondition === null && "text-muted-foreground",
                      )}
                    >
                      {ivaLabel(client.ivaCondition)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        TD,
                        AT.key,
                        "@max-[51rem]:flex @max-[51rem]:h-11 @max-[51rem]:items-center",
                      )}
                    >
                      <KeyStatus status={client.credentialStatus} />
                    </TableCell>
                    <TableCell
                      className={cn(
                        TD,
                        "w-px text-right whitespace-nowrap @max-[51rem]:-mr-2.5",
                        AT.actions,
                      )}
                    >
                      <Link
                        href={clientEditHref(client.id, "lista")}
                        aria-label={`Editar ${client.name}`}
                        className={buttonVariants({ variant: "ghost", size: "sm" })}
                      >
                        <Pencil aria-hidden="true" />
                        Editar
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </>
      )}
    </div>
  );
}
