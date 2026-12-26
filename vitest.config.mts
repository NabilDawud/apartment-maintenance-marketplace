import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig({
  resolve: { alias: { "@": src } },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          setupFiles: ["tests/integration/env.ts"],
          globalSetup: ["tests/integration/database.ts"],
          // Hashing passwords is slow on purpose, and these tests register many accounts.
          testTimeout: 20_000,
          hookTimeout: 20_000,
        },
      },
      {
        extends: true,
        test: {
          name: "browser",
          include: ["tests/browser/**/*.test.ts"],
          setupFiles: ["tests/browser/env.ts"],
          globalSetup: ["tests/browser/app.ts"],
          testTimeout: 60_000,
          hookTimeout: 60_000,
          // As long as `visit` gives the page itself. One second, the default, is too short on a slow computer.
          expect: { poll: { timeout: 10_000 } },
        },
      },
    ],
  },
});
