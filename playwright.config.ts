import { defineConfig } from "@playwright/test";
export default defineConfig({ testDir: "tests/e2e", timeout: 120_000, workers: 1, use: { baseURL: process.env.E2E_URL ?? "http://localhost:3000", locale: "pt-BR", timezoneId: "America/Sao_Paulo", viewport: { width: 1360, height: 860 }, screenshot: "only-on-failure", launchOptions: { executablePath: process.env.CHROME_PATH } } });
