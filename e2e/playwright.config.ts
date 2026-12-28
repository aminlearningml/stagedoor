import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  use: { baseURL: process.env["WEB_URL"] ?? "http://stagedoor-web:3000" },
  reporter: "line",
  outputDir: "/tmp/test-results",
});
