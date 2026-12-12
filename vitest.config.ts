import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["tests/**/*.test.ts", "pipeline/**/*.test.ts", "site/**/*.test.ts"] },
});
