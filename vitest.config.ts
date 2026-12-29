import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "node" } },
      {
        test: {
          name: "api", include: ["tests/api/**/*.test.ts"], environment: "node",
          globalSetup: "tests/api/global-setup.ts", fileParallelism: false, testTimeout: 20_000, hookTimeout: 120_000,
          env: { LOG_LEVEL: "silent" },
        },
      },
      { test: { name: "web", include: ["tests/web/**/*.test.tsx"], environment: "jsdom", setupFiles: "tests/web/setup.ts" } },
    ],
  },
});
