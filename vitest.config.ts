import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/*/test/**/*.test.ts"],
    // Far from UTC, so that code which leans on the computer's zone fails (conventions, time).
    env: { TZ: "Pacific/Auckland", WEB_APP_KEY: "test-app-key" },
  },
});
