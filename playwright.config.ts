import { defineConfig } from "@playwright/test";
export default defineConfig({
	testDir: "tests/browser",
	use: {
		baseURL: "http://127.0.0.1:4173",
		launchOptions: process.env.CHROMIUM_PATH
			? { executablePath: process.env.CHROMIUM_PATH }
			: {},
	},
	webServer: {
		command: "corepack pnpm exec vite --config tests/spikes/vite.config.ts",
		url: "http://127.0.0.1:4173",
		reuseExistingServer: false,
	},
});
