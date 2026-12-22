import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  // One server process answers them all: more browsers only make each other wait.
  workers: 4,
  timeout: 60_000,
  use: { baseURL: "http://localhost:3000", trace: "off" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
      },
    },
  ],
  webServer: {
    command: "npm run build && npm run start",
    timeout: 240_000,
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    env: { ANILIST_MOCK: "1", MAL_MOCK: "1" },
  },
});
