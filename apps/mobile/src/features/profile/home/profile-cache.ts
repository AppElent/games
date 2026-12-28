/**
 * The last profile Convex answered on this phone (avatar, stats, recent
 * games), so Profile paints it on the first frame after a relaunch, offline
 * too, until the live answer replaces it. It is a disposable copy for display:
 * the avatar picker still waits for the live answer.
 *
 * One identity's copy at a time, under its scope: another identity reads
 * nothing. Signing out and deleting the account remove it.
 */

import { isAvatarMotif, isPlayerHue } from "@arcadeclub/core/avatars";
import { GAME_TYPES } from "@arcadeclub/core/games";
import { SUDOKU_DIFFICULTIES } from "@arcadeclub/core/sudoku";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../convex/api";
import {
	readJson,
	remove,
	STORAGE_KEYS,
	writeJson,
} from "../../../storage/local-store";

export type ProfileChoice = FunctionReturnType<typeof api.profile.get>;
export type ProfileOverviewData = NonNullable<
	FunctionReturnType<typeof api.profile.overview>
>;

export type CachedProfile = {
	choice: ProfileChoice | null;
	/** Only an account has one. */
	overview: ProfileOverviewData | null;
};

/** Whose profile it is: the Clerk user id, or this phone's guest. */
export function profileScope(
	userId: string | null | undefined,
	guestId: string,
) {
	return userId ? `user:${userId}` : `guest:${guestId}`;
}

/** What `scope` last saw, or `null` for another identity or a value that does not parse. */
export function readCachedProfile(scope: string): CachedProfile | null {
	return readJson(STORAGE_KEYS.profile, (value) => {
		const stored = value as { scope?: unknown } & Record<string, unknown>;
		if (stored?.scope !== scope) return null;
		const choice = stored.choice === null ? null : parseChoice(stored.choice);
		const overview =
			stored.overview === null ? null : parseOverview(stored.overview);
		if (choice === undefined || overview === undefined) return null;
		return choice || overview ? { choice, overview } : null;
	});
}

export function writeCachedProfile(scope: string, profile: CachedProfile) {
	writeJson(STORAGE_KEYS.profile, { scope, ...profile });
}

/** On sign-out and account deletion: no other identity sees it. */
export function forgetCachedProfile() {
	remove(STORAGE_KEYS.profile);
}

type Shape = Record<string, unknown>;

const isObject = (value: unknown): value is Shape =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value);
const orNull =
	<T>(check: (value: unknown) => value is T) =>
	(value: unknown): value is T | null =>
		value === null || check(value);
const isGameType = (value: unknown) =>
	typeof value === "string" &&
	(GAME_TYPES as readonly string[]).includes(value);
const RESULTS = ["won", "lost", "solved", "finished", "hosted"];

/** `undefined` when it does not parse, so a stored `null` stays apart. */
function parseChoice(value: unknown): ProfileChoice | undefined {
	return isObject(value) &&
		orNull(isAvatarMotif)(value.avatar) &&
		orNull(isPlayerHue)(value.hue)
		? { avatar: value.avatar, hue: value.hue }
		: undefined;
}

// Every field Profile renders is checked: an old or damaged copy must read as
// nothing rather than break the screen.
function parseOverview(value: unknown): ProfileOverviewData | undefined {
	if (!isObject(value) || !orNull(isNumber)(value.since)) return undefined;
	const { stats, recent } = value;
	if (
		!isObject(stats) ||
		!isNumber(stats.gamesPlayed) ||
		!isNumber(stats.wins) ||
		!isNumber(stats.bestStreak) ||
		!orNull(isNumber)(stats.bestYatzy) ||
		!(stats.playedMost === null || isGameType(stats.playedMost)) ||
		!Array.isArray(stats.games) ||
		!stats.games.every(
			(game) =>
				isObject(game) &&
				isGameType(game.gameType) &&
				isNumber(game.played) &&
				isNumber(game.won),
		) ||
		!isObject(stats.bestSudoku) ||
		!Object.entries(stats.bestSudoku).every(
			([difficulty, seconds]) =>
				(SUDOKU_DIFFICULTIES as readonly string[]).includes(difficulty) &&
				isNumber(seconds),
		) ||
		!Array.isArray(recent) ||
		!recent.every(isRecentGame)
	) {
		return undefined;
	}
	return value as ProfileOverviewData;
}

function isRecentGame(game: unknown) {
	return (
		isObject(game) &&
		typeof game.sessionId === "string" &&
		isGameType(game.gameType) &&
		(game.variant === null || typeof game.variant === "string") &&
		isNumber(game.endedAt) &&
		RESULTS.includes(game.result as string) &&
		orNull(isNumber)(game.seconds) &&
		isNumber(game.otherPlayers) &&
		(game.placement === undefined ||
			(isObject(game.placement) &&
				isNumber(game.placement.position) &&
				isNumber(game.placement.count))) &&
		Array.isArray(game.players) &&
		game.players.every(
			(player) =>
				isObject(player) &&
				(player.name === null || typeof player.name === "string") &&
				orNull(isNumber)(player.botIndex) &&
				orNull(isAvatarMotif)(player.avatar) &&
				orNull(isPlayerHue)(player.hue),
		)
	);
}
