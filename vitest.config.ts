import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["src/test/setup.ts"],
    passWithNoTests: true,
    coverage: {
      provider: "v8",
      include: ["src/core/**"],
      exclude: ["src/core/**/*.test.ts", "src/core/test/**", "src/core/types.ts"],
      thresholds: { lines: 90, branches: 90 },
    },
  },
});
