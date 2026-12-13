import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";

import {
  artifactStorageDir,
  attachmentDisposition,
  getOwnedArtifact,
  resolveArtifactPath,
} from "@/lib/artifacts";
import { getSessionUser } from "@/lib/session";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** The stored type is only trusted when it is one of the files the operations produce. */
const ALLOWED_TYPES = new Set(["text/csv", XLSX_MIME, "application/pdf"]);

/**
 * Downloads one artifact of the session user's gestiones. Another accountant's artifact, an
 * unknown id and a file outside the storage folder are all the same 404: nothing about the
 * file system or about other accounts is revealed.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/artifacts/[id]">) {
  const user = await getSessionUser();
  if (!user) return new Response(null, { status: 401 });
  const { id } = await ctx.params;

  const artifact = await getOwnedArtifact(user.id, id);
  if (!artifact) return new Response(null, { status: 404 });
  const path = await resolveArtifactPath(artifactStorageDir(), artifact.path);
  if (!path) return new Response(null, { status: 404 });

  const { size } = await stat(path);
  return new Response(Readable.toWeb(createReadStream(path)) as ReadableStream<Uint8Array>, {
    headers: {
      "Content-Type": ALLOWED_TYPES.has(artifact.mimeType)
        ? artifact.mimeType
        : "application/octet-stream",
      "Content-Disposition": attachmentDisposition(artifact.fileName),
      "Content-Length": String(size),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
