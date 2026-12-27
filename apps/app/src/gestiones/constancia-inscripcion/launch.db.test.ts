import { describe } from "vitest";

import { gestionPages, pagesEnabled } from "@/test/gestion-pages";
import { itLaunchesLikeEveryGestion } from "@/test/launch-contract";

describe.skipIf(!pagesEnabled)("launching Constancia de inscripción (database)", () => {
  itLaunchesLikeEveryGestion(gestionPages(), {
    operation: "constancia-inscripcion",
    params: {},
    badPerson:
      "Alguna de las personas elegidas no se puede usar para la Constancia de inscripción.",
    unknownKey: "refused",
  });
});
