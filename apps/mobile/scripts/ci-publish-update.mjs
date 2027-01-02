// CI half of the release standard (developer-home toolkit/standards/releases.md):
// publish main's JavaScript to an update channel, but only where an
// installed app can load it.
//
//   node apps/mobile/scripts/ci-publish-update.mjs gate preview         # deploy.yml, every merge
//   node apps/mobile/scripts/ci-publish-update.mjs publish preview
//   node apps/mobile/scripts/ci-publish-update.mjs gate production      # daily, mobile-update-production.yml
//   node apps/mobile/scripts/ci-publish-update.mjs install production
//   node apps/mobile/scripts/ci-publish-update.mjs check production
//   node apps/mobile/scripts/ci-publish-update.mjs publish production
//
// The decision and the publish are separate steps, so a skipped update shows
// as a skipped "Publish … update" step in the Actions run (the developer-home
// changelog reads that). A step that fails (an EAS error, an unknown commit)
// fails the run. Steps hand state over in `$RUNNER_TEMP`.
//
// Preview: `gate` decides and sets the step output `publish=true|false`;
// `publish` (run only when the gate said so) publishes and sets `tag=<commit>`.
//
// Production runs the commit's own install scripts, so it splits the gate
// around them and keeps the secrets out of that step's environment (APP-1936;
// the runner still holds them, and `check` and `publish` run the commit's
// dependencies with EXPO_TOKEN, so only the write token is out of reach):
// - `gate` (EXPO_TOKEN) picks the commit, checks it out in a worktree and sets
//   `install=true|false`;
// - `install` (no secrets) runs `pnpm install` in the worktree;
// - `check` (EXPO_TOKEN) checks the worktree's runtimes and sets
//   `publish=true|false`;
// - `publish` (EXPO_TOKEN, SENTRY_AUTH_TOKEN) publishes and sets `tag=<commit>`.
// The job that runs them can only read the repository; a separate job, on its
// own runner, moves `ota-production` to that `tag`. `gate` also sets `tag`
// when every platform already runs the commit.
//
// Both channels:
// - Skip when nothing the app bundles changed since the last CI publish,
//   which the `ota-<channel>` tag marks, so the job needs a full-history
//   checkout. The tag moves after publishing, in a separate job on its own
//   runner: the job that installs and publishes can only read the repository
//   and only asks for the move with the output `tag` (APP-1937, APP-2375).
// - Publish only for the platforms where a finished EAS build or an earlier
//   update on the channel has the runtime fingerprint. Otherwise publish
//   nothing and say in the run summary that a build is due. Never fail for
//   that reason. Production also accepts the runtime a store release's `v*`
//   tag records (see releasedRuntimeTag), because EAS never sees a build made
//   on the Mac (APP-2260).
//
// `preview` publishes this checkout (HEAD), after deploy.yml shipped the
// production backend it calls.
//
// `production` publishes the newest commit that has been on the preview
// channel for at least 24 hours (so it soaked on the owner's phone). It
// skips when:
// - `OTA_PRODUCTION_HOLD` is set (the owner's stop switch, a repo variable);
// - a newer preview update is a rollback (preview was rolled back, so the
//   soaked commit is suspect);
// - production already runs that commit or something newer: the latest
//   `production` update or the newest `v*` store-build tag is not an
//   ancestor of it (a hand hotfix or a store build is never downgraded);
// - the production backend (`$PRODUCTION_ORIGIN/version`) does not run that
//   commit or a later one.
// It checks the commit out in a worktree and publishes with the worktree's
// own publish-update.mjs, so the bundle is exactly what preview ran. A
// runtime no production build has means a store build is due; that always
// waits for the owner, so the job only reports it.
//
// `production` with `HOTFIX_REF=release/<version>` (a manual run, after the
// owner's yes) publishes the head of that branch instead, which must be the
// approved `HOTFIX_SHA`. It has not soaked and is not on main, so those two
// checks are skipped, and the backend must run the main commit it branched
// from, with no `convex/` change since. Every other check stays, but a refusal
// fails the run instead of skipping. Such a hotfix then holds the daily update until a newer `v*`
// store build: main's next commit does not contain it.
//
// `gate`, `check` and `publish` need EXPO_TOKEN; `install` needs nothing.
// SENTRY_AUTH_TOKEN is optional for preview and required
// for production, as in publish-update.mjs, which does the actual publish.
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	PLATFORMS as ALL_PLATFORMS,
	appRoot,
	easQuery,
	fingerprint,
	hasFinishedBuild,
} from "./fingerprint.mjs";
import { installEnv } from "./install-env.mjs";
import { otaMessage } from "./ota-message.mjs";

