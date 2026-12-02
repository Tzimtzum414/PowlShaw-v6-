import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@powlshaw/contracts": fileURLToPath(
        new URL("./packages/contracts/src/index.ts", import.meta.url),
      ),
      "@powlshaw/asset-pipeline": fileURLToPath(
        new URL("./tools/asset-pipeline/src/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: ["tests/**/*.test.ts", "packages/**/*.test.ts", "tools/**/*.test.ts"],
    environment: "node",
    // @libsql/client ships a native addon that can segfault a worker thread at
    // exit; fork isolation keeps the vitest process exit code truthful.
    pool: "forks",
  },
});
