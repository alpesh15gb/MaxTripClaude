import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } }, // tsconfig keeps JSX for Next; tests that import pages need it compiled
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 30000,
    fileParallelism: false,
    globalSetup: ["tests/global-setup.ts"],
    setupFiles: ["tests/sell-everything.ts"],
    env: { DATABASE_URL: "file:./test.db", SUPPLIER_MODE: "mock", PAYMENT_MODE: "mock", REFUNDS: "auto", AUTH_SECRET: "test-secret-test-secret-test-secret-1" },
  },
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src"), "server-only": path.resolve(import.meta.dirname, "tests/server-only-stub.ts") } },
});
