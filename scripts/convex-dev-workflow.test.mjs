import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Guards .github/workflows/convex-dev.yml (APP-1128, APP-1823, deployments
// 3.5.0): main's backend reaches the shared dev deployment without touching the
// staging or production deploy, and only the steps that need the key see it.
// The repo has no YAML parser, so this reads the block-style keys the file uses.
const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const workflow = read(".github/workflows/convex-dev.yml");
const deploy = read(".github/workflows/deploy.yml");
const devDeployment = read("env.manifest.ts").match(
	/deployments: \{[^}]*\bdev: "([\w-]+)"/,
)?.[1];

// The job's steps, each as its own block of text, keyed by name (or `uses`
// without its pinned ref, so a pin bump leaves the step list alone).
const jobHeader = workflow.split("\n    steps:\n")[0];
const steps = workflow
	.split("\n    steps:\n")[1]
	.split(/(?<!^ {6}#.*)\n(?=(?: {6}#.*\n)* {6}- )/m)
	.map((block) => ({
		name: block
			.match(/^ {6}- (?:name: (.+)|uses: ([^@\s]+))/m)
			?.slice(1)
			.find(Boolean),
		block,
	}));
const step = (name) => steps.find((s) => s.name === name)?.block ?? "";

const pathsFilter = () =>
	[
		...workflow
			.split("\n    paths:\n")[1]
			.split("\n  workflow_dispatch:")[0]
			.matchAll(/^ {6}- "([^"]+)"$/gm),
	].map((match) => match[1]);

// Every workspace package the Convex functions import, directly or through
// another workspace package, by its folder.
function importedPackages() {
	const folders = new Set();
	const walk = (dir) => {
		for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) {
				if (entry.name !== "_generated") walk(path);
			} else if (entry.name.endsWith(".ts")) {
				for (const match of read(path).matchAll(
					/from "@arcadeclub\/([\w-]+)/g,
				)) {
					folders.add(`packages/${match[1]}/**`);
				}
			}
		}
	};
	walk("convex");
	// The packages those packages depend on reach the bundle too.
	const pending = [...folders];
	while (pending.length > 0) {
		const folder = pending.pop().replace("/**", "");
		const { dependencies = {} } = JSON.parse(read(`${folder}/package.json`));
		for (const name of Object.keys(dependencies)) {
			const match = name.match(/^@arcadeclub\/([\w-]+)$/);
			const dependency = match && `packages/${match[1]}/**`;
			if (dependency && !folders.has(dependency)) {
				folders.add(dependency);
				pending.push(dependency);
			}
		}
	}
	return folders;
}

