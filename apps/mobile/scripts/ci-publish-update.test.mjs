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
// `$FAKE_FAILS` makes `eas update` fail (`publish`), or the first N maps
// uploads (`maps:N`).
const FAKE_PNPM = `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const args = process.argv.slice(2);
const value = (flag) => args[args.indexOf(flag) + 1];
const { updates, runtimes } = JSON.parse(readFileSync(process.env.FAKE_EAS, "utf8"));
appendFileSync(process.env.FAKE_LOG, process.cwd() + " " + args.join(" ") + "\\n");
const secrets = ["EXPO_TOKEN", "SENTRY_AUTH_TOKEN"].filter((name) => process.env[name]);
appendFileSync(process.env.FAKE_LOG + ".env", args[0] + " " + secrets.join(",") + "\\n");
const print = (data) => console.log(JSON.stringify(data));
const fails = process.env.FAKE_FAILS ?? "";
if (args.includes("update") && fails === "publish") process.exit(1);
if (args.includes("sentry-expo-upload-sourcemaps") && fails.startsWith("maps:")) {
	const uploads = readFileSync(process.env.FAKE_LOG, "utf8").split("sentry-expo-upload-sourcemaps").length - 1;
	if (uploads <= Number(fails.slice(5))) process.exit(1);
}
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

/** Runs one step; resolves with the exit code and what it wrote. */
function run(mode, env = {}, channel = "production") {
	const files = {
		FAKE_EAS: join(dir, "eas.json"),
		FAKE_LOG: join(dir, "pnpm.log"),
		GITHUB_OUTPUT: join(dir, "output"),
		GITHUB_STEP_SUMMARY: join(dir, "summary"),
	};
	for (const file of Object.values(files)) writeFileSync(file, "");
	writeFileSync(`${files.FAKE_LOG}.env`, "");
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
			MAPS_RETRY_DELAY_MS: "0",
			...files,
			...env,
		},
	};
	return new Promise((resolve) => {
		execFile("node", [SCRIPT, mode, channel], options, (error) =>
			resolve({
				code: error ? error.code : 0,
				output: readFileSync(files.GITHUB_OUTPUT, "utf8").trim(),
				summary: readFileSync(files.GITHUB_STEP_SUMMARY, "utf8"),
				pnpm: readFileSync(files.FAKE_LOG, "utf8"),
			}),
		);
	});
}

/** The workflow's gate, install and check steps, each until one stops. */
async function gateSteps(env = {}) {
	const results = [await run("gate", env)];
	if (results[0].output.includes("install=true")) {
		results.push(await run("install", env));
		if (results[1].code === 0) results.push(await run("check", env));
	}
	const last = results.at(-1);
	return {
		code: results.find((result) => result.code !== 0)?.code ?? 0,
		output: last.output.replace(/^(?:tag|commit)=\w+\n/gm, ""),
		tag: results[0].output.match(/^tag=(\w+)$/m)?.[1],
		commit: results[0].output.match(/^commit=(\w+)$/m)?.[1],
		summary: results.map((result) => result.summary).join(""),
		pnpm: results.map((result) => result.pnpm).join(""),
	};
}

/** The publish step; `tag` is the commit it asks the tag job for. */
async function publishSteps(env = {}) {
	const result = await run("publish", env);
	return { ...result, tag: result.output.match(/^tag=(\w+)$/m)?.[1] };
}

const gateHotfix = (sha, env) =>
	gateSteps({ HOTFIX_REF: RELEASE, HOTFIX_SHA: sha, ...env });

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
		"scripts/install-env.mjs",
		"scripts/ota-message.mjs",
		"scripts/publish-update.mjs",
		"scripts/release-tag.mjs",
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

/** A hotfix run the gate refused, before any install. */
const refused = { code: 1, output: "install=false" };

describe("hotfix ref", () => {
	it.each([
		"main",
		"release/foo",
		"feature/x",
		"release/1.0",
		"release/1.0.1 --upload-pack=x",
		"release/1.0.1\nmain",
	])("refuses %j before any EAS call", async (ref) => {
		const result = await gateSteps({ HOTFIX_REF: ref });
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
		const result = await gateSteps({ HOTFIX_SHA: "a".repeat(40) });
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

		const publish = await publishSteps();
		expect(publish.code).toBe(0);
		expect(publish.pnpm).toMatch(
			/\/ota-production\/apps\/mobile exec eas update --channel production/,
		);
		expect(publish.summary).toContain(
			`published the hotfix of \`${RELEASE}\` at \`${sha.slice(0, 7)}\` for ios`,
		);
		expect(publish.tag).toBe(sha);
	});

	it("fetches with the hotfix token through git's environment only", async () => {
		const sha = pushHotfix("v1.0.0");
		const token = "ghs_hotfix-fetch-token";
		// A `git` first on PATH logs the config it gets from its environment,
		// then runs the real one. The header goes to github.com only, so the
		// local origin still answers.
		const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
		writeFileSync(
			join(dir, "bin/git"),
			`#!/bin/sh\n[ -n "$GIT_CONFIG_KEY_0" ] && echo "$1|$GIT_CONFIG_COUNT|$GIT_CONFIG_KEY_0|$GIT_CONFIG_VALUE_0|$HOTFIX_FETCH_TOKEN" >> "${join(dir, "git.log")}"\nexec "${realGit}" "$@"\n`,
		);
		chmodSync(join(dir, "bin/git"), 0o755);
		const gate = await gateHotfix(sha, { HOTFIX_FETCH_TOKEN: token });
		expect(gate).toMatchObject({
			code: 0,
			output: "publish=true",
			commit: sha,
		});
		const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
		expect(readFileSync(join(dir, "git.log"), "utf8")).toBe(
			`fetch|1|http.https://github.com/.extraheader|AUTHORIZATION: basic ${basic}|\n`,
		);
		expect(gate.summary + gate.pnpm).not.toContain(token);
		expect(readFileSync(join(repo, ".git/config"), "utf8")).not.toContain(
			"extraheader",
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
		expect(result).toMatchObject({ code: 0, output: "install=false" });
		expect(result.tag).toBe(sha);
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
		expect(result).toMatchObject({ code: 1, output: "publish=false" });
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
		const result = await gateSteps();
		expect(result).toMatchObject({
			code: 0,
			output: "publish=true",
			commit: soaked,
		});
		expect(result.summary).toContain(`candidate \`${soaked.slice(0, 7)}\``);
	});

	it("installs the worktree in its own step, after the gate exited", async () => {
		shipped("preview", commit("soaked"), "p1");
		const gate = await run("gate", { EXPO_TOKEN: "fake" });
		expect(gate.code).toBe(0);
		expect(gate.output).toMatch(/^commit=\w{40}\ninstall=true$/);
		expect(gate.pnpm).not.toContain(" install");

		// A secret that reaches the step anyway is dropped too.
		const install = await run("install", { EXPO_TOKEN: "fake" });
		expect(install.code).toBe(0);
		expect(install.pnpm).toMatch(/\/ota-production install --frozen-lockfile/);
		expect(readFileSync(join(dir, "pnpm.log.env"), "utf8")).toBe("install \n");

		const check = await run("check", { EXPO_TOKEN: "fake" });
		expect(check).toMatchObject({ code: 0, output: "publish=true" });
		expect(check.pnpm).not.toContain(" install");
	});

	it("asks the tag job to push, and pushes nothing itself", async () => {
		const soaked = commit("soaked");
		shipped("preview", soaked, "r1");
		await gateSteps();
		const result = await run("publish");
		expect(result).toMatchObject({ code: 0, output: `tag=${soaked}` });
		expect(git("ls-remote", "origin", "refs/tags/ota-production")).toBe("");
	});

	it("skips when no production build has the commit's runtime", async () => {
		shipped("preview", commit("native change", "r3"), "p3");
		const result = await gateSteps();
		expect(result).toMatchObject({ code: 0, output: "publish=false" });
		expect(result.summary).toContain("store build due");
		expect(result.pnpm).toContain(" install --frozen-lockfile");
	});

	it("skips when nothing soaked", async () => {
		const result = await gateSteps();
		expect(result).toMatchObject({ code: 0, output: "install=false" });
	});

	it("waits for the next store build after a hotfix, then resumes", async () => {
		shipped("production", pushHotfix("v1.0.0"), "r1");
		const native = commit("native change", "r2");
		shipped("preview", native, "p2");
		eas.runtimes.push("r2");
		const blocked = await gateSteps();
		expect(blocked).toMatchObject({ code: 0, output: "install=false" });
		expect(blocked.summary).toContain("is not older than");

		git("tag", "v1.1.0", native);
		shipped("preview", commit("after the store build"), "p2");
		const resumed = await gateSteps();
		expect(resumed).toMatchObject({ code: 0, output: "publish=true" });
	});
});

