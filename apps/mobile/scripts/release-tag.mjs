// Tags a released store build as `v<version>`, with its runtime in the tag
// (APP-2260). EAS never sees a build made on the Mac, so the daily production
// update (ci-publish-update.mjs) would report "store build due" for its
// runtime forever. This annotated tag is the release record it accepts
// instead.
//
//   pnpm mobile:release-tag <build record>   # creates the tag, prints the push
//
// <build record> is the JSON `pnpm builds build` kept next to the build, such
// as ~/Developer/.builds/games/production/ios/1.1.0(12)-7e210753.json. Run it
// only after Eric released that build: once the tag is on origin, production
// updates start for its runtime. It refuses a build that is not a clean
// production build from a commit on origin/main, or whose version is not the
// one that commit's app.json has.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { appRoot } from "./fingerprint.mjs";

const repoRoot = join(appRoot, "../..");

function git(...args) {
	return spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" });
}

function stop(message) {
	console.error(message);
	process.exit(1);
}

/** The tag name and message for a build record; throws when it cannot be tagged. */
export function releaseTag(record) {
	if (record.profile !== "production" || record.channel !== "production") {
		throw new Error(
			`Only a production build is a store release; this one is ${record.profile} on ${record.channel}.`,
		);
	}
	if (record.gitDirty !== false) {
		throw new Error(
			"The build came from a checkout with uncommitted changes, so no commit matches it. Rebuild from a clean checkout.",
		);
	}
	for (const [field, pattern] of [
		["version", /^\d+\.\d+\.\d+$/],
		["buildNumber", /^\d+$/],
		["platform", /^(ios|android)$/],
		["fingerprint", /^[0-9a-f]{40}$/],
		["gitCommit", /^[0-9a-f]{40}$/],
	]) {
		if (!pattern.test(String(record[field] ?? ""))) {
			throw new Error(
				`The build record's ${field} is ${JSON.stringify(record[field])}.`,
			);
		}
	}
	return {
		name: `v${record.version}`,
		message: [
			`Store release ${record.version} (${record.buildNumber}), ${record.platform}`,
			"",
			`runtime ${record.platform} ${record.fingerprint}`,
		].join("\n"),
	};
}

function main([file]) {
	if (!file) stop("Usage: pnpm mobile:release-tag <build record JSON>");
	const record = JSON.parse(readFileSync(file, "utf8"));
	let tag;
	try {
		tag = releaseTag(record);
	} catch (error) {
		stop(error.message);
	}
	const commit = record.gitCommit;
	if (git("fetch", "--quiet", "origin", "main").status !== 0) {
		stop("Cannot fetch origin/main.");
	}
	if (git("merge-base", "--is-ancestor", commit, "origin/main").status !== 0) {
		stop(
			`The build's commit ${commit.slice(0, 7)} is not on origin/main. Only a build from main is a store release.`,
		);
	}
	const shown = git("show", `${commit}:apps/mobile/app.json`);
	const version =
		shown.status === 0 ? JSON.parse(shown.stdout).expo?.version : null;
	if (version !== record.version) {
		stop(
			`The build says ${record.version}, but app.json at ${commit.slice(0, 7)} says ${version}.`,
		);
	}
	if (
		git("rev-parse", "--verify", "--quiet", `refs/tags/${tag.name}`).status ===
		0
	) {
		stop(
			`${tag.name} already exists. A version is released once; bump expo.version for the next release.`,
		);
	}
	const created = git(
		"tag",
		"--annotate",
		tag.name,
		commit,
		"--message",
		tag.message,
	);
	if (created.status !== 0) stop(created.stderr);
	console.log(
		`Tagged ${tag.name} on ${commit.slice(0, 7)}:\n\n${tag.message}\n`,
	);
	console.log(
		`Push it to start production updates for this runtime:\n  git push origin ${tag.name}`,
	);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	main(process.argv.slice(2));
}