describe("Convex dev workflow", () => {
	it("runs on main pushes that change the backend, and by hand", () => {
		expect(workflow).toMatch(/\n {2}push:\n {4}branches: \[main\]\n/);
		expect(workflow).toMatch(/\n {2}workflow_dispatch:\n/);
		const paths = pathsFilter();
		expect(paths).toEqual(
			expect.arrayContaining([
				"convex/**",
				"pnpm-lock.yaml",
				".github/workflows/convex-dev.yml",
			]),
		);
		const packages = importedPackages();
		expect(packages.size).toBeGreaterThan(0);
		for (const folder of packages) expect(paths).toContain(folder);
	});

	it("never blocks, delays or cancels the staging or production deploy", () => {
		// Main joins deploy-dev; any other ref, a branch named Main included,
		// gets a group of its own (APP-2331).
		expect(workflow).toContain(
			"\nconcurrency:\n  group: $" +
				"{{ github.ref == 'refs/heads/main' && github.ref_protected && 'deploy-dev' || format('dev-refused-{0}', github.run_id) }}\n  cancel-in-progress: false\n",
		);
		expect(deploy).toMatch(/\nconcurrency:\n {2}group: deploy\n/);
		expect(workflow).not.toMatch(/^\s+needs:/m);
		expect(deploy).not.toMatch(/convex-dev|push-dev/);
	});

	it("pushes from the dev Environment with the shared dev key, checked before anything installs, never from a stale re-run", () => {
		expect(workflow).toMatch(/\n {4}environment: dev\n/);
		expect(devDeployment).toBeTruthy();
		// In the shell: an `if:` compares ignoring case (APP-2331).
		const guard = workflow.indexOf(
			'if [ "$GITHUB_REF" != refs/heads/main ]; then',
		);
		expect(workflow).not.toContain("github.ref != 'refs/heads/main'");
		const keyCheck = workflow.indexOf(`"dev:${devDeployment}|"*) ;;`);
		const keyStep = step("Check dev key");
		expect(keyStep).toContain(`"dev:${devDeployment}|"*) ;;`);
		expect(keyStep.match(/^ {12}\S.*\) /gm)).toHaveLength(2);
		const checkout = workflow.indexOf("actions/checkout@");
		expect(guard).toBeGreaterThan(0);
		expect(keyCheck).toBeGreaterThan(guard);
		expect(checkout).toBeGreaterThan(keyCheck);
		expect(workflow).not.toContain("dev:*)");
		const staleGuard = workflow.indexOf("github.run_attempt != '1'");
		expect(staleGuard).toBeGreaterThan(checkout);
		expect(workflow.indexOf("uses: ./.github/actions/setup")).toBeGreaterThan(
			staleGuard,
		);
		expect(workflow.indexOf("pnpm exec convex deploy")).toBeGreaterThan(
			staleGuard,
		);
		expect(workflow).toContain("run: pnpm exec convex deploy\n");
		expect(workflow).not.toMatch(/convex deploy --cmd|wrangler/);
	});

	it("splits the job into its named steps", () => {
		expect(steps.map(({ name }) => name)).toEqual([
			"Guard ref",
			"Check dev key",
			"actions/checkout",
			"Guard stale re-run",
			"./.github/actions/setup",
			"Push functions to dev",
			"Run migrations",
			"Function spec",
		]);
	});

	it("gives the deploy key only to the steps that use it", () => {
		expect(jobHeader).not.toMatch(/^ {4}env:/m);
		const withKey = steps
			.filter(({ block }) =>
				/CONVEX_DEPLOY_KEY: \$\{\{ secrets\.CONVEX_DEPLOY_KEY \}\}/.test(block),
			)
			.map(({ name }) => name);
		expect(withKey).toEqual([
			"Check dev key",
			"Push functions to dev",
			"Run migrations",
			"Function spec",
		]);
		expect(workflow.match(/secrets\./g)).toHaveLength(4);
	});

	it("cannot hold deploy-dev for hours", () => {
		// 15 minutes for the push plus 30 for Run migrations (APP-2218).
		expect(jobHeader).toMatch(/\n {4}timeout-minutes: 45\n/);
		expect(existsSync(join(root, "convex/migrations.ts"))).toBe(true);
		expect(step("Run migrations")).toMatch(/\n {8}timeout-minutes: 30\n/);
		expect(step("Push functions to dev")).toMatch(
			/\n {8}timeout-minutes: 10\n/,
		);
	});

	it("runs the migrations series after the push and waits until each is complete", () => {
		const run = step("Run migrations");
		expect(run).toContain("pnpm exec convex run migrations:runAll");
		expect(run).toContain("pnpm exec convex run migrations:status");
		expect(run).toContain('"$GITHUB_STEP_SUMMARY"');
		const names = steps.map(({ name }) => name);
		expect(names.indexOf("Run migrations")).toBe(
			names.indexOf("Push functions to dev") + 1,
		);
	});

	it("fails the function list on missing or bad function-spec output", () => {
		const spec = step("Function spec");
		expect(spec).toMatch(/\n {8}shell: bash\n/);
		expect(spec).toContain(`count=$(jq -e '.functions | length' "$spec")`);
		expect(spec).toMatch(/names=\$\(jq -er /);
		expect(spec).not.toMatch(/echo "[^"]*\$\(jq/);
	});
});
