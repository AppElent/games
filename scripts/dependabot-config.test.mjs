import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Guards the npm entry of .github/dependabot.yml (APP-1075). The repo has no
// YAML parser, so this reads the block-style keys the file uses, with
// `patterns` and `exclude-patterns` as one-line flow lists (`["a", "b"]`).
const config = readFileSync(
	new URL("../.github/dependabot.yml", import.meta.url),
	"utf8",
);

const npmEntry = config
	.split(/\n {2}- package-ecosystem: /)
	.find((entry) => entry.startsWith("npm"));

function groups() {
	const block = npmEntry
		.split("\n    groups:\n")[1]
		.split("\n    ignore:\n")[0];
	const result = [];
	for (const line of block.split("\n")) {
		const name = line.match(/^ {6}([\w-]+):$/);
		if (name) result.push({ name: name[1], patterns: [], exclude: [] });
		const list = line.match(/^ {8}(patterns|exclude-patterns): \[(.*)\]$/);
		if (list) {
			const values = [...list[2].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
			result.at(-1)[list[1] === "patterns" ? "patterns" : "exclude"] = values;
		}
		if (/^ {8}dependency-type: /.test(line)) result.at(-1).byType = true;
	}
	return result;
}

describe("dependabot npm entry", () => {
	it("updates from the workspace root only", () => {
		expect(npmEntry).toMatch(/\n {4}directory: "\/"\n/);
		expect(npmEntry).not.toMatch(/\n {4}directories:/);
	});

	it("lists the peer groups before the dependency-type groups", () => {
		const all = groups();
		const firstByType = all.findIndex((g) => g.byType);
		expect(firstByType).toBeGreaterThan(0);
		expect(all.slice(firstByType).every((g) => g.byType)).toBe(true);
	});

	it("keeps every peer package out of the dependency-type groups", () => {
		const all = groups();
		const peers = all.filter((g) => !g.byType).flatMap((g) => g.patterns);
		expect(peers).toEqual(
			expect.arrayContaining([
				"wrangler",
				"@cloudflare/vite-plugin",
				"@cloudflare/*",
				"convex",
				"convex-test",
				"convex-helpers",
			]),
		);
		for (const group of all.filter((g) => g.byType)) {
			expect(group.exclude, group.name).toEqual(expect.arrayContaining(peers));
		}
	});
});
