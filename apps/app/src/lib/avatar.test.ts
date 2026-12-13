import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { AVATAR_MAX_BYTES, AvatarError, avatarUrl, processAvatar } from "./avatar.ts";

async function image(format: "png" | "jpeg" | "webp" | "gif", width = 40, height = 20) {
  const base = sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 40, b: 40 } },
  });
  return base[format]().toBuffer();
}

async function rejection(input: Buffer): Promise<AvatarError | undefined> {
  return processAvatar(input).then(
    () => undefined,
    (error: unknown) => (error instanceof AvatarError ? error : undefined),
  );
}

describe("processAvatar", () => {
  it.each(["png", "jpeg", "webp"] as const)("re-encodes %s to a 256x256 webp", async (format) => {
    const out = await processAvatar(await image(format));
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("webp");
    expect([meta.width, meta.height]).toEqual([256, 256]);
  });

  it("strips metadata such as EXIF", async () => {
    const withExif = await sharp(await image("jpeg"))
      .withExif({ IFD0: { Copyright: "secret" } })
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();
    expect((await sharp(await processAvatar(withExif)).metadata()).exif).toBeUndefined();
  });

  it("strips XMP metadata", async () => {
    const xmp = Buffer.from(
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/></x:xmpmeta>',
    );
    const withXmp = await sharp(await image("png"))
      .withXmp(xmp.toString())
      .toBuffer();
    expect((await sharp(withXmp).metadata()).xmp).toBeDefined();
    expect((await sharp(await processAvatar(withXmp)).metadata()).xmp).toBeUndefined();
  });

  it("rejects TIFF input", async () => {
    const error = await rejection(
      await sharp(await image("png"))
        .tiff()
        .toBuffer(),
    );
    expect(error?.message).toBe("Ese archivo no es una imagen JPG, PNG o WebP");
  });

  it("rejects files that are not images, whatever their name or MIME says", async () => {
    const error = await rejection(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"));
    expect(error?.message).toBe("Ese archivo no es una imagen JPG, PNG o WebP");
  });

  it("rejects images of another format", async () => {
    const error = await rejection(await image("gif"));
    expect(error?.message).toBe("Ese archivo no es una imagen JPG, PNG o WebP");
  });

  it("rejects files over 5 MB", async () => {
    const error = await rejection(Buffer.alloc(AVATAR_MAX_BYTES + 1));
    expect(error?.message).toBe("La foto pesa más de 5 MB. Probá con una más liviana.");
  });
});

describe("avatarUrl", () => {
  it("points to the authenticated route with a version for cache busting", () => {
    expect(avatarUrl("u1", new Date(1234))).toBe("/api/avatar/u1?v=1234");
  });
});
