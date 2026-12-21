import { workflow } from "@workflow/vitest";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tsconfigPaths(), workflow()],
  test: {
    environment: "node",
    include: ["tests/**/*.integration.test.ts"],
    testTimeout: 30_000,
  },
});
