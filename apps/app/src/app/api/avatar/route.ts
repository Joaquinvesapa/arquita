import { prisma } from "@gestion-arca/db";
import { revalidatePath } from "next/cache";

import { AVATAR_MAX_BYTES, AvatarError, avatarUrl, processAvatar } from "@/lib/avatar";
import { getSessionUser } from "@/lib/session";

// Route handlers (not a server action) so the 5 MB upload is not cut by the 1 MB action body limit.

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Rejects cross-site requests: the browser always sends Origin on POST/DELETE. */
function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return json({ error: "Tu sesión venció. Volvé a iniciar sesión." }, 401);
  if (!isSameOrigin(request)) return json({ error: "Solicitud no permitida" }, 403);

  const header = request.headers.get("content-length");
  const declared = header === null || !/^\d+$/.test(header.trim()) ? Number.NaN : Number(header);
  if (Number.isNaN(declared)) {
    return json({ error: "No pudimos leer la foto. Probá de nuevo." }, 411);
  }
  if (declared > AVATAR_MAX_BYTES + 64 * 1024) {
    return json({ error: "La foto pesa más de 5 MB. Probá con una más liviana." }, 413);
  }

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("photo");
  } catch {
    return json({ error: "No pudimos leer la foto. Probá de nuevo." }, 400);
  }
  if (!(file instanceof File)) return json({ error: "Elegí una foto para subir." }, 400);

  if (file.size > AVATAR_MAX_BYTES) {
    return json({ error: "La foto pesa más de 5 MB. Probá con una más liviana." }, 413);
  }

  let data: Buffer;
  try {
    data = await processAvatar(Buffer.from(await file.arrayBuffer()));
  } catch (error) {
    if (error instanceof AvatarError) return json({ error: error.message }, 400);
    throw error;
  }

  const image = await prisma.$transaction(async (tx) => {
    const avatar = await tx.userAvatar.upsert({
      where: { userId: user.id },
      create: { userId: user.id, data: new Uint8Array(data) },
      update: { data: new Uint8Array(data) },
    });
    const url = avatarUrl(user.id, avatar.updatedAt);
    await tx.user.update({ where: { id: user.id }, data: { image: url } });
    return url;
  });
  revalidatePath("/", "layout");
  return json({ image });
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user) return json({ error: "Tu sesión venció. Volvé a iniciar sesión." }, 401);
  if (!isSameOrigin(request)) return json({ error: "Solicitud no permitida" }, 403);

  await prisma.$transaction([
    prisma.userAvatar.deleteMany({ where: { userId: user.id } }),
    prisma.user.update({ where: { id: user.id }, data: { image: null } }),
  ]);
  revalidatePath("/", "layout");
  return json({ image: null });
}
