import { describe } from "vitest";

import { gestionPages, pagesEnabled } from "@/test/gestion-pages";
import { itLaunchesLikeEveryGestion } from "@/test/launch-contract";

describe.skipIf(!pagesEnabled)("launching Mis Comprobantes (database)", () => {
  itLaunchesLikeEveryGestion(gestionPages(), {
    operation: "mis-comprobantes",
    params: { kinds: ["emitidos"], dateFrom: "2026-11-01", dateTo: "2026-11-30" },
    badPerson: "Alguna de las personas elegidas no se puede usar para Mis Comprobantes.",
    badParams: {
      over: { dateTo: "2026-12-27" },
      error: "La fecha hasta tiene que ser como máximo ayer",
    },
    unknownKey: "ignored",
  });
});
