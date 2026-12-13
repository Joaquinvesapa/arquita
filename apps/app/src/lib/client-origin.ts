/** Where the client form was opened from (`?desde=`): the client view or the list. */
export type ClientOrigin = "ficha" | "lista";

/** Parses the `desde` search param; anything unknown is undefined. */
export function parseClientOrigin(value: string | string[] | undefined): ClientOrigin | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  return first === "ficha" || first === "lista" ? first : undefined;
}

export function clientEditHref(id: string, origin: ClientOrigin): string {
  return `/clientes/${id}/editar?desde=${origin}`;
}

export function clientCreateHref(): string {
  return "/clientes/nuevo";
}

/** Page to go back to from the form, and after a successful save. */
export function clientReturnHref(
  form: { mode: "create" } | { mode: "edit"; id: string; origin?: ClientOrigin },
): string {
  if (form.mode === "create") return "/clientes";
  return form.origin === "lista" ? "/clientes" : `/clientes/${form.id}`;
}