// Android is paused until the repository variable ANDROID_ENABLED is `true`;
// the workflows pass it in (developer-home toolkit/standards/releases.md, "Android pause").
const PLATFORMS = ALL_PLATFORMS.filter(
	(platform) =>
		platform !== "android" || process.env.ANDROID_ENABLED === "true",
);

// Everything the mobile bundle is built from, relative to the repo root.
const BUNDLED = [
	"apps/mobile",
	"packages/core",
	"convex/_generated",
	"pnpm-lock.yaml",
	"patches",
];
const SOAK_MS = 24 * 60 * 60 * 1000;
/** Preview update groups looked at for a soaked commit, newest first (EAS max). */
const SOAK_LOOKBACK = 50;

const MODES = {
	preview: ["gate", "publish"],
	production: ["gate", "install", "check", "publish"],
};
const [mode, channel] = process.argv.slice(2);
if (!MODES[channel]?.includes(mode)) {
	console.error(
		"Usage: ci-publish-update.mjs <gate|publish> preview, or <gate|install|check|publish> production",
	);
	process.exit(1);
}
const repoRoot = join(appRoot, "../..");
const tag = `ota-${channel}`;

/**
 * What one step hands the next: `{ commit, root, ref?, eligible?, platforms? }`.
 * Production's gate writes `eligible`; its check adds `platforms`.
 */
const stateFile = join(
	process.env.RUNNER_TEMP ?? tmpdir(),
	`ota-gate-${channel}.json`,
);

function summary(line) {
	console.log(line);
	if (process.env.GITHUB_STEP_SUMMARY) {
		appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
	}
}

function setOutput(name, value) {
	if (process.env.GITHUB_OUTPUT) {
		appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
	}
}

/** The output that says whether the next step runs: production's gate leads to `install`. */
const decision =
	channel === "production" && mode === "gate" ? "install" : "publish";

/** Ends the step with nothing to publish: the next steps are skipped. */
function skip(line) {
	summary(line);
	setOutput(decision, "false");
	process.exit(0);
}

/** Ends a hotfix run that must not publish: somebody asked for it, so it fails. */
function fail(line) {
	summary(line);
	console.log(`::error::${line.replace(/\s*\n\s*/g, " ")}`);
	setOutput(decision, "false");
	process.exit(1);
}

/** Ends the step with `state` for the next: `root` is a checkout of `commit`. */
function proceed(state) {
	writeFileSync(stateFile, JSON.stringify(state));
	setOutput(decision, "true");
	process.exit(0);
}

function readState() {
	return JSON.parse(readFileSync(stateFile, "utf8"));
}

function git(...args) {
	return spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" });
}

function gitOrExit(...args) {
	const result = git(...args);
	if (result.status !== 0) {
		console.error(result.stderr);
		process.exit(result.status || 1);
	}
	return result.stdout.trim();
}

function isAncestor(older, newer) {
	return git("merge-base", "--is-ancestor", older, newer).status === 0;
}

/** The commit the channel's tag points at, if any. */
function lastPublished() {
	const found = git(
		"rev-parse",
		"--verify",
		"--quiet",
		`refs/tags/${tag}^{commit}`,
	);
	return found.status === 0 ? found.stdout.trim() : null;
}

/**
 * The store-release tag that records `runtime` for `platform`, or `null`.
 * release-tag.mjs writes the record as a line `runtime <platform> <hash>` in
 * an annotated `v<version>` tag on the build's commit. It counts only when
 * the tag is annotated (a lightweight tag's contents are the commit
 * message), named exactly for the version the tagged commit's app.json has,
 * and on a commit that is on main and at or before `commit`, the one being
 * published: a tag on a side branch or on a later commit proves nothing.
 *
 * Anyone who can push a tag can claim a runtime this way: Eric accepted that
 * (APP-2260), the same trust as a hotfix ref. A false claim publishes the
 * soaked commit for a runtime no installed app has, so nobody loads it.
 */