describe("store-release tag", () => {
	const RUNTIME = "7e2107530f6b318755a3b31be904964f68580dce";

	/** A clean local production build of a native change, as `pnpm builds` records it. */
	function localStoreBuild() {
		write(
			"apps/mobile/app.json",
			readFileSync(join(repo, "apps/mobile/app.json"), "utf8").replace(
				'"1.0.0"',
				'"1.1.0"',
			),
		);
		const gitCommit = commit("native change", RUNTIME);
		git("push", "-q", "origin", "main");
		const record = join(dir, "1.1.0(12).json");
		writeFileSync(
			record,
			JSON.stringify({
				profile: "production",
				channel: "production",
				platform: "ios",
				version: "1.1.0",
				buildNumber: "12",
				fingerprint: RUNTIME,
				gitCommit,
				gitDirty: false,
			}),
		);
		return { gitCommit, record };
	}

	const releaseTag = (record) =>
		execFileSync("node", ["apps/mobile/scripts/release-tag.mjs", record], {
			cwd: repo,
			encoding: "utf8",
		});

	it("publishes for the runtime the release tag records", async () => {
		const { gitCommit, record } = localStoreBuild();
		shipped("preview", commit("after the release"), "p2");
		const before = await gateSteps();
		expect(before.summary).toContain("store build due");

		expect(releaseTag(record)).toContain("git push origin v1.1.0");
		expect(git("rev-parse", "v1.1.0^{commit}")).toBe(gitCommit);
		const after = await gateSteps();
		expect(after).toMatchObject({ code: 0, output: "publish=true" });
		expect(after.summary).toContain("is the store release `v1.1.0`");
	});

	it("refuses to tag a build from a commit origin/main does not have", () => {
		const { record } = localStoreBuild();
		const side = JSON.parse(readFileSync(record, "utf8"));
		side.gitCommit = commit("unpushed");
		writeFileSync(record, JSON.stringify(side));
		expect(() => releaseTag(record)).toThrow(/not on origin\/main/);
		expect(git("tag", "--list", "v1.1.0")).toBe("");
	});

	const line = `runtime ios ${RUNTIME}`;

	it("publishes a hotfix of a tagged release", async () => {
		const { record } = localStoreBuild();
		releaseTag(record);
		const result = await gateHotfix(pushHotfix("v1.1.0"));
		expect(result).toMatchObject({ code: 0, output: "publish=true" });
		expect(result.summary).toContain("is the store release `v1.1.0`");
	});

	it("ignores a tag that is not on main, even on the hotfix's history", async () => {
		const { gitCommit } = localStoreBuild();
		git("switch", "-q", "--detach", gitCommit);
		write(
			"apps/mobile/app.json",
			readFileSync(join(repo, "apps/mobile/app.json"), "utf8").replace(
				'"1.1.0"',
				'"1.1.1"',
			),
		);
		git("tag", "-a", "v1.1.1", "-m", line, commit("off main"));
		git("push", "-q", "--force", "origin", `HEAD:refs/heads/${RELEASE}`);
		const sha = commit("hotfix");
		git("push", "-q", "--force", "origin", `HEAD:refs/heads/${RELEASE}`);
		git("switch", "-q", "main");
		const result = await gateHotfix(sha);
		expect(result).toMatchObject({ code: 1, output: "publish=false" });
		expect(result.summary).toContain("store build due");
	});

	it("ignores a tag on a commit after the candidate", async () => {
		// The newest tag is on the build, so the downgrade gate passes; only the
		// older-versioned tag after the candidate carries the runtime line.
		const { gitCommit } = localStoreBuild();
		git("tag", "-a", "v1.1.0", "-m", "Store release 1.1.0", gitCommit);
		shipped("preview", commit("after the release"), "p2");
		write(
			"apps/mobile/app.json",
			readFileSync(join(repo, "apps/mobile/app.json"), "utf8").replace(
				'"1.1.0"',
				'"1.0.5"',
			),
		);
		git("tag", "-a", "v1.0.5", "-m", line, commit("later"));
		const result = await gateSteps();
		expect(result).toMatchObject({ code: 0, output: "publish=false" });
		expect(result.summary).toContain("store build due");
	});

	it.each([
		[
			"a lightweight tag",
			() => {
				git("commit", "-q", "--allow-empty", "-m", line);
				git("tag", "v1.1.0");
			},
		],
		[
			"a name that is not a version",
			() => git("tag", "-a", "v1-test", "-m", line),
		],
		[
			"a version app.json does not have",
			() => git("tag", "-a", "v1.2.0", "-m", line),
		],
	])("ignores %s", async (_, tag) => {
		localStoreBuild();
		tag();
		shipped("preview", commit("after the release"), "p2");
		const result = await gateSteps();
		expect(result).toMatchObject({ code: 0, output: "publish=false" });
		expect(result.summary).toContain("store build due");
	});
});

