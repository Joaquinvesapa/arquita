import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ccma } from "@/gestiones/ccma/meta";

import type { Launcher } from "./gestion-launcher.tsx";
import { LauncherClients } from "./launcher-clients.tsx";

vi.mock("@/app/(app)/gestiones/actions", () => ({}));

type Props = React.ComponentProps<"input">;

const clients = [
  ["Ana Suárez", "20284561237"],
  ["Los Aromos SRL", "30715984326"],
].map(([name, cuit]): Launcher["clients"][number] => ({
  id: cuit!,
  name: name!,
  cuit: cuit!,
  active: true,
  hasCredential: true,
  credentialStatus: "saved",
  hasRelations: false,
  relationsSyncedAt: null,
  ivaCondition: null,
  persons: [{ cuit: cuit!, name: name!, own: true, hasService: true, gestiones: ["ccma"] }],
}));

const launcher: Launcher = {
  meta: ccma,
  clients,
  runnable: clients,
  selection: {},
  setSelection: () => undefined,
  counts: { clients: 0, persons: 0 },
  estimateText: null,
  noClients: null,
};

/** The search box among the elements that the list returns. */
function searchBox(node: React.ReactNode): Props | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<Props>(child)) continue;
    const found = child.props.type === "search" ? child.props : searchBox(child.props.children);
    if (found) return found;
  }
}

/** The list after writing `query` in its search box. */
function search(query: string): string {
  function Searched() {
    const list = LauncherClients({ launcher });
    const box = searchBox(list)!;
    if (box.value !== query) {
      box.onChange!({ target: { value: query } } as React.ChangeEvent<HTMLInputElement>);
    }
    return list;
  }
  return renderToStaticMarkup(<Searched />);
}

const EMPTY = "No hay clientes que coincidan";
const found = (html: string) => clients.map((c) => c.name).filter((name) => html.includes(name));

describe("the search of the clients of a launcher", () => {
  it("filters by a part of the name", () => {
    expect(found(search("suár"))).toEqual(["Ana Suárez"]);
    expect(found(search(" AROMOS "))).toEqual(["Los Aromos SRL"]);
  });

  it("filters by CUIT, with and without dashes", () => {
    expect(found(search("30-71598432-6"))).toEqual(["Los Aromos SRL"]);
    expect(found(search("30715984326"))).toEqual(["Los Aromos SRL"]);
    expect(found(search("28456"))).toEqual(["Ana Suárez"]);
  });

  it("says that no client matches", () => {
    const html = search("Zárate");
    expect(found(html)).toEqual([]);
    expect(html).toContain(EMPTY);
  });

  it("shows every client when nothing is written", () => {
    for (const query of ["", "  "]) {
      const html = search(query);
      expect(found(html)).toEqual(["Ana Suárez", "Los Aromos SRL"]);
      expect(html).not.toContain(EMPTY);
    }
  });
});
