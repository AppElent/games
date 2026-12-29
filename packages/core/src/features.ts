// Which feature ships on which platform: the platform-parity standard
// (AppElent/developer-tools#63) and docs/adr/0002. Pure data with no imports,
// so it runs on web, Worker, Convex and Hermes. scripts/feature-manifest.test.ts
// checks it against the route files in CI.

export type Platform = "web" | "mobile";

/**
 * parity: on both platforms. exclusive: on one platform by design.
 * pending-port: meant for both platforms, on one for now.
 */
export type FeatureStatus = "parity" | "exclusive" | "pending-port";

/**
 * floor: required on both platforms (sign-in, account, export, deletion, ...).
 * share-target: someone without the app may open it from a link.
 * product: everything else.
 */
export type FeatureKind = "floor" | "share-target" | "product";

export interface Feature {
	/** Stable kebab-case id. */
	readonly id: string;
	readonly kind: FeatureKind;
	readonly status: FeatureStatus;
	/** Platforms that ship the feature today. Empty only for a pending-port feature that exists nowhere yet. */
	readonly platforms: readonly Platform[];
	/** Why the feature is not on both platforms. Required unless status is "parity". */
	readonly reason?: string;
	/** Web layout. Defaults to "responsive"; "large-screen" needs layoutReason. */
	readonly layout?: "responsive" | "large-screen";
	readonly layoutReason?: string;
	/**
	 * Route files owned by the feature, relative to each platform's route root
	 * and without extension. `*` matches within one path segment, `**` across
	 * segments: "recipes/**", "(app)/(tabs)/settings/*".
	 */
	readonly routes: {
		readonly web?: readonly string[];
		readonly mobile?: readonly string[];
	};
}

export const defineFeatures = <const T extends readonly Feature[]>(
	features: T,
): T => features;

const ADR = "docs/adr/0002-ship-every-game-on-web-and-mobile.md";
const TRIAGE =
	"Web-only for now: Eric decides whether to keep it and port it to the app (APP-49).";

/**
 * Every feature and the platforms it ships on today (ADR 0002). Each game in
 * `GAME_TYPES` is a product feature whose id is the game id; the app's
 * `APP_GAMES` holds exactly the games listed here with `mobile`.
 */
