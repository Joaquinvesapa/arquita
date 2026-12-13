import { PLACEHOLDER_EMAIL_DOMAIN } from "./user-accounts.ts";

export const NAME_MAX_LENGTH = 80;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateFirstName(value: string): string | null {
  const name = value.trim();
  if (!name) return "Ingresá tu nombre";
  if (name.length > NAME_MAX_LENGTH) {
    return `El nombre puede tener hasta ${NAME_MAX_LENGTH} caracteres`;
  }
  return null;
}

export function validateLastName(value: string): string | null {
  const name = value.trim();
  if (!name) return "Ingresá tu apellido";
  if (name.length > NAME_MAX_LENGTH) {
    return `El apellido puede tener hasta ${NAME_MAX_LENGTH} caracteres`;
  }
  return null;
}

/** Format and reserved-domain rules; uniqueness is checked against the database. */
export function validateEmail(value: string): string | null {
  const email = value.trim();
  if (!email) return "Ingresá tu email";
  if (!EMAIL_PATTERN.test(email)) return "Revisá el email: falta la @ o el dominio";
  if (email.toLowerCase().endsWith(".invalid")) return "Usá un email real";
  return null;
}

export interface ProfileFields {
  firstName?: string | null;
  lastName?: string | null;
  email: string;
}

/** A profile is complete with both names and a real (non-placeholder) email. */
export function isProfileComplete({ firstName, lastName, email }: ProfileFields): boolean {
  return (
    Boolean(firstName?.trim()) &&
    Boolean(lastName?.trim()) &&
    !email.trim().toLowerCase().endsWith(`@${PLACEHOLDER_EMAIL_DOMAIN}`)
  );
}

/** `user.name` is always saved as "<firstName> <lastName>". */
export function fullName(firstName: string, lastName: string): string {
  return `${firstName.trim()} ${lastName.trim()}`;
}
