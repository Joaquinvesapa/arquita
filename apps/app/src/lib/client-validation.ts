import { isValidCuit, normalizeCuit } from "./cuit.ts";

export const CLIENT_NAME_MAX_LENGTH = 120;
export const IVA_CONDITIONS = ["MONOTRIBUTISTA", "RESPONSABLE_INSCRIPTO"] as const;
export type IvaConditionValue = (typeof IVA_CONDITIONS)[number];

export const IVA_INVALID_MESSAGE = "Elegí una condición válida";

export type ClientField = "name" | "cuit" | "ivaCondition" | "clave";
export type ClientErrors = Partial<Record<ClientField, string>>;

export interface ClientInput {
  name: string;
  cuit: string;
  ivaCondition: string;
  clave: string;
  /** "Tiene relaciones además de la suya"; absent counts as off. */
  hasRelations?: boolean;
}

export const RELATIONS_NEED_KEY_MESSAGE =
  "Cargá la clave fiscal: la necesitamos para leer las relaciones en ARCA.";

export type ClientValidationMode = { mode: "create" } | { mode: "edit"; changeKey: boolean };

export interface ClientValues {
  name: string;
  /** 11 digits, no dashes. */
  cuit: string;
  /** Null = "No aplica" (neither monotributista nor responsable inscripto). */
  ivaCondition: IvaConditionValue | null;
  /** The clave to encrypt, or null when the stored one is kept (edit without key change). */
  clave: string | null;
  /** The accountant's check: the persons this clave represents are read from ARCA. */
  hasRelations: boolean;
}

export type ClientValidation =
  | { ok: true; values: ClientValues }
  | { ok: false; errors: ClientErrors };

export function validateClientName(value: string): string | null {
  const name = value.trim();
  if (!name) return "Ingresá el nombre o la razón social";
  if (name.length > CLIENT_NAME_MAX_LENGTH) {
    return `El nombre puede tener hasta ${CLIENT_NAME_MAX_LENGTH} caracteres`;
  }
  return null;
}

export function validateClientCuit(value: string): string | null {
  const digits = normalizeCuit(value);
  if (!/^[\d\-.\s]*$/.test(value) || digits.length !== 11)
    return "El CUIT tiene que tener 11 dígitos";
  if (!isValidCuit(digits)) return "El CUIT no es válido: revisá el último dígito";
  return null;
}

export function isIvaCondition(value: string): value is IvaConditionValue {
  return (IVA_CONDITIONS as readonly string[]).includes(value);
}

/**
 * Field rules for creating/editing a client. Uniqueness of the CUIT is checked against the
 * database by the action. The clave is never trimmed or altered when stored (it may legitimately contain spaces); one made
 * only of whitespace counts as missing.
 */
export function validateClientInput(
  input: ClientInput,
  options: ClientValidationMode,
): ClientValidation {
  const errors: ClientErrors = {};

  const nameError = validateClientName(input.name);
  if (nameError) errors.name = nameError;
  const cuitError = validateClientCuit(input.cuit);
  if (cuitError) errors.cuit = cuitError;
  // Optional (L7): empty means "No aplica" and is stored as null.
  const ivaCondition = input.ivaCondition === "" ? null : input.ivaCondition;
  if (ivaCondition !== null && !isIvaCondition(ivaCondition)) {
    errors.ivaCondition = IVA_INVALID_MESSAGE;
  }

  const keepsKey = options.mode === "edit" && !options.changeKey;
  if (!keepsKey && input.clave.trim().length === 0) {
    errors.clave =
      options.mode === "create"
        ? input.hasRelations
          ? RELATIONS_NEED_KEY_MESSAGE
          : "Ingresá la clave fiscal"
        : "Ingresá la clave nueva o mantené la guardada";
  }

  if (Object.keys(errors).length > 0 || (ivaCondition !== null && !isIvaCondition(ivaCondition))) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    values: {
      name: input.name.trim(),
      cuit: normalizeCuit(input.cuit),
      ivaCondition,
      clave: keepsKey ? null : input.clave,
      hasRelations: input.hasRelations === true,
    },
  };
}

/** Result of creating/updating/toggling a client; never carries raw database errors. */
export type ClientWriteResult =
  | {
      ok: true;
      id: string;
      /** Set by the save: this client's relations are being read from ARCA now. */
      readRelations?: boolean;
    }
  | { ok: false; errors: ClientErrors; formError?: string; notFound?: true };

export const CLIENT_NOT_FOUND = "No encontramos ese cliente";

export function duplicateCuitMessage(existingName: string): string {
  return `Ya tenés un cliente con este CUIT: ${existingName}`;
}
