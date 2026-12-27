import { describe } from "vitest";

import { gestionPages, pagesEnabled } from "@/test/gestion-pages";
import { itLaunchesLikeEveryGestion } from "@/test/launch-contract";

describe.skipIf(!pagesEnabled)("launching Datos registrales (database)", () => {
  itLaunchesLikeEveryGestion(gestionPages(), {
    operation: "datos-registrales",
    params: {},
    badPerson: "Alguna de las personas elegidas no se puede usar para Datos registrales.",
    badParams: {
      over: { kinds: ["emitidos"] },
      error: "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.",
    },
    unknownKey: "refused",
  });
});
