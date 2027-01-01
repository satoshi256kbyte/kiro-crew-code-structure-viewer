// 土台の E2E(名前は `foundation/<内容>`、機能は `<機能>/<シナリオ>`。docs/品質.md)。
// ビルドしたサーバーを実プロセスで起動して、ブラウザから確かめる。外部へは通信しない。
import { defineConfig, devices } from "@playwright/test";
import { APP_PORT } from "./test/e2e-web/env";

export default defineConfig({
  testDir: "test/e2e-web",
  testMatch: "**/*.spec.ts",
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${String(APP_PORT)}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "foundation",
      testMatch: "foundation/**/*.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "scenarios",
      testIgnore: ["foundation/**"],
      dependencies: ["foundation"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "node test/e2e-web/start-fixture-server.mts",
    url: `http://127.0.0.1:${String(APP_PORT)}/healthz`,
    env: { PORT: String(APP_PORT), BIND_HOST: "127.0.0.1" },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
