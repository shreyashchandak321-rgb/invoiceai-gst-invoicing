import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:5173", trace: "retain-on-failure", ...(process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {}) },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    { command: "npx tsx e2e/server.ts", url: "http://localhost:4000/api/ready", timeout: 120_000 },
    { command: "npx vite --mode e2e", url: "http://localhost:5173", env: { VITE_CLERK_PUBLISHABLE_KEY: "pk_test_stub" } },
  ],
});
