// @vitest-environment node
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Guards .github/workflows/mobile-update-production.yml (APP-1936, APP-1937):
// the commit's code runs only in a read-only job whose install step gets no
// secrets, and the write token sits in a job that never ran that code and
// checks where it moves the tag. The repo has no YAML parser, so this reads the
// block-style keys the file uses. "$" + "{{" spells a GitHub expression
// without looking like a template placeholder.
const workflow = readFileSync(
	new URL("../.github/workflows/mobile-update-production.yml", import.meta.url),
	"utf8",
);

// Each job's text, keyed by name.
const jobs = Object.fromEntries(
	workflow
		.split("\njobs:\n")[1]
		.split(/(?<!^ {2}#.*)\n(?=(?: {2}#.*\n)* {2}[\w-]+:\n)/m)
		.map((block) => [block.match(/^ {2}([\w-]+):$/m)?.[1], block]),
);
// A job's steps, each as its own block, keyed by name (or `uses` without its
// pinned ref).
const steps = (job) =>
	jobs[job]
		.split("\n    steps:\n")[1]
		.split(/(?<!^ {6}#.*)\n(?=(?: {6}#.*\n)* {6}- )/m)
		.map((block) => ({
			name: block
				.match(/^ {6}- (?:name: (.+)|uses: ([^@\s]+))/m)
				?.slice(1)
				.find(Boolean),
			block,
		}));
const step = (job, name) =>
	steps(job).find((s) => s.name === name)?.block ?? "";
const secretsOf = (block) =>
	[...block.matchAll(/secrets\.(\w+)/g)].map((m) => m[1]);

describe("publish job", () => {
	it("can only read the repository and keeps no git credential", () => {
		expect(jobs.publish).toMatch(/\n {4}permissions: \{ contents: read \}\n/);
		expect(jobs.publish).toMatch(/persist-credentials: false/);
		// Secrets only on steps, never on the job.
		const header = jobs.publish.split("\n    steps:\n")[0];
		expect(secretsOf(header)).toEqual([]);
		expect(header).not.toContain("github.token");
		expect(workflow.split("\njobs:\n")[0]).not.toMatch(
			/secrets\.|github\.token/,
		);
	});

	it("installs the commit in a step with no secrets and no token", () => {
		const install = step("publish", "Install production candidate");
		expect(install).toContain("ci-publish-update.mjs install production");
		expect(install).not.toMatch(/\n {8}env:/);
		expect(install).not.toMatch(/secrets\.|github\.token/);
	});

	it("gives each other step only the secrets it needs", () => {
		const names = steps("publish").map((s) => s.name);
		expect(names).toEqual([
			"Guard ref",
			"actions/checkout",
			"./.github/actions/setup",
			"./.github/actions/require-expo-token",
			"Gate production update",
			"Install production candidate",
			"Check production runtimes",
			"Publish production update",
		]);
		const secrets = Object.fromEntries(
			steps("publish").map((s) => [s.name, secretsOf(s.block)]),
		);
		expect(secrets).toEqual({
			"Guard ref": [],
			"actions/checkout": [],
			"./.github/actions/setup": [],
			"./.github/actions/require-expo-token": ["PREVIEW_EXPO_TOKEN"],
			"Gate production update": ["PREVIEW_EXPO_TOKEN"],
			"Install production candidate": [],
			"Check production runtimes": ["PREVIEW_EXPO_TOKEN"],
			"Publish production update": ["PREVIEW_EXPO_TOKEN", "SENTRY_AUTH_TOKEN"],
		});
	});

	it("hands the read token to the gate for a hotfix fetch only", () => {
		const tokens = steps("publish").filter((s) =>
			s.block.includes("github.token"),
		);
		expect(tokens.map((s) => s.name)).toEqual(["Gate production update"]);
		expect(tokens[0].block).toContain(
			"HOTFIX_FETCH_TOKEN: $" + "{{ inputs.ref != '' && github.token || '' }}",
		);
	});
});

describe("tag job", () => {
	it("runs after publish, on its own runner, without the commit's code", () => {
		expect(jobs.tag).toMatch(/\n {4}needs: publish\n/);
		expect(jobs.tag).toContain(
			"if: $" + "{{ !cancelled() && needs.publish.outputs.tag != '' }}",
		);
		expect(jobs.tag).toMatch(/\n {4}permissions: \{ contents: write \}\n/);
		expect(jobs.tag).not.toMatch(/uses:|actions\/checkout|pnpm|node /);
		expect(secretsOf(jobs.tag)).toEqual([]);
		expect(steps("tag").map((s) => s.name)).toEqual([
			"Move ota-production tag",
		]);
	});

	it("is the only job that can write", () => {
		// Every job names its permissions: a job without them gets the
		// repository's default token.
		for (const [name, block] of Object.entries(jobs)) {
			expect(block, name).toMatch(
				/\n {4}permissions: \{ contents: (?:read|write) \}\n/,
			);
		}
		expect(workflow).not.toMatch(/write-all/);
		const writers = Object.entries(jobs)
			.filter(([, block]) => /: write\b/.test(block))
			.map(([name]) => name);
		expect(writers).toEqual(["tag"]);
		expect(workflow.split("\njobs:\n")[0]).not.toMatch(/permissions:/);
	});

	it("gets the gated commit from the gate, which runs before the commit's code", () => {
		expect(jobs.publish).toContain(
			"commit: $" + "{{ steps.gate.outputs.commit }}",
		);
		expect(jobs.tag).toContain(
			"GATED_COMMIT: $" + "{{ needs.publish.outputs.commit }}",
		);
	});
});

// The tag job's script, run with bash against a fake `gh`.
const script = step("tag", "Move ota-production tag")
	.split("        run: |\n")[1]
	.split("\n")
	.map((line) => line.replace(/^ {10}/, ""))
	.join("\n");

const MAIN = "a".repeat(40);
const HOTFIX = "b".repeat(40);
let dir;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ota-tag-job-"));
	// Answers the three calls the script makes, as FAKE_* says; logs each call.
	writeFileSync(
		join(dir, "gh"),
		`#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$*" in
  "api repos/o/r/compare/main...$TAG_COMMIT?per_page=1 --jq .status")
    [[ "$FAKE_COMPARE" == 404 ]] && { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
    echo "$FAKE_COMPARE" ;;
  *compare/*) echo "unexpected compare: $*" >&2; exit 1 ;;
  "api --include --silent repos/o/r/git/ref/tags/ota-production")
    case "$FAKE_LOOKUP" in
      found) echo "HTTP/2.0 200 OK" ;;
      404) echo "HTTP/2.0 404 Not Found"; echo "gh: Not Found (HTTP 404)" >&2; exit 1 ;;
      # A gateway error whose text mentions a 404 is still not a 404.
      *) echo "HTTP/2.0 502 Bad Gateway"; echo "upstream said (HTTP 404)"; echo "gh: Server Error (HTTP 502)" >&2; exit 1 ;;
    esac ;;
esac`,
	);
	chmodSync(join(dir, "gh"), 0o755);
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

function tagJob(env) {
	const files = {
		FAKE_LOG: join(dir, "log"),
		GITHUB_STEP_SUMMARY: join(dir, "summary"),
	};
	for (const file of Object.values(files)) writeFileSync(file, "");
	// GitHub runs `run` with `bash -e {0}`.
	const result = spawnSync("bash", ["-e", "-c", script], {
		encoding: "utf8",
		env: {
			PATH: `${dir}:${process.env.PATH}`,
			REPO: "o/r",
			HOTFIX_REF: "",
			HOTFIX_SHA: "",
			FAKE_COMPARE: "behind",
			FAKE_LOOKUP: "found",
			...files,
			GATED_COMMIT: env.TAG_COMMIT,
			...env,
		},
	});
	const calls = readFileSync(files.FAKE_LOG, "utf8")
		.trim()
		.split("\n")
		.filter(Boolean);
	return {
		code: result.status,
		out: result.stdout + result.stderr,
		writes: calls.filter((call) => /-X (PATCH|POST)/.test(call)),
		summary: readFileSync(files.GITHUB_STEP_SUMMARY, "utf8"),
	};
}

describe("tag job script", () => {
	it.each(["behind", "identical"])(
		"moves the tag to a commit on main (compare: %s)",
		(status) => {
			const result = tagJob({ TAG_COMMIT: MAIN, FAKE_COMPARE: status });
			expect(result.code).toBe(0);
			expect(result.writes).toEqual([
				`api -X PATCH repos/o/r/git/refs/tags/ota-production -f sha=${MAIN} -F force=true`,
			]);
			expect(result.summary).toContain("moved `ota-production` to `aaaaaaa`");
		},
	);

	it.each(["ahead", "diverged", "404"])(
		"refuses a commit that is not on main (compare: %s)",
		(status) => {
			const result = tagJob({ TAG_COMMIT: MAIN, FAKE_COMPARE: status });
			expect(result.code).not.toBe(0);
			expect(result.writes).toEqual([]);
		},
	);

	it("moves the tag to the approved hotfix commit, off main", () => {
		const result = tagJob({
			TAG_COMMIT: HOTFIX,
			HOTFIX_REF: "release/1.0.1",
			HOTFIX_SHA: HOTFIX,
			FAKE_COMPARE: "diverged",
		});
		expect(result.code).toBe(0);
		expect(result.writes).toHaveLength(1);
	});

	it("refuses a tag other than the commit the gate picked", () => {
		const result = tagJob({ TAG_COMMIT: MAIN, GATED_COMMIT: HOTFIX });
		expect(result.code).not.toBe(0);
		expect(result.out).toContain("not the commit the gate picked");
		expect(readFileSync(join(dir, "log"), "utf8")).toBe("");
	});

	it("refuses a hotfix tag other than the approved commit", () => {
		const result = tagJob({
			TAG_COMMIT: MAIN,
			HOTFIX_REF: "release/1.0.1",
			HOTFIX_SHA: HOTFIX,
		});
		expect(result.code).not.toBe(0);
		expect(result.out).toContain("not the approved hotfix commit");
		expect(result.writes).toEqual([]);
	});

	it.each(["", "abc1234", `${MAIN}\nmain`, MAIN.toUpperCase()])(
		"refuses %j before any call",
		(commit) => {
			const result = tagJob({ TAG_COMMIT: commit });
			expect(result.code).not.toBe(0);
			expect(readFileSync(join(dir, "log"), "utf8")).toBe("");
		},
	);

	it("creates the tag only when the lookup says it is missing", () => {
		const result = tagJob({ TAG_COMMIT: MAIN, FAKE_LOOKUP: "404" });
		expect(result.code).toBe(0);
		expect(result.writes).toEqual([
			`api -X POST repos/o/r/git/refs -f ref=refs/tags/ota-production -f sha=${MAIN}`,
		]);
	});

	it("stops on any other lookup failure instead of creating the tag", () => {
		const result = tagJob({ TAG_COMMIT: MAIN, FAKE_LOOKUP: "502" });
		expect(result.code).toBe(1);
		expect(result.out).toContain(
			"Cannot look up the ota-production tag: HTTP/2.0 502 Bad Gateway",
		);
		expect(result.writes).toEqual([]);
	});
});
