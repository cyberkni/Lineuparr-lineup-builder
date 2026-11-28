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
      exclude: ["src/**/*.test.ts", "src/**/*.itest.tsx"],
    },
  },
});
