// @vitest-environment node
// Runs the real script in a throwaway repository with a local bare `origin`.
// A fake `pnpm` answers the EAS and fingerprint calls, so nothing reaches EAS
// or GitHub.
import { execFile, execFileSync } from "node:child_process";
import {
	chmodSync,
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const mobileRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = "apps/mobile/scripts/ci-publish-update.mjs";
const RELEASE = "release/1.0.1";

// `$FAKE_EAS` holds `{ updates, runtimes }`: updates newest first, and the
// runtimes a production build has. The fingerprint is the `native` file.
const FAKE_PNPM = `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const args = process.argv.slice(2);
const value = (flag) => args[args.indexOf(flag) + 1];
const { updates, runtimes } = JSON.parse(readFileSync(process.env.FAKE_EAS, "utf8"));
appendFileSync(process.env.FAKE_LOG, process.cwd() + " " + args.join(" ") + "\\n");
const print = (data) => console.log(JSON.stringify(data));
if (args.includes("fingerprint:generate")) {
	print({ hash: readFileSync(join(process.cwd(), "native"), "utf8"), sources: [] });
} else if (args.includes("build:list")) {
	print(runtimes.includes(value("--runtime-version")) ? [{}] : []);
} else if (args.includes("update:list")) {
	const runtime = args.includes("--runtime-version") ? value("--runtime-version") : null;
	print({
		currentPage: updates
			.filter((u) => u.branch === value("--branch") && (!runtime || u.runtime === runtime))
			.map(({ group }) => ({ group })),
	});
} else if (args.includes("update:view")) {
	print(updates.filter((u) => u.group === value("update:view")));
}
`;

let dir;
let repo;
let server;
let running;
let eas;

function git(...args) {
	return execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
}

function write(path, text) {
	mkdirSync(dirname(join(repo, path)), { recursive: true });
	writeFileSync(join(repo, path), text);
}

/** Commits a change to the bundle (`js`) and, when given, to the runtime. */
function commit(js, native) {
	write("apps/mobile/js", js);
	if (native) write("apps/mobile/native", native);
	git("add", "-A");
	git("commit", "-qm", js);
	return git("rev-parse", "HEAD");
}

/** Records an update as the newest one on a channel's branch. */
function shipped(branch, gitCommitHash, runtime, hoursAgo = 48) {
	eas.updates.unshift({
		branch,
		gitCommitHash,
		runtime,
		group: `group-${eas.updates.length}`,
		platform: "ios",
		createdAt: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(),
	});
}

/** Puts a hotfix branch cut from `base` on the local origin; returns its head. */
function pushHotfix(base, { js = "hotfix", native } = {}) {
	git("switch", "-q", "--detach", base);
	const sha = commit(js, native);
	git("push", "-q", "--force", "origin", `HEAD:refs/heads/${RELEASE}`);
	git("switch", "-q", "main");
	return sha;
}

/** Runs `gate` or `publish`; resolves with the exit code and what it wrote. */
function run(mode, env = {}) {
	const files = {
		FAKE_EAS: join(dir, "eas.json"),
		FAKE_LOG: join(dir, "pnpm.log"),
		GITHUB_OUTPUT: join(dir, "output"),
		GITHUB_STEP_SUMMARY: join(dir, "summary"),
	};
	for (const file of Object.values(files)) writeFileSync(file, "");
	writeFileSync(files.FAKE_EAS, JSON.stringify(eas));
	const options = {
		cwd: repo,
		env: {
			...process.env,
			ANDROID_ENABLED: "",
			OTA_PRODUCTION_HOLD: "",
			HOTFIX_REF: "",
			HOTFIX_SHA: "",
			SENTRY_AUTH_TOKEN: "fake",
			PRODUCTION_ORIGIN: `http://127.0.0.1:${server.address().port}`,
			PATH: `${join(dir, "bin")}${delimiter}${process.env.PATH}`,
			RUNNER_TEMP: dir,
			...files,
			...env,
		},
	};
	return new Promise((resolve) => {
		execFile("node", [SCRIPT, mode, "production"], options, (error) =>
			resolve({
				code: error ? error.code : 0,
				output: readFileSync(files.GITHUB_OUTPUT, "utf8").trim(),
				summary: readFileSync(files.GITHUB_STEP_SUMMARY, "utf8"),
				pnpm: readFileSync(files.FAKE_LOG, "utf8"),
			}),
		);
	});
}

const gateHotfix = (sha, env) =>
	run("gate", { HOTFIX_REF: RELEASE, HOTFIX_SHA: sha, ...env });

beforeEach(async () => {
	dir = mkdtempSync(join(tmpdir(), "ci-publish-update-"));
	repo = join(dir, "repo");
	mkdirSync(join(dir, "bin"));
	writeFileSync(join(dir, "bin/pnpm"), FAKE_PNPM);
	chmodSync(join(dir, "bin/pnpm"), 0o755);
	execFileSync("git", ["init", "-q", "--bare", join(dir, "origin.git")]);
	execFileSync("git", ["init", "-q", "-b", "main", repo]);
	git("config", "user.name", "Test");
	git("config", "user.email", "test@example.com");
	git("config", "commit.gpgsign", "false");
	git("config", "tag.gpgsign", "false");
	git("remote", "add", "origin", join(dir, "origin.git"));

	for (const file of [
		"scripts/ci-publish-update.mjs",
		"scripts/fingerprint.mjs",
		"scripts/ota-message.mjs",
		"scripts/publish-update.mjs",
		"src/updates/ota-label.mjs",
	]) {
		cpSync(join(mobileRoot, file), join(repo, "apps/mobile", file));
	}
	const sentry = { organization: "o", project: "p" };
	write(
		"apps/mobile/app.json",
		JSON.stringify({
			expo: {
				version: "1.0.0",
				plugins: [["@sentry/react-native/expo", sentry]],
			},
		}),
	);

	eas = { updates: [], runtimes: ["r1"] };
	commit("store build", "r1");
	git("tag", "v1.0.0");
	running = () => git("rev-parse", "main");
	server = createServer((_, response) =>
		response.end(JSON.stringify({ commit: running() })),
	);
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
});

afterEach(async () => {
	await new Promise((resolve) => server.close(resolve));
	rmSync(dir, { recursive: true, force: true });
});

const refused = { code: 1, output: "publish=false" };

describe("hotfix ref", () => {
	it.each([
		"main",
		"release/foo",
		"feature/x",
		"release/1.0",
		"release/1.0.1 --upload-pack=x",
		"release/1.0.1\nmain",
	])("refuses %j before any EAS call", async (ref) => {
		const result = await run("gate", { HOTFIX_REF: ref });
		expect(result).toMatchObject({ ...refused, pnpm: "" });
		expect(result.summary).toContain("must be `release/<version>`");
	});

	it("refuses a branch that origin does not have", async () => {
		const result = await gateHotfix("");
		expect(result).toMatchObject({ ...refused, pnpm: "" });
		expect(result.summary).toContain(`cannot fetch \`${RELEASE}\``);
	});

	it("refuses a head the owner did not approve", async () => {
		const head = pushHotfix("v1.0.0");
		for (const sha of ["", head.slice(0, 7), git("rev-parse", "main")]) {
			const result = await gateHotfix(sha);
			expect(result).toMatchObject({ ...refused, pnpm: "" });
			expect(result.summary).toContain(head);
		}
	});

	it("refuses a sha without a ref instead of running the daily update", async () => {
		const result = await run("gate", { HOTFIX_SHA: "a".repeat(40) });
		expect(result).toMatchObject({ ...refused, pnpm: "" });
	});
});

describe("hotfix gate", () => {
	it("publishes the approved head while main has another runtime", async () => {
		commit("native change", "r2");
		const sha = pushHotfix("v1.0.0");

		const gate = await gateHotfix(sha);
		expect(gate).toMatchObject({ code: 0, output: "publish=true" });
		expect(gate.summary).toContain(`hotfix of \`${RELEASE}\` at \`${sha}\``);
		expect(gate.pnpm).not.toContain("--branch preview");
		expect(
			readFileSync(join(dir, "ota-production/apps/mobile/js"), "utf8"),
		).toBe("hotfix");

		const publish = await run("publish");
		expect(publish.code).toBe(0);
		expect(publish.pnpm).toMatch(
			/\/ota-production\/apps\/mobile exec eas update --channel production/,
		);
		expect(publish.summary).toContain(
			`published the hotfix of \`${RELEASE}\` at \`${sha.slice(0, 7)}\` for ios`,
		);
		expect(git("ls-remote", "origin", "refs/tags/ota-production")).toContain(
			sha,
		);
	});

	it("stays behind the OTA_PRODUCTION_HOLD stop switch", async () => {
		const result = await gateHotfix(pushHotfix("v1.0.0"), {
			OTA_PRODUCTION_HOLD: "incident",
		});
		expect(result).toMatchObject({ ...refused, pnpm: "" });
		expect(result.summary).toContain("incident");
	});

	it("fails when the branch changes nothing the app bundles", async () => {
		git("tag", "ota-production", pushHotfix("v1.0.0"));
		git("switch", "-q", "--detach", "ota-production");
		write("README.md", "docs only");
		const head = pushHotfix("HEAD");
		const result = await gateHotfix(head);
		expect(result).toMatchObject(refused);
		expect(result.summary).toContain("nothing the app bundles changed");
	});

	it("fails when the branch changes the backend", async () => {
		git("switch", "-q", "--detach", "v1.0.0");
		write("convex/new.ts", "export {}");
		const sha = pushHotfix("HEAD");
		const result = await gateHotfix(sha);
		expect(result).toMatchObject(refused);
		expect(result.summary).toContain("changes `convex/`");
	});

	it("moves the tag when a rerun finds the hotfix already live", async () => {
		const sha = pushHotfix("v1.0.0");
		shipped("production", sha, "r1");
		const result = await gateHotfix(sha);
		expect(result).toMatchObject({ code: 0, output: "publish=false" });
		expect(git("ls-remote", "origin", "refs/tags/ota-production")).toContain(
			sha,
		);
	});

	it("takes a hotfix of the newest store build only", async () => {
		shipped("production", pushHotfix("v1.0.0"), "r1");
		const store = commit("native change", "r2");
		git("tag", "v1.1.0", store);
		eas.runtimes.push("r2");

		const older = await gateHotfix(pushHotfix("v1.0.0", { js: "second" }));
		expect(older).toMatchObject(refused);

		const newest = await gateHotfix(pushHotfix(store));
		expect(newest).toMatchObject({ code: 0, output: "publish=true" });
	});

	it("fails when no production build has the branch's runtime", async () => {
		const result = await gateHotfix(pushHotfix("v1.0.0", { native: "r3" }));
		expect(result).toMatchObject(refused);
		expect(result.summary).toContain("store build due");
	});

	it("never downgrades an update the store build already got", async () => {
		const update = commit("daily update");
		shipped("production", update, "r1");

		const without = await gateHotfix(pushHotfix("v1.0.0"));
		expect(without).toMatchObject(refused);
		expect(without.summary).toContain("the latest ios production update");

		const including = await gateHotfix(pushHotfix(update));
		expect(including).toMatchObject({ code: 0, output: "publish=true" });
	});

	it("fails when the backend is older than the branch's base on main", async () => {
		const sha = pushHotfix(commit("needs a new backend"));
		running = () => git("rev-parse", "v1.0.0");
		const result = await gateHotfix(sha);
		expect(result).toMatchObject(refused);
		expect(result.summary).toContain("the production backend runs");
	});
});

describe("daily gate", () => {
	it("publishes the soaked commit, not a newer one", async () => {
		const soaked = commit("soaked");
		shipped("preview", soaked, "p1");
		shipped("preview", commit("fresh"), "p1", 1);
		const result = await run("gate");
		expect(result).toMatchObject({ code: 0, output: "publish=true" });
		expect(result.summary).toContain(`candidate \`${soaked.slice(0, 7)}\``);
	});

	it("skips when nothing soaked", async () => {
		const result = await run("gate");
		expect(result).toMatchObject({ code: 0, output: "publish=false" });
	});

	it("waits for the next store build after a hotfix, then resumes", async () => {
		shipped("production", pushHotfix("v1.0.0"), "r1");
		const native = commit("native change", "r2");
		shipped("preview", native, "p2");
		eas.runtimes.push("r2");
		const blocked = await run("gate");
		expect(blocked).toMatchObject({ code: 0, output: "publish=false" });
		expect(blocked.summary).toContain("is not older than");

		git("tag", "v1.1.0", native);
		shipped("preview", commit("after the store build"), "p2");
		const resumed = await run("gate");
		expect(resumed).toMatchObject({ code: 0, output: "publish=true" });
	});
});
