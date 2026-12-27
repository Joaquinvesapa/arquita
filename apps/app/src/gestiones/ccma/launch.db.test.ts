import { describe } from "vitest";

import { gestionPages, pagesEnabled } from "@/test/gestion-pages";
import { itLaunchesLikeEveryGestion } from "@/test/launch-contract";

describe.skipIf(!pagesEnabled)("launching CCMA (database)", () => {
  itLaunchesLikeEveryGestion(gestionPages(), {
    operation: "ccma",
    params: { periodFrom: "2026-01", periodTo: "2026-12", outputs: ["xlsx", "pdf"] },
    badPerson: "Alguna de las personas elegidas no se puede usar para el CCMA.",
    badParams: {
      over: { outputs: [] },
      error: "Elegí al menos una: Excel, PDF de ARCA o los dos.",
    },
    unknownKey: "refused",
  });
});
