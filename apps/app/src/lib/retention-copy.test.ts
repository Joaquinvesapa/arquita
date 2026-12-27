import { describe, expect, it } from "vitest";

import { EXPIRED_PDF_NOTE, FILES_DELETED_LABEL } from "./retention-copy.ts";

describe("retention copy (design/constancia-inscripcion artboards 02 and 03)", () => {
  it("labels a job whose files were deleted", () => {
    expect(FILES_DELETED_LABEL).toBe("Archivos eliminados");
  });

  it("has the client view note of artboard 03", () => {
    expect(EXPIRED_PDF_NOTE).toBe("El PDF ya se eliminó.");
  });
});
