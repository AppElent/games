import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
	loadEnvironmentManifest,
	validateEnvironmentManifest,
} from "./lib/env/manifest.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
let manifest;
const placements = (environment) =>
	manifest.placementsFor(environment, { prNumber: "1" });

beforeAll(async () => {
	manifest = await loadEnvironmentManifest(root);
});

describe("Arcade Club environment manifest", () => {
	it("is data only and passes the shared validation without findings", async () => {
		const exports = await import("../env.manifest.ts");
		expect(Object.keys(exports).sort()).toEqual([
			"ENTRIES",
			"ENVIRONMENTS",
			"ENV_CONFIG",
		]);
		expect(validateEnvironmentManifest(manifest)).toEqual([]);
	});

	it("never routes local preparation to a production destination", () => {
		for (const { destination } of placements("local")) {
			expect(JSON.stringify(destination)).not.toMatch(
				/chatty-ram-217|"production"/,
			);
		}
	});

	it("writes the shared dev backend URL for web and phone in local", () => {
		// `workspace prepare --backend none` gets its URL only from env apply (APP-1558).
		const urls = placements("local")
			.filter(
				({ entry, destination }) =>
					entry.infisicalKey === "convex-url" && destination.kind === "file",
			)
			.map(({ name, destination, suppliedBy }) => [
				destination.path,
				name,
				suppliedBy,
			]);
		expect(urls).toEqual([
			[".env.local", "VITE_CONVEX_URL", null],
			["apps/mobile/.env.local", "EXPO_PUBLIC_CONVEX_URL", null],
		]);
	});

	it("keeps test-user values in local and dev", () => {
		for (const environment of ["preview", "staging", "production"]) {
			expect(
				placements(environment).filter(({ name }) => /TEST_USER/.test(name)),
			).toEqual([]);
		}
	});

	it("writes staging to the preview app, the staging GitHub Environment and the staging Convex deployment only", () => {
		const destinations = (environment) =>
			placements(environment).map(({ destination }) =>
				[
					destination.kind,
					destination.environment ??
						destination.scope ??
						destination.deployment,
				].join(" "),
			);
		expect(new Set(destinations("staging"))).toEqual(
			new Set(["convex blessed-blackbird-8", "eas preview", "github staging"]),
		);
		expect(destinations("preview").join()).not.toContain("eas");
	});

	it("names the values the preview and deploy workflows read", () => {
		const github = (environment) =>
			placements(environment)
				.filter(
					({ destination, suppliedBy }) =>
						destination.kind === "github" && !suppliedBy,
				)
				.map(({ name }) => name)
				.sort();
		expect(github("preview")).toEqual([
			"PREVIEW_CLOUDFLARE_ACCOUNT_ID",
			"PREVIEW_CLOUDFLARE_API_TOKEN",
			"PREVIEW_CONVEX_DEPLOY_KEY",
			"PREVIEW_EXPO_TOKEN",
			"PREVIEW_SENTRY_AUTH_TOKEN",
			"PREVIEW_VITE_CLERK_PUBLISHABLE_KEY",
			"PREVIEW_VITE_SENTRY_DSN",
		]);
		for (const environment of ["staging", "production"]) {
			expect(github(environment)).toEqual([
				"CLOUDFLARE_ACCOUNT_ID",
				"CLOUDFLARE_API_TOKEN",
				"CONVEX_DEPLOY_KEY",
				"SENTRY_AUTH_TOKEN",
				"VITE_CLERK_PUBLISHABLE_KEY",
				"VITE_SENTRY_DSN",
			]);
		}
	});

	it("deploys staging with its own Convex key, never the production one", () => {
		const deployKey = (environment) =>
			placements(environment).find(
				({ name, destination }) =>
					name === "CONVEX_DEPLOY_KEY" && destination.kind === "github",
			)?.entry.infisicalKey;
		expect(deployKey("staging")).toBe("convex-staging-deploy-key");
		expect(deployKey("production")).toBe("convex-deploy-key");
	});

	it("gives convex-dev.yml the dev key in the dev GitHub Environment, never in local", () => {
		expect(
			placements("dev").filter(({ name }) => name === "CONVEX_DEPLOY_KEY"),
		).toEqual([
			expect.objectContaining({
				entry: expect.objectContaining({ infisicalKey: "convex-deploy-key" }),
				destination: expect.objectContaining({
					kind: "github",
					scope: "dev",
				}),
			}),
		]);
		expect(
			placements("local").filter(({ name }) => name === "CONVEX_DEPLOY_KEY"),
		).toEqual([]);
	});
});
