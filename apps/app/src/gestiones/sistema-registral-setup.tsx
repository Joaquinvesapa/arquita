"use client";

import { LaunchBar, LauncherPage, useLauncher } from "@/components/gestion-launcher";
import { type ClientColumn, LauncherClients } from "@/components/launcher-clients";
import type { LauncherClient } from "@/lib/gestion-states";

import type { GestionMeta } from "./types.ts";

/** The launcher of the Sistema registral gestiones: nothing to choose but the persons. */
export function SistemaRegistralSetup({
  meta,
  clients,
  confirm,
  column,
}: {
  meta: GestionMeta;
  clients: LauncherClient[];
  confirm: [label: string, value: string][];
  column?: ClientColumn;
}) {
  const launcher = useLauncher(meta, clients);
  return (
    <LauncherPage
      meta={meta}
      info="Solo se ofrecen las personas con «Sistema registral» delegado en ARCA."
    >
      <LauncherClients launcher={launcher} column={column} />
      <LaunchBar launcher={launcher} params={{}} blocker={launcher.noClients} confirm={confirm} />
    </LauncherPage>
  );
}
