import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// Route handlers import with the `@/` alias (tsconfig paths); tests resolve it the same way.
// Next keeps JSX for its own compiler (tsconfig `jsx: preserve`): tests that render a page
// need it transformed here.
export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@/": fileURLToPath(new URL("./src/", import.meta.url)) } },
});
