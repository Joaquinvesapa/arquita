"use server";

import { prisma } from "@gestion-arca/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { uniqueViolationMentions } from "@/lib/prisma-errors";
import {
  fullName,
  isProfileComplete,
  validateEmail,
  validateFirstName,
  validateLastName,
} from "@/lib/profile";
import { getSessionUser } from "@/lib/session";
import { validateUsername } from "@/lib/user-accounts";

export type ProfileField = "firstName" | "lastName" | "email" | "username";
export type ProfileErrors = Partial<Record<ProfileField, string>>;

export type UpdateProfileResult =
  | { ok: true; complete: boolean }
  | { ok: false; errors: ProfileErrors; formError?: string };

const inputSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  username: z.string(),
});

const EMAIL_TAKEN = "Ese email ya está en uso";
const USERNAME_TAKEN = "Ese usuario ya está en uso. Probá con otro.";

/** Updates only the session user's profile (S1). Never throws raw database errors. */
export async function updateProfile(raw: unknown): Promise<UpdateProfileResult> {
  const user = await getSessionUser();
  if (!user)
    return { ok: false, errors: {}, formError: "Tu sesión venció. Volvé a iniciar sesión." };

  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, errors: {}, formError: "No pudimos guardar el perfil. Probá de nuevo." };
  }
  const firstName = parsed.data.firstName.trim();
  const lastName = parsed.data.lastName.trim();
  const email = parsed.data.email.trim().toLowerCase();
  const username = parsed.data.username.trim();

  const errors: ProfileErrors = {};
  const firstNameError = validateFirstName(firstName);
  if (firstNameError) errors.firstName = firstNameError;
  const lastNameError = validateLastName(lastName);
  if (lastNameError) errors.lastName = lastNameError;
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  const usernameError = validateUsername(username);
  if (usernameError) errors.username = usernameError;

  // Uniqueness against other users (the session user's own values are always fine).
  if (!errors.email) {
    const taken = await prisma.user.findFirst({
      where: { email, NOT: { id: user.id } },
      select: { id: true },
    });
    if (taken) errors.email = EMAIL_TAKEN;
  }
  if (!errors.username) {
    const taken = await prisma.user.findFirst({
      where: { username: username.toLowerCase(), NOT: { id: user.id } },
      select: { id: true },
    });
    if (taken) errors.username = USERNAME_TAKEN;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  try {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        firstName,
        lastName,
        name: fullName(firstName, lastName),
        email,
        username: username.toLowerCase(),
        displayUsername: username,
      },
    });
  } catch (error) {
    // Lost a race against another save: report it as the field message, not as a raw error.
    if (uniqueViolationMentions(error, "username")) {
      return { ok: false, errors: { username: USERNAME_TAKEN } };
    }
    if (uniqueViolationMentions(error, "email")) {
      return { ok: false, errors: { email: EMAIL_TAKEN } };
    }
    return { ok: false, errors: {}, formError: "No pudimos guardar el perfil. Probá de nuevo." };
  }

  revalidatePath("/", "layout");
  return { ok: true, complete: isProfileComplete({ firstName, lastName, email }) };
}