export const FEATURES = defineFeatures([
	// Floor
	{
		id: "sign-in",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: {
			web: ["sign-in", "sign-up"],
			mobile: [
				"(auth)/sign-in",
				"(auth)/sign-in-code",
				"(auth)/sign-in-second-factor",
				"(auth)/sign-up",
				"(auth)/verify-email",
			],
		},
	},
	{
		id: "password-reset",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["forgot-password"], mobile: ["(auth)/reset"] },
	},
	{
		id: "account",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["account"], mobile: ["(tabs)/profile/index"] },
	},
	{
		id: "account-editing",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { mobile: ["(tabs)/profile/change-password"] },
	},
	{
		// Web: a dialog on /account. Mobile: pushed from Profile.
		id: "account-deletion",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { mobile: ["(tabs)/profile/delete-account"] },
	},
	{
		// "Download my data" on web /account and the app's Profile.
		id: "data-export",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: {},
	},
	{
		id: "language",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: {},
	},
	{
		id: "theme",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: {},
	},
	{
		// The web and the phone link to the shared policy on appelent.nl
		// (APP-630); the web's old /privacy answers 301 there from src/server.ts.
		id: "privacy",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: {},
	},

	// Share targets
	{
		// `/join?token=` and `?code=` links; the app also scans invite QR codes.
		id: "join",
		kind: "share-target",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["join"], mobile: ["(tabs)/join/index", "scan"] },
	},

	// Product
	{
		id: "home",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["index"], mobile: ["(tabs)/(play)/index"] },
	},
	{
		id: "about",
		kind: "product",
		status: "exclusive",
		platforms: ["web"],
		reason: `Introduces Arcade Club to visitors who do not have the app yet; the app's Profile shows its version instead (${ADR}).`,
		routes: { web: ["about"] },
	},
	{
		// The release notes from appelent.nl's feed (@arcadeclub/core/whats-new,
		// APP-1957): the list (web: /whats-new, linked from Account and the
		// footer; phone: Profile → What's new) and the release shown once after
		// an update (web: a dialog in the shell; phone: a sheet over Play).
		id: "whats-new",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["whats-new"], mobile: ["(tabs)/profile/whats-new"] },
	},
	{
		// Avatar, stats and recent games (APP-1233). Web: "My games" at
		// /dashboard, whose results also export CSV reports for hosts. Mobile:
		// the top of Profile, a route the account feature owns, and a finished
		// game's results.
		id: "profile",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: {
			web: ["dashboard/**"],
			mobile: ["(tabs)/profile/results/*"],
		},
	},
	{
		// Friend codes, requests, blocks, room invites and friends' daily times
		// (APP-1233). Web: the Friends block on My games and the /friend link;
		// mobile: the Friends section on Profile and the same link.
		id: "friends",
		kind: "share-target",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["friend"], mobile: ["friend"] },
	},
	{
		// What waits on the player (APP-1238). Mobile: opt-in pushes with a
		// switch per kind on Profile; web: the same count on the tab title and
		// favicon, with no web push.
		id: "notifications",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: {},
	},
	{
		id: "workbench",
		kind: "product",
		status: "exclusive",
		platforms: ["web"],
		reason: `An authoring tool: paste generated JSON content, validate it and approve it. That is keyboard work, and the app is for playing (${ADR}).`,
		routes: { web: ["workbench/**"] },
	},

	// Games: one feature per GAME_TYPES id
	{
		id: "backgammon",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["backgammon/**"], mobile: ["backgammon/**"] },
	},
	{
		id: "sudoku",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: {
			web: [
				"sudoku/index",
				"sudoku/new",
				"sudoku/$sessionId",
				"sudoku/daily/**",
			],
			mobile: ["sudoku/**"],
		},
	},
	{
		id: "sudoku-scan",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["sudoku/scan"], mobile: ["sudoku/scan"] },
	},
	{
		id: "sudoku-cloud-saves",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: {},
	},
	{
		id: "hitster",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["hitster/**", "music-timeline"], mobile: ["hitster/**"] },
	},
	{
		id: "beat-the-clock",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["beat-the-clock/**"], mobile: ["beat-the-clock/**"] },
	},
	{
		// The party room on a TV (APP-1234): /tv takes a room code and opens the
		// read-only screen for Music Timeline and Beat the Clock.
		id: "tv-screen",
		kind: "product",
		status: "exclusive",
		platforms: ["web"],
		reason: `The TV is a browser: a TV, laptop or tablet opens arcade-club.appelent.nl/tv and types the room code, with no app or sign-in. The phone app offers Show on TV, which points there (${ADR}).`,
		layout: "large-screen",
		layoutReason:
			"A read-only room view drawn for a 1920×1080 screen across a room.",
		routes: { web: ["tv", "room/$code/screen"] },
	},
	{
		id: "card-games",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["cards/**"], mobile: ["cards/**"] },
	},
	{
		id: "dice-games",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		routes: { web: ["dice/**"], mobile: ["dice/**"] },
	},
	{
		// Includes the quiz sets a host writes.
		id: "live-quiz",
		kind: "product",
		status: "pending-port",
		platforms: ["web"],
		reason: TRIAGE,
		routes: { web: ["quiz/**"] },
	},
	{
		id: "chess",
		kind: "product",
		status: "pending-port",
		platforms: ["web"],
		reason: TRIAGE,
		routes: { web: ["chess/**"] },
	},
	{
		id: "word-links",
		kind: "product",
		status: "pending-port",
		platforms: ["web"],
		reason: TRIAGE,
		routes: { web: ["word-links/**"] },
	},
	{
		id: "connect-four",
		kind: "product",
		status: "pending-port",
		platforms: ["web"],
		reason: TRIAGE,
		routes: { web: ["connect-four/**"] },
	},
	{
		id: "signal-words",
		kind: "product",
		status: "pending-port",
		platforms: ["web"],
		reason: TRIAGE,
		routes: { web: ["signal-words/**"] },
	},
	{
		id: "bluff-dice",
		kind: "product",
		status: "exclusive",
		platforms: ["web"],
		reason:
			"Retiring: it plays on as liar's dice in dice-games on both platforms. The web only keeps its old rooms open until they move to dice tables (APP-158).",
		routes: { web: ["bluff-dice/**"] },
	},
	{
		id: "squad-surge",
		kind: "product",
		status: "pending-port",
		platforms: ["web"],
		reason: TRIAGE,
		routes: { web: ["squad-surge/**"] },
	},
]);
