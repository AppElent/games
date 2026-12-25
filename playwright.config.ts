import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3055";

export default defineConfig({
	testDir: "./e2e",
	testMatch: "**/*.e2e.ts",
	workers: 1,
	forbidOnly: !!process.env.CI,
	timeout: 90_000,
	expect: { timeout: 20_000 },
	use: { baseURL, actionTimeout: 20_000 },
	webServer: {
		command: "pnpm dev --host 127.0.0.1 --port 3055 --strictPort",
		url: baseURL,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
	},
});
