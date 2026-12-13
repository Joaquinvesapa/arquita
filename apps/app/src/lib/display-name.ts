/** Initials for the avatar: first letters of the first two words of the name, else the username. */
export function initialsFor(name: string, username: string | null | undefined): string {
  const fromName = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  if (fromName) return fromName;
  return username?.trim()[0]?.toUpperCase() ?? "?";
}

/** Avatar initials of a profile: first letter of nombre + apellido, else of the username. */
export function profileInitials(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
  username: string | null | undefined,
): string {
  const letters = [firstName, lastName]
    .map((part) => part?.trim()[0]?.toUpperCase() ?? "")
    .join("");
  return letters || initialsFor("", username);
}
