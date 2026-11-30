import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    include: ["src/**/*.itest.tsx"],
    setupFiles: ["src/test/setup.ts"],
    passWithNoTests: true,
    // jsdom + user-event keyboard drags take 3-5 s each on GitHub runners (dnd.itest.tsx), right at
    // Vitest's 5 s default; one went 5.2 s on 6ea85b8. A higher budget for integration tests only.
    testTimeout: 20_000,
  },
});