function releasedRuntimeTag(platform, runtime, commit) {
	const line = `runtime ${platform} ${runtime}`;
	const tags = git(
		"tag",
		"--list",
		"v[0-9]*",
		"--sort=-v:refname",
		"--format=%(objecttype) %(refname:strip=2)",
	).stdout.trim();
	for (const entry of tags ? tags.split("\n") : []) {
		const [type, name] = entry.split(" ");
		if (type !== "tag") continue;
		const contents = git("tag", "--list", name, "--format=%(contents)").stdout;
		if (!contents.split("\n").some((text) => text.trim() === line)) continue;
		const tagged = gitOrExit("rev-parse", `${name}^{commit}`);
		if (!isAncestor(tagged, "HEAD") || !isAncestor(tagged, commit)) continue;
		const app = git("show", `${tagged}:apps/mobile/app.json`);
		const version =
			app.status === 0 ? JSON.parse(app.stdout).expo?.version : null;
		if (name === `v${version}`) return name;
	}
	return null;
}

/** Whether a finished build or an earlier update on the channel has `runtime`. */
function runtimeKnown(platform, runtime) {
	if (hasFinishedBuild(channel, platform, runtime)) return true;
	// Fails while the channel's branch has never had an update.
	const updates = easQuery(
		channel,
		[
			"update:list",
			"--branch",
			channel,
			"--limit",
			"1",
			"--platform",
			platform,
			"--runtime-version",
			runtime,
		],
		{ optional: true },
	);
	return (updates?.currentPage ?? []).length > 0;
}

/** First update of an update group (`createdAt`, `gitCommitHash`, …), or `null`. */
function viewGroup(channelName, group) {
	const updates = easQuery(channelName, ["update:view", group], {
		interactiveFlag: false,
		optional: true,
	});
	return updates?.[0] ?? null;
}

/**
 * Per platform, the commit of the newest non-rollback update on the
 * `production` branch (`{ ios?, android? }`; a platform without one is
 * missing). Platforms can differ: a hotfix may have gone to one only. Fails
 * closed: any EAS error other than a missing branch stops the run, so a
 * flaky query never hides a hotfix.
 */
function latestProductionCommits() {
	const list = easQuery(
		"production",
		["update:list", "--branch", "production", "--limit", "25"],
		{ optional: (stderr) => /Could not find (a )?branch/.test(stderr) },
	);
	const shipped = {};
	for (const { group, isRollBackToEmbedded } of list?.currentPage ?? []) {
		if (PLATFORMS.every((platform) => platform in shipped)) break;
		if (isRollBackToEmbedded) continue;
		const updates = easQuery("production", ["update:view", group], {
			interactiveFlag: false,
		});
		for (const update of updates) {
			if (!update.gitCommitHash || update.isRollBackToEmbedded) continue;
			if (!(update.platform in shipped)) {
				shipped[update.platform] = update.gitCommitHash;
			}
		}
	}
	return shipped;
}

/** The commit of the newest `v<version>` store-build tag, or `null`. */
function latestStoreBuildCommit() {
	const tags = git(
		"tag",
		"--list",
		"v[0-9]*",
		"--sort=-v:refname",
	).stdout.trim();
	const [newest] = tags ? tags.split("\n") : [];
	return newest ? gitOrExit("rev-parse", `${newest}^{commit}`) : null;
}

/**
 * The newest commit published to preview at least 24 hours ago that is on
 * main, or `{ skip }` with the reason there is none. Update groups list
 * newest first; a rollback newer than the candidate stops the search.
 */
function soakedPreviewCommit(now) {
	const groups =
		easQuery("preview", [
			"update:list",
			"--branch",
			"preview",
			"--limit",
			String(SOAK_LOOKBACK),
		]).currentPage ?? [];
	for (const { group, isRollBackToEmbedded } of groups) {
		if (isRollBackToEmbedded) {
			return {
				skip: "preview was rolled back after the last soaked update; fix forward on preview first",
			};
		}
		const update = viewGroup("preview", group);
		if (!update) continue;
		if (update.isRollBackToEmbedded) {
			return {
				skip: "preview was rolled back after the last soaked update; fix forward on preview first",
			};
		}
		if (!update.gitCommitHash) continue;
		if (now - Date.parse(update.createdAt) < SOAK_MS) continue;
		if (
			git("cat-file", "-e", `${update.gitCommitHash}^{commit}`).status !== 0
		) {
			continue;
		}
		if (!isAncestor(update.gitCommitHash, "HEAD")) continue;
		return { commit: update.gitCommitHash, publishedAt: update.createdAt };
	}
	return { skip: "nothing on preview has soaked for 24 hours yet" };
}

