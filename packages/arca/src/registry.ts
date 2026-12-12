import { ArcaError } from "./errors.ts";
import type { ArcaOperation } from "./operation.ts";
import { ccma } from "./operations/ccma/index.ts";
import { constanciaInscripcion } from "./operations/constancia-inscripcion/index.ts";
import { datosRegistrales } from "./operations/datos-registrales/index.ts";
import { misComprobantes } from "./operations/mis-comprobantes/index.ts";
import { syncRelations } from "./operations/sync-relations/index.ts";
import { verifyCredential } from "./operations/verify-credential/index.ts";

/**
 * Every available operation. Add new ones here.
 */
// oxlint-disable-next-line typescript/no-explicit-any -- heterogeneous registry
export const operations: readonly ArcaOperation<any, unknown>[] = [
  verifyCredential,
  syncRelations,
  misComprobantes,
  constanciaInscripcion,
  datosRegistrales,
  ccma,
];

// oxlint-disable-next-line typescript/no-explicit-any -- heterogeneous registry
export function getOperation(id: string): ArcaOperation<any, unknown> {
  const operation = operations.find((candidate) => candidate.id === id);
  if (!operation) throw new ArcaError("UNKNOWN_OPERATION", `Operación desconocida: ${id}`);
  return operation;
}

/** Operations the accountant can pick for a gestión (internal ones excluded). */
// oxlint-disable-next-line typescript/no-explicit-any -- heterogeneous registry
export function publicOperations(): readonly ArcaOperation<any, unknown>[] {
  return operations.filter((operation) => operation.internal !== true);
}
