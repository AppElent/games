// @vitest-environment node
import { describe, expect, it } from "vitest";
import { installEnv } from "./install-env.mjs";

describe("installEnv", () => {
	it("drops credential-named variables", () => {
		const env = installEnv({
			EXPO_TOKEN: "x",
			SENTRY_AUTH_TOKEN: "x",
			ACTIONS_RUNTIME_TOKEN: "x",
			ACTIONS_ID_TOKEN_REQUEST_TOKEN: "x",
			GITHUB_TOKEN: "x",
			CONVEX_DEPLOY_KEY: "x",
			KEY: "x",
			DB_PASSWORD: "x",
			CLERK_SECRET_KEY: "x",
			npm_config__auth: "x",
			GOOGLE_APPLICATION_CREDENTIALS: "x",
			SSH_AUTH_SOCK: "/agent.sock",
		});
		expect(env).toEqual({});
	});

	it("keeps what pnpm and Node need", () => {
		const kept = {
			PATH: "/bin",
			HOME: "/home/runner",
			CI: "true",
			PNPM_HOME: "/pnpm",
			NODE_OPTIONS: "--max-old-space-size=4096",
			npm_config_store_dir: "/store",
			RUNNER_TEMP: "/tmp",
			KEYCHAIN_PATH: "/k",
			MONKEY: "x",
			HTTPS_PROXY: "http://proxy:3128",
			NO_PROXY: "localhost",
		};
		expect(installEnv({ ...kept, EXPO_TOKEN: "x" })).toEqual(kept);
	});
});
