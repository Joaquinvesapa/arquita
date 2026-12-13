import sharp from "sharp";

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_SIZE = 256;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);

/** A rejected upload; the message is shown to the user as is. */
export class AvatarError extends Error {}

/** `user.image` value: the authenticated route plus a version that busts the immutable cache. */
export function avatarUrl(userId: string, updatedAt: Date): string {
  return `/api/avatar/${encodeURIComponent(userId)}?v=${updatedAt.getTime()}`;
}

/**
 * Validates by sniffing the bytes (never the client MIME) and re-encodes to a 256x256 WebP.
 * Re-encoding drops EXIF and any other metadata.
 */
export async function processAvatar(input: Buffer): Promise<Buffer> {
  if (input.length > AVATAR_MAX_BYTES) {
    throw new AvatarError("La foto pesa más de 5 MB. Probá con una más liviana.");
  }
  const notImage = new AvatarError("Ese archivo no es una imagen JPG, PNG o WebP");
  try {
    const { format } = await sharp(input).metadata();
    if (!format || !ALLOWED_FORMATS.has(format)) throw notImage;
    return await sharp(input)
      .rotate()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch (error) {
    if (error instanceof AvatarError) throw error;
    throw notImage;
  }
}
