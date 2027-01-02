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

// Guards the preview OTA jobs in .github/workflows/deploy.yml (APP-2375): the
// job that installs dependencies and publishes can only read the repository
// and keeps no git credential; a separate job that never ran that code moves
// `ota-preview`, only to this run's commit and never back. The repo has no
// YAML parser, so this reads the block-style keys the file uses. "$" + "{{"
// spells a GitHub expression without looking like a template placeholder.
const workflow = readFileSync(
	new URL("../.github/workflows/deploy.yml", import.meta.url),
	"utf8",
);

// Each job's text, keyed by name.
const jobs = Object.fromEntries(
	workflow
		.split("\njobs:\n")[1]
		.split(/(?<!^ {2}#.*)\n(?=(?: {2}#.*\n)* {2}[\w-]+:\n)/m)
		.map((block) => [block.match(/^ {2}([\w-]+):$/m)?.[1], block]),
);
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

describe("preview publish job", () => {
	it("can only read the repository and keeps no git credential", () => {
		const job = jobs["mobile-update"];
		expect(job).toMatch(/\n {4}permissions: \{ contents: read \}\n/);
		const checkout = step("mobile-update", "actions/checkout");
		expect(checkout).toMatch(/persist-credentials: false/);
		// The gate diffs against ota-preview and checks ancestry locally.
		expect(checkout).toMatch(/fetch-depth: 0/);
		expect(job).not.toMatch(/: write\b|github\.token/);
		expect(job).toContain("tag: $" + "{{ steps.publish.outputs.tag }}");
		expect(step("mobile-update", "Publish preview update")).toMatch(
			/\n {8}id: publish\n/,
		);
	});
});

describe("preview tag job", () => {
	it("runs after publish, on its own runner, without the dependencies", () => {
		const job = jobs["mobile-update-tag"];
		expect(job).toMatch(/\n {4}needs: mobile-update\n/);
		expect(job).toContain(
			"if: $" + "{{ needs.mobile-update.outputs.tag != '' }}",
		);
		expect(job).toMatch(/\n {4}permissions: \{ contents: write \}\n/);
		expect(job).not.toMatch(/uses:|actions\/checkout|pnpm|node |secrets\./);
		expect(steps("mobile-update-tag").map((s) => s.name)).toEqual([
			"Move ota-preview tag",
		]);
		expect(job).toContain(
			"TAG_COMMIT: $" + "{{ needs.mobile-update.outputs.tag }}",
		);
	});

	it("is the only job that can write", () => {
		for (const [name, block] of Object.entries(jobs)) {
			expect(block, name).toMatch(/\n {4}permissions: \{ contents: /);
		}
		expect(workflow).not.toMatch(/write-all/);
		const writers = Object.entries(jobs)
			.filter(([, block]) => /: write\b/.test(block))
			.map(([name]) => name);
		expect(writers).toEqual(["mobile-update-tag"]);
	});
});

// The tag job's script, run with bash against a fake `gh`.
const script = step("mobile-update-tag", "Move ota-preview tag")
	.split("        run: |\n")[1]
	.split("\n")
	.map((line) => line.replace(/^ {10}/, ""))
	.join("\n");

const HEAD = "a".repeat(40);
const OLD = "c".repeat(40);
let dir;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ota-preview-tag-job-"));
	// Answers the calls the script makes, as FAKE_* says; logs each call.
	writeFileSync(
		join(dir, "gh"),
		`#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$*" in
  "api --include --silent repos/o/r/git/ref/tags/ota-preview")
    case "$FAKE_LOOKUP" in
      found) echo "HTTP/2.0 200 OK" ;;
      404) echo "HTTP/2.0 404 Not Found"; echo "gh: Not Found (HTTP 404)" >&2; exit 1 ;;
      *) echo "HTTP/2.0 502 Bad Gateway"; echo "upstream said (HTTP 404)"; echo "gh: Server Error (HTTP 502)" >&2; exit 1 ;;
    esac ;;
  "api repos/o/r/git/ref/tags/ota-preview --jq .object.sha") echo "${OLD}" ;;
  "api repos/o/r/compare/${OLD}...$TAG_COMMIT?per_page=1 --jq .status") echo "$FAKE_COMPARE" ;;
  *compare/*) echo "unexpected compare: $*" >&2; exit 1 ;;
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
			GITHUB_REF: "refs/heads/main",
			GITHUB_SHA: HEAD,
			TAG_COMMIT: HEAD,
			FAKE_COMPARE: "ahead",
			FAKE_LOOKUP: "found",
			...files,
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
		calls,
		writes: calls.filter((call) => /-X (PATCH|POST)/.test(call)),
		summary: readFileSync(files.GITHUB_STEP_SUMMARY, "utf8"),
	};
}

describe("preview tag job script", () => {
	it("moves the tag forward to this run's commit", () => {
		const result = tagJob({});
		expect(result.code).toBe(0);
		expect(result.writes).toEqual([
			`api -X PATCH repos/o/r/git/refs/tags/ota-preview -f sha=${HEAD} -F force=true`,
		]);
		expect(result.summary).toContain("moved `ota-preview` to `aaaaaaa`");
	});

	it("creates the tag only when it is missing", () => {
		const result = tagJob({ FAKE_LOOKUP: "404" });
		expect(result.code).toBe(0);
		expect(result.writes).toEqual([
			`api -X POST repos/o/r/git/refs -f ref=refs/tags/ota-preview -f sha=${HEAD}`,
		]);
	});

	it("stops on any other lookup failure", () => {
		const result = tagJob({ FAKE_LOOKUP: "502" });
		expect(result.code).not.toBe(0);
		expect(result.writes).toEqual([]);
		expect(result.out).toContain("Cannot look up the ota-preview tag");
	});

	it.each(["behind", "identical"])(
		"never moves the tag back (compare: %s)",
		(status) => {
			const result = tagJob({ FAKE_COMPARE: status });
			expect(result.code).toBe(0);
			expect(result.writes).toEqual([]);
			expect(result.summary).toContain("already at `ccccccc`");
		},
	);

	it.each(["diverged", ""])(
		"refuses a history it does not descend from (compare: %j)",
		(status) => {
			const result = tagJob({ FAKE_COMPARE: status });
			expect(result.code).not.toBe(0);
			expect(result.writes).toEqual([]);
			expect(result.out).toContain("does not descend from");
		},
	);

	it("refuses a tag other than this run's commit", () => {
		const result = tagJob({ TAG_COMMIT: OLD });
		expect(result.code).not.toBe(0);
		expect(result.out).toContain("not this run's commit");
		expect(result.calls).toEqual([]);
	});

	it("refuses to move the tag from a branch other than main", () => {
		const result = tagJob({ GITHUB_REF: "refs/heads/Main" });
		expect(result.code).not.toBe(0);
		expect(result.calls).toEqual([]);
	});
});
