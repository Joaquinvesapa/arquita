// What the app needs to know about a gestión in the browser. No imports from @arquita/arca.
import type { Prisma } from "@arquita/db";
import type { ReactNode } from "react";

import type { Estimate, EstimateInput } from "@/lib/gestion-form";
import type { LauncherClient } from "@/lib/gestion-states";
import type { GestionDetail } from "@/lib/gestiones";
import type { FilesDeletedCallout } from "@/lib/retention-copy";

export type ServiceIconName = "sheet" | "file" | "grid";

export interface ServiceCard {
  eyebrow: string;
  category: string;
  output: string;
  icon: ServiceIconName;
}

/** A run in the lists: the history and the gestiones in progress of /servicios. */
export interface RunTexts {
  /** What the run gets, before its clients in the history; null when there is nothing to choose. */
  gets: string | null;
  /** Null for a gestión without a period. */
  period: string | null;
  /** The line of a run in progress. */
  scope: string;
  /** The period and what it gets, as the history search reads them. */
  search: [period: string, gets: string];
}

export interface GestionMeta {
  /** Same id as its operation in @arquita/arca. */
  id: string;
  /** Its name in the catalog, the launcher and the lists. */
  title: string;
  /** Its name in the detail, when it is not the title. */
  detailTitle?: string;
  /** One line under the launcher title; the catalog shows the operation's description. */
  subtitle: string;
  card: ServiceCard;
  /** The ARCA service it needs, as the launcher names it. */
  service: string;
  /** The state of a job while it works in ARCA. */
  workingLabel: string;
  /** Shown in the detail when the retention cleanup deleted files of the run. */
  filesDeleted: FilesDeletedCallout;
  estimate: (input: EstimateInput) => Estimate;
}

export interface LauncherProps {
  clients: LauncherClient[];
  /** Buenos Aires ISO date. */
  today: string;
}

export interface ResultsProps {
  run: GestionDetail;
  /** `?estado=`: the filter of the jobs, as the URL says it. */
  estado: string | undefined;
}

/** What a gestión shows in its pages, for the server pages only. */
export interface GestionScreens {
  /** Same id as its meta. */
  id: string;
  /** /servicios/<id>; it may read its own data on the server first. */
  launcher: (props: LauncherProps) => ReactNode | Promise<ReactNode>;
  /** /gestiones/<run id> */
  results: (props: ResultsProps) => ReactNode | Promise<ReactNode>;
}

/** What the launcher sent besides the operation and the targets, read by its gestión. */
export type SentParams =
  | { params: Prisma.InputJsonObject }
  /** `error` is what the accountant reads; null for a request that no launcher sends. */
  | { error: string | null };

/**
 * What a gestión decides on the server when it is launched and listed. It only answers
 * questions: who owns a client, whether it can run, the limits, the rows and the queue belong to
 * lib/gestiones.ts, which asks these and never lets a gestión skip its own checks.
 */
export interface GestionServer {
  /** Same id as its meta. */
  id: string;
  /**
   * Whether a represented person can be used, from their services as ARCA wrote them. The
   * client's own person always can.
   */
  holdsService: (services: readonly string[]) => boolean;
  /** The refusal when someone chosen cannot be used. */
  badPerson: string;
  /**
   * Its failures are advised by their message only, not by their code. Only Mis Comprobantes,
   * which is older than the codes.
   */
  adviceByMessage?: true;
  readSent: (sent: Record<string, unknown>) => SentParams;
  /** How the lists describe a run, from its stored params. */
  describeRun: (params: unknown, clientsCount: number) => RunTexts;
}