describe("preview", () => {
	it("asks the tag job to push, and pushes nothing itself", async () => {
		const head = commit("merged");
		const env = { EXPO_TOKEN: "fake" };
		const gate = await run("gate", env, "preview");
		expect(gate).toMatchObject({ code: 0, output: "publish=true" });
		const result = await run("publish", env, "preview");
		expect(result).toMatchObject({ code: 0, output: `tag=${head}` });
		expect(git("tag", "--list", "ota-preview")).toBe("");
		expect(git("ls-remote", "origin", "refs/tags/ota-preview")).toBe("");
	});

	it("leaves the tag when EAS did not publish", async () => {
		commit("merged");
		const env = { EXPO_TOKEN: "fake" };
		await run("gate", env, "preview");
		const result = await run(
			"publish",
			{ ...env, FAKE_FAILS: "publish" },
			"preview",
		);
		expect(result.code).not.toBe(0);
		expect(result.output).toBe("");
	});
});

describe("publish failure", () => {
	/** Gates a soaked commit; returns it. */
	async function gated() {
		const soaked = commit("soaked");
		shipped("preview", soaked, "r1");
		expect(await gateSteps()).toMatchObject({ output: "publish=true" });
		return soaked;
	}
	const uploads = (pnpm) =>
		pnpm.split("\n").filter((line) => line.includes("sourcemaps"));

	it("retries the maps from the same dist/ after EAS published", async () => {
		const soaked = await gated();
		shipped("production", soaked, "r1", 0);
		const result = await publishSteps({ FAKE_FAILS: "maps:2" });
		expect(result.code).toBe(0);
		expect(result.pnpm.match(/exec eas update --channel/g)).toHaveLength(1);
		const tries = uploads(result.pnpm);
		expect(tries).toHaveLength(3);
		for (const line of tries) {
			expect(line).toMatch(/\/ota-production\/apps\/mobile exec .* dist$/);
		}
		expect(result.summary).toContain(
			`published \`${soaked.slice(0, 7)}\` for ios`,
		);
		expect(result.summary).not.toContain("Don't republish");
		expect(result.tag).toBe(soaked);
	});

	it("says not to republish when the maps never upload", async () => {
		const soaked = await gated();
		shipped("production", soaked, "r1", 0);
		const result = await publishSteps({ FAKE_FAILS: "maps:99" });
		expect(result.code).toBe(1);
		expect(result.pnpm.match(/exec eas update --channel/g)).toHaveLength(1);
		expect(uploads(result.pnpm)).toHaveLength(3);
		expect(result.summary).toContain("**Don't republish:**");
		expect(result.summary).toContain("cannot recover them");
		expect(result.tag).toBe(soaked);
	});

	it("leaves the tag and retries nothing when EAS did not publish", async () => {
		await gated();
		const result = await publishSteps({ FAKE_FAILS: "publish" });
		expect(result.code).toBe(1);
		expect(uploads(result.pnpm)).toHaveLength(0);
		expect(result.summary).toBe("");
		expect(result.tag).toBeUndefined();
	});
});
