import { normalizeCuit } from "../lib/cuit.ts";

/** Formats what the user types as `XX-XXXXXXXX-X`: digits only (max 11), dashes inserted. */
export function maskCuitInput(value: string): string {
  const digits = normalizeCuit(value).slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 10) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10)}`;
}
