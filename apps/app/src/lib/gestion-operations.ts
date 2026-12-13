import { operations } from "@gestion-arca/arca";

/** Operations the accountant can launch (internal ones such as verify-credential excluded). */
export function publicOperationIds(): string[] {
  return operations.filter((operation) => operation.internal !== true).map((o) => o.id);
}

export function isPublicOperation(id: string): boolean {
  return publicOperationIds().includes(id);
}
