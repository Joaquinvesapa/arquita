import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// Route handlers import with the `@/` alias (tsconfig paths); tests resolve it the same way.
export default defineConfig({
  resolve: { alias: { "@/": fileURLToPath(new URL("./src/", import.meta.url)) } },
});
