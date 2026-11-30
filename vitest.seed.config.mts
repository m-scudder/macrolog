import { defineConfig } from "vitest/config";
import path from "node:path";

// Runs only scripts/seed-demo.seed.ts, against the PGLITE_DIR you pass in.
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "src/test/empty.ts"),
    },
  },
  test: {
    include: ["scripts/**/*.seed.ts"],
    env: { PGLITE_DIR: process.env.PGLITE_DIR ?? "" },
    testTimeout: 60000,
  },
});
