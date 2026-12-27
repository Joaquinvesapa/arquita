// What the app needs to know about a gestión in the browser. No imports from @arquita/arca.
import type { ComponentType } from "react";

import type { Estimate, EstimateInput } from "@/lib/gestion-form";
import type { LauncherClient, LauncherPerson } from "@/lib/gestion-states";
import type { HistoryItemInput } from "@/lib/gestiones-history";
import type { FilesDeletedCallout } from "@/lib/retention-copy";

export type ServiceIconName = "sheet" | "file" | "grid";

export interface ServiceCard {
  eyebrow: string;
  category: string;
  output: string;
  icon: ServiceIconName;
}

/** What a run asked for, as the lists have it. */
export type RunSummary = Pick<HistoryItemInput, "dateFrom" | "dateTo" | "kinds" | "ccma"> & {
  clientsCount: number;
};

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
  /** Whether it can run on a person: decides who can be chosen and which clients are ready. */
  canUse: (person: LauncherPerson) => boolean;
  /** The state of a job while it works in ARCA. */
  workingLabel: string;
  /** Shown in the detail when the retention cleanup deleted files of the run. */
  filesDeleted: FilesDeletedCallout;
  estimate: (input: EstimateInput) => Estimate;
  describeRun: (run: RunSummary) => RunTexts;
}

export interface LauncherProps {
  clients: LauncherClient[];
  /** Buenos Aires ISO date. */
  today: string;
}

/** What a gestión shows in its pages, for the server pages only. */
export interface GestionScreens {
  /** Same id as its meta. */
  id: string;
  /** /servicios/<id> */
  Launcher: ComponentType<LauncherProps>;
}
