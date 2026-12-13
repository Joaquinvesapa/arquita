import { prisma } from "@gestion-arca/db";

import { getSessionUser } from "@/lib/session";

/** Only the session user's own photo is served; anything else is a 404 (no probing of ids). */
export async function GET(_request: Request, ctx: RouteContext<"/api/avatar/[userId]">) {
  const { userId } = await ctx.params;
  const user = await getSessionUser();
  if (!user) return new Response(null, { status: 401 });
  if (user.id !== userId) return new Response(null, { status: 404 });

  const avatar = await prisma.userAvatar.findUnique({ where: { userId } });
  if (!avatar) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(avatar.data), {
    headers: {
      "Content-Type": "image/webp",
      // `?v=` (from user.image) changes with every upload, so the response can be immutable.
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
