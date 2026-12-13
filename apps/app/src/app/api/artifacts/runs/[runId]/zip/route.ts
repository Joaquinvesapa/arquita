import {
  artifactStorageDir,
  attachmentDisposition,
  getOwnedRunOperation,
  listRunArtifacts,
  resolvableArtifacts,
  runZipName,
  zipArtifactStream,
} from "@/lib/artifacts";
import { getSessionUser } from "@/lib/session";

/** "Descargar todo (ZIP)": the files of the session user's gestión, zipped on the fly. */
export async function GET(_request: Request, ctx: RouteContext<"/api/artifacts/runs/[runId]/zip">) {
  const user = await getSessionUser();
  if (!user) return new Response(null, { status: 401 });
  const { runId } = await ctx.params;

  const files = await listRunArtifacts(user.id, runId);
  if (!files || files.length === 0) return new Response(null, { status: 404 });
  const operationType = await getOwnedRunOperation(user.id, runId);
  if (!operationType) return new Response(null, { status: 404 });

  // Checked before streaming: an empty ZIP would look like a successful download.
  const storageDir = artifactStorageDir();
  const available = await resolvableArtifacts(storageDir, files);
  if (available.length === 0) return new Response(null, { status: 404 });

  return new Response(zipArtifactStream(storageDir, available), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": attachmentDisposition(runZipName(operationType, runId)),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
