import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ResultsRow, ResultsTable } from "./gestion-detail.tsx";

vi.mock("@/components/gestion-retry", () => ({ GestionRetry: () => null }));

describe("ResultsTable", () => {
  const html = renderToStaticMarkup(
    <ResultsTable
      caption="Trabajos"
      titles={["Cliente", "Estado", "Archivos"]}
      stateWidth="w-[30%]"
    >
      <ResultsRow
        who="Ana Suárez"
        state="Falló"
        note="ARCA no está respondiendo"
        results="Sin archivos"
      />
    </ResultsTable>,
  );

  it("is a table for a screen reader also where its rows are displayed as blocks", () => {
    const roles = [...html.matchAll(/ role="([a-z]+)"/g)].map(([, role]) => role).join(" ");
    expect(roles).toBe(
      "table rowgroup row columnheader columnheader columnheader rowgroup row cell cell cell",
    );
  });

  it("says each thing once, in the order it is read", () => {
    const texts = html.split(/<[^>]*>/).filter(Boolean);
    expect(texts.join(" · ")).toBe(
      "Trabajos · Cliente · Estado · Archivos · Ana Suárez · Falló · ARCA no está respondiendo · Sin archivos",
    );
  });
});