/**
 * The hotfix this run was asked to publish (`{ ref, commit }`), or `null` for
 * a daily run. The pattern is strict because the ref reaches git.
 */
function requestedHotfix() {
	const ref = process.env.HOTFIX_REF ?? "";
	const approved = process.env.HOTFIX_SHA ?? "";
	if (!ref && !approved) return null;
	if (!/^release\/\d+\.\d+\.\d+$/.test(ref)) {
		fail(
			`Mobile production hotfix: \`ref\` must be \`release/<version>\`, for example \`release/1.0.1\`; got ${JSON.stringify(ref)}.`,
		);
	}
	const remote = `refs/remotes/origin/${ref}`;
	// The checkout keeps no credentials, so the workflow hands the gate a read
	// token for this fetch alone: through git's environment, never argv.
	const token = process.env.HOTFIX_FETCH_TOKEN;
	delete process.env.HOTFIX_FETCH_TOKEN;
	const fetched = spawnSync(
		"git",
		["fetch", "origin", `+refs/heads/${ref}:${remote}`],
		{
			cwd: repoRoot,
			encoding: "utf8",
			env: token
				? {
						...process.env,
						GIT_CONFIG_COUNT: "1",
						GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
						GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`,
					}
				: process.env,
		},
	);
	if (fetched.status !== 0) {
		fail(
			`Mobile production hotfix: cannot fetch \`${ref}\` from origin: ${fetched.stderr.trim()}`,
		);
	}
	const commit = gitOrExit("rev-parse", `${remote}^{commit}`);
	if (approved !== commit) {
		fail(
			`Mobile production hotfix: \`${ref}\` is at \`${commit}\`, but \`sha\` (the commit the owner approved) is ${JSON.stringify(approved)}.`,
		);
	}
	return { ref, commit };
}

/**
 * Whether `shipped` is a hotfix (not on main) of a store build older than
 * `storeBuild`, the newest one. Main moved on natively before that hotfix, so
 * the newer build has another runtime and an update for it downgrades nobody.
 */
function isSupersededHotfix(shipped, storeBuild) {
	return (
		storeBuild !== null &&
		!isAncestor(shipped, "HEAD") &&
		!isAncestor(storeBuild, shipped)
	);
}

/** The commit production's `/version` reports. */
async function productionCommit() {
	const origin = process.env.PRODUCTION_ORIGIN;
	if (!origin) {
		console.error("PRODUCTION_ORIGIN is not set.");
		process.exit(1);
	}
	const response = await fetch(new URL("/version", origin), {
		headers: { "cache-control": "no-cache" },
	});
	if (!response.ok) {
		console.error(`${origin}/version answered ${response.status}.`);
		process.exit(1);
	}
	const { commit } = await response.json();
	return typeof commit === "string" ? commit : null;
}

/**
 * Ends the gate when `commit` bundles nothing new since the channel's last CI
 * publish: with `refuse`, or a plain skip when that publish was `commit`.
 */
function stopIfUnchanged(commit, refuse) {
	const last = lastPublished();
	if (!last) return;
	const stop = commit === last ? skip : refuse;
	if (commit !== last && isAncestor(commit, last)) {
		stop(
			`Mobile ${channel} update: \`${commit.slice(0, 7)}\` is older than \`${tag}\` (\`${last.slice(0, 7)}\`); skipped.`,
		);
	}
	if (git("diff", "--quiet", last, commit, "--", ...BUNDLED).status === 0) {
		stop(
			`Mobile ${channel} update: nothing the app bundles changed since \`${tag}\`; skipped.`,
		);
	}
}

/**
 * Platforms with a build or update on the channel for `root`'s runtime, or,
 * on production, a store-release tag that records it for `commit`.
 */
function loadablePlatforms(root, commit) {
	return PLATFORMS.filter((platform) => {
		const runtime = fingerprint(channel, platform, root).hash;
		const release =
			channel === "production"
				? releasedRuntimeTag(platform, runtime, commit)
				: null;
		const known = release !== null || runtimeKnown(platform, runtime);
		summary(
			`- ${platform}: runtime \`${runtime.slice(0, 12)}\` ${release ? `is the store release \`${release}\`` : known ? "is on the channel" : "has no build or update yet"}`,
		);
		return known;
	});
}

/**
 * Asks for the channel's tag on `commit` with the output `tag`: this job
 * cannot push, the workflow's tag job does.
 */
function moveTag(commit) {
	setOutput("tag", commit);
}

/** Runs `publish-update.mjs` from `root` (a checkout of the commit). */
function publish(root, commit, platforms) {
	// The message is passed in, not left to the checkout's own publish-update.mjs:
	// a production commit older than the OTA label has no such default.
	const args = [
		join(root, "apps/mobile/scripts/publish-update.mjs"),
		channel,
		"--without-build",
		"--message",
		otaMessage(join(root, "apps/mobile"), commit),
	];
	if (platforms.length === 1) args.push("--platform", platforms[0]);
	const result = spawnSync("node", args, { cwd: root, stdio: "inherit" });
	return result.status ?? 1;
}

const MAPS_RETRIES = 2;
// Between retries, so a brief Sentry or network fault can pass. Tests set 0.
const MAPS_RETRY_DELAY_MS = Number(process.env.MAPS_RETRY_DELAY_MS ?? 20_000);

/** Uploads the maps of the `dist/` that `publish` left in `root`, with retries. */
function retryMapsUpload(root) {
	for (let attempt = 1; attempt <= MAPS_RETRIES; attempt++) {
		Atomics.wait(
			new Int32Array(new SharedArrayBuffer(4)),
			0,
			0,
			MAPS_RETRY_DELAY_MS,
		);
		console.log(`Retrying the source maps upload (${attempt}/${MAPS_RETRIES})`);
		const result = spawnSync(
			"node",
			[
				join(root, "apps/mobile/scripts/publish-update.mjs"),
				channel,
				"--upload-only",
			],
			{ cwd: root, stdio: "inherit" },
		);
		if (result.status === 0) return true;
	}
	return false;
}

/** Preview: this checkout (HEAD), once its bundle changed and a build can load it. */
function gatePreview() {
	const head = gitOrExit("rev-parse", "HEAD");
	stopIfUnchanged(head, skip);
	const loadable = loadablePlatforms(appRoot, head);
	if (loadable.length === 0) {
		skip(
			"Mobile preview update: **rebuild due.** No preview build has this runtime, so no installed app would load an update. Build `preview-internal`, install it, then publish once by hand.",
		);
	}
	proceed({ commit: head, platforms: loadable, root: repoRoot });
}

/** Production: the soaked commit or the requested hotfix, checked out in a worktree. */
async function gateProduction() {
	const hotfix = requestedHotfix();
	const refuse = hotfix ? fail : skip;
	if (process.env.OTA_PRODUCTION_HOLD) {
		refuse(
			`Mobile production update: on hold (\`OTA_PRODUCTION_HOLD\`: ${process.env.OTA_PRODUCTION_HOLD}); skipped.`,
		);
	}
	const candidate = hotfix ?? soakedPreviewCommit(Date.now());
	if (candidate.skip) {
		skip(`Mobile production update: ${candidate.skip}; skipped.`);
	}
	const { commit } = candidate;
	// Set before any of the commit's code runs: the tag job moves the tag only
	// to this commit, whatever the later steps ask for.
	setOutput("commit", commit);
	summary(
		hotfix
			? `Mobile production update: hotfix of \`${hotfix.ref}\` at \`${commit}\`; not soaked on preview, not on main.`
			: `Mobile production update: candidate \`${commit.slice(0, 7)}\`, on preview since ${candidate.publishedAt}.`,
	);
	stopIfUnchanged(commit, refuse);

	// Never move a platform backwards: past a hand-published hotfix, or past
	// the JS a newer store build embeds. Each platform is checked on its own.
	const productionCommits = latestProductionCommits();
	const storeBuild = latestStoreBuildCommit();
	const eligible = PLATFORMS.filter((platform) => {
		const checks = [
			[`the latest ${platform} production update`, productionCommits[platform]],
			["the newest store build tag", storeBuild],
		];
		for (const [what, shipped] of checks) {
			if (!shipped) continue;
			if (git("cat-file", "-e", `${shipped}^{commit}`).status !== 0) {
				summary(
					`Mobile production update: ${what} is commit \`${shipped.slice(0, 7)}\`, which is not on this repository's history (published from an unpushed branch?). The owner must decide; failing.`,
				);
				process.exit(1);
			}
			if (shipped === commit && what.includes("update")) {
				summary(`- ${platform}: already runs \`${commit.slice(0, 7)}\``);
				return false;
			}
			if (!isAncestor(shipped, commit)) {
				if (isSupersededHotfix(shipped, storeBuild)) continue;
				summary(
					`- ${platform}: ${what} (\`${shipped.slice(0, 7)}\`) is not older than \`${commit.slice(0, 7)}\`; skipped`,
				);
				return false;
			}
		}
		return true;
	});
	if (eligible.length === 0) {
		if (PLATFORMS.every((platform) => productionCommits[platform] === commit)) {
			moveTag(commit);
			skip(
				`Mobile production update: every platform already runs \`${commit.slice(0, 7)}\`; skipped.`,
			);
		}
		refuse(
			`Mobile production update: no platform can take \`${commit.slice(0, 7)}\`; not published.`,
		);
	}

	// A hotfix is JavaScript only, so its backend is the one it branched from.
	const backend = hotfix ? gitOrExit("merge-base", commit, "HEAD") : commit;
	if (git("diff", "--quiet", backend, commit, "--", "convex").status !== 0) {
		refuse(
			`Mobile production update: \`${commit.slice(0, 7)}\` changes \`convex/\`, which this run does not deploy; not published.`,
		);
	}
	const running = await productionCommit();
	if (!running || !isAncestor(backend, running)) {
		refuse(
			`Mobile production update: the production backend runs \`${(running ?? "unknown").slice(0, 7)}\`, not \`${backend.slice(0, 7)}\` or later; not published.`,
		);
	}

	const worktree = join(process.env.RUNNER_TEMP ?? "/tmp", "ota-production");
	git("worktree", "remove", "--force", worktree);
	gitOrExit("worktree", "add", "--detach", worktree, commit);
	proceed({ commit, eligible, root: worktree, ref: hotfix?.ref });
}

/**
 * Production: installs the gated worktree. The commit's install scripts run
 * here, so the workflow gives this step no secrets; `installEnv` drops any
 * credential-named variable that reaches it anyway.
 */
function installFromGate() {
	const { root } = readState();
	const install = spawnSync("pnpm", ["install", "--frozen-lockfile"], {
		cwd: root,
		env: installEnv(process.env),
		stdio: "inherit",
	});
	process.exit(install.status ?? 1);
}

/** Production: the gated platforms an installed build can load the worktree on. */
function checkFromGate() {
	const state = readState();
	const loadable = loadablePlatforms(
		join(state.root, "apps/mobile"),
		state.commit,
	).filter((platform) => state.eligible.includes(platform));
	if (loadable.length === 0) {
		(state.ref ? fail : skip)(
			"Mobile production update: **store build due.** No production build or store-release tag has this runtime, so no installed app would load an update. Propose a store release on a decision card; once it is released, tag it with `pnpm mobile:release-tag`.",
		);
	}
	proceed({ ...state, platforms: loadable });
}

/** Publishes what the gate decided, then moves the tag. */
function publishFromGate() {
	const { commit, platforms, root, ref } = readState();
	const status = publish(root, commit, platforms);
	if (status !== 0) {
		if (channel !== "production") process.exit(status);
		const after = latestProductionCommits();
		if (!platforms.some((platform) => after[platform] === commit)) {
			process.exit(status);
		}
		// Live, so the step failed after EAS published (the maps upload, most
		// likely). Retry the maps while this job's dist/ still exists
		// (--upload-only by hand cannot: it goes with the job), and keep the tag
		// in step either way.
		const uploaded = retryMapsUpload(root);
		moveTag(commit);
		if (!uploaded) {
			summary(
				`Mobile production update: published \`${commit.slice(0, 7)}\` (the tag job still moves \`${tag}\`), but its source maps did not upload, also after ${MAPS_RETRIES} retries. **Don't republish:** the update is live. The maps came from this job's \`dist/\`, which goes with the job, so \`--upload-only\` cannot recover them; JavaScript errors from this update reach Sentry unsymbolicated. The next production publish uploads its own maps.`,
			);
			process.exit(status);
		}
	} else {
		moveTag(commit);
	}
	summary(
		channel === "preview"
			? `Mobile preview update: published for ${platforms.join(" and ")}.`
			: `Mobile production update: published ${ref ? `the hotfix of \`${ref}\` at ` : ""}\`${commit.slice(0, 7)}\` for ${platforms.join(" and ")}.`,
	);
}

if (mode === "publish") publishFromGate();
else if (mode === "install") installFromGate();
else if (mode === "check") checkFromGate();
else if (channel === "preview") gatePreview();
else await gateProduction();
