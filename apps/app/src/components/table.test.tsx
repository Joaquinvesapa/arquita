import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ccma } from "@/gestiones/ccma/meta";

import type { Launcher } from "./gestion-launcher.tsx";
import { GestionesHistory } from "./gestiones-history.tsx";
import { LauncherClients } from "./launcher-clients.tsx";

vi.mock("@/app/(app)/gestiones/actions", () => ({}));

/** The elements of a table without the role that a block can take from them. */
const withoutRole = (html: string) =>
  [...html.matchAll(/<(?:table|thead|tbody|tr|th|td)(?=[\s>])[^>]*>/g)]
    .map(([element]) => element)
    .filter((element) => !element.includes(' role="'));

describe("the lists that are blocks on a phone", () => {
  it("keeps the roles of a table in the history of gestiones", () => {
    const html = renderToStaticMarkup(
      <GestionesHistory
        services={[]}
        items={[
          {
            id: "run",
            operationId: "ccma",
            operationLabel: "CCMA",
            launchedAt: "27/12/2026 11:05",
            progress: { total: 2, done: 1, failed: 0, active: 1 },
            state: "running",
            queued: false,
            clientsCount: 2,
            searchText: "ccma",
            texts: { gets: null, period: null, scope: "", search: ["", ""] },
          },
        ]}
      />,
    );
    expect(html).toContain("<td");
    expect(withoutRole(html)).toEqual([]);
  });

  it("keeps the roles of a table in the clients of a launcher, with the persons open", () => {
    const person = { hasService: true, gestiones: ["ccma"] };
    const client: Launcher["clients"][number] = {
      id: "ana",
      name: "Ana Suárez",
      cuit: "20284561237",
      active: true,
      hasCredential: true,
      credentialStatus: "saved",
      hasRelations: true,
      relationsSyncedAt: null,
      ivaCondition: null,
      persons: [
        { ...person, cuit: "20284561237", name: "Ana Suárez", own: true },
        { ...person, cuit: "30715984326", name: "Los Aromos", own: false },
      ],
    };
    const html = renderToStaticMarkup(
      <LauncherClients
        launcher={{
          meta: ccma,
          clients: [client],
          runnable: [client],
          selection: { ana: ["20284561237"] },
          setSelection: () => undefined,
          counts: { clients: 1, persons: 1 },
          estimateText: null,
          noClients: null,
        }}
      />,
    );
    expect(html).toContain("Los Aromos");
    expect(withoutRole(html)).toEqual([]);
  });
});
