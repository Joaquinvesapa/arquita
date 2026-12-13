import { z } from "zod";

import { defineOperation } from "../../operation.ts";

export const VERIFY_CREDENTIAL_OPERATION = "verify-credential";

/**
 * Checks a client's clave fiscal: the worker logs in (or reuses a live
 * session) before calling run(), so reaching run() means ARCA accepted it and
 * the worker has already recorded lastLoginOk. Launched from the client's page
 * ("Probar clave"), never offered as a gestión.
 */
export const verifyCredential = defineOperation({
  id: VERIFY_CREDENTIAL_OPERATION,
  label: "Probar clave fiscal",
  description: "Ingresa a ARCA con la clave fiscal del cliente para confirmarla.",
  internal: true,
  paramsSchema: z.object({}).strict(),
  retention: {},
  run: (context) => {
    context.log("clave fiscal verified");
    return Promise.resolve({ verified: true });
  },
});
