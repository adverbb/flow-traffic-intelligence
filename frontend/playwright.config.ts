import { defineConfig } from "@playwright/test";
export default defineConfig({
  // Browser scenarios share one live simulation engine.
  workers: 1,
  testDir: "./tests",
  use: {
    baseURL: "http://localhost:5173",
    headless: true,
    channel: process.env.FLOW_BROWSER_CHANNEL || "chrome",
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
  webServer: {
    command: "pnpm run dev",
    url: "http://localhost:5173",
    reuseExistingServer: true,
    timeout: 30000,
  },
});
