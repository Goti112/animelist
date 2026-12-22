import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    // Loading the database snapshot is slow when other suites run alongside.
    hookTimeout: 30_000,
    environment: "node",
    globalSetup: "tests/global-setup.ts",
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/**/*.integration.test.ts"],
  },
});
