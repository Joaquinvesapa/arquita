import { describe, expect, it } from "vitest";

import { ArcaError } from "./errors.ts";
import type { OperationContext } from "./operation.ts";
import { CCMA_OPERATION } from "./operations/ccma/index.ts";
import { CONSTANCIA_INSCRIPCION_OPERATION } from "./operations/constancia-inscripcion/index.ts";
import { DATOS_REGISTRALES_OPERATION } from "./operations/datos-registrales/index.ts";
import { MIS_COMPROBANTES_OPERATION } from "./operations/mis-comprobantes/index.ts";
import { SYNC_RELATIONS_OPERATION } from "./operations/sync-relations/index.ts";
import { VERIFY_CREDENTIAL_OPERATION } from "./operations/verify-credential/index.ts";
import { getOperation, operations, publicOperations } from "./registry.ts";

function thrownBy(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("expected function to throw");
}

describe("operation registry", () => {
  it("has unique operation ids", () => {
    const ids = operations.map((operation) => operation.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has the internal verify-credential operation, hidden from the gestión picker", async () => {
    const operation = getOperation(VERIFY_CREDENTIAL_OPERATION);
    expect(operation.internal).toBe(true);
    expect(operation.paramsSchema.safeParse({}).success).toBe(true);
    expect(operation.paramsSchema.safeParse({ period: "2026-11" }).success).toBe(false);
    expect(publicOperations().map((o) => o.id)).not.toContain(VERIFY_CREDENTIAL_OPERATION);
    // The worker logs in before run(): reaching run() is the proof.
    const context = { log: () => undefined } as unknown as OperationContext;
    await expect(operation.run(context, {})).resolves.toEqual({ verified: true });
  });

  it("offers mis-comprobantes, constancia-inscripcion, datos-registrales and ccma as gestiones and keeps sync-relations internal", () => {
    expect(publicOperations().map((o) => o.id)).toEqual([
      MIS_COMPROBANTES_OPERATION,
      CONSTANCIA_INSCRIPCION_OPERATION,
      DATOS_REGISTRALES_OPERATION,
      CCMA_OPERATION,
    ]);
    expect(getOperation(SYNC_RELATIONS_OPERATION).internal).toBe(true);
    expect(getOperation(MIS_COMPROBANTES_OPERATION).label).toBe("Descargar Mis Comprobantes");
  });

  it("rejects unknown operations with a non-retryable UNKNOWN_OPERATION", () => {
    const error = thrownBy(() => getOperation("does-not-exist"));
    expect(error).toBeInstanceOf(ArcaError);
    expect(error).toMatchObject({ code: "UNKNOWN_OPERATION", retryable: false });
  });
});

describe("ArcaError", () => {
  it("only retries when ARCA is unavailable", () => {
    expect(new ArcaError("ARCA_UNAVAILABLE", "x").retryable).toBe(true);
    expect(new ArcaError("INVALID_CREDENTIALS", "x").retryable).toBe(false);
  });
});
