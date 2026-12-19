import { getBackgammonWinner } from "@arcadeclub/core/backgammon";
import {
	type LocalMatch,
	parseLocalMatch,
} from "@arcadeclub/core/backgammon-local";
import { readStored, removeStored, writeJson } from "#/lib/games/local-store";
import { rememberFinished } from "./welcome";

/**
 * Backgammon on this device lives entirely in localStorage: no Convex
 * session is created and no reads/writes are spent on it. Pass-and-play and
 * the match against the computer each keep one save.
 */
export type LocalBackgammonMode = "local" | "computer";

const KEYS: Record<LocalBackgammonMode, string> = {
	local: "arcade-club.backgammon.local",
	computer: "arcade-club.backgammon.computer",
};

export function loadLocalBackgammonGame(
	mode: LocalBackgammonMode = "local",
): LocalMatch | null {
	const match = readStored(KEYS[mode], parseLocalMatch, null);
	// Each save holds only its own kind of match.
	return match && Boolean(match.computer) === (mode === "computer")
		? match
		: null;
}

export function saveLocalBackgammonGame(
	game: LocalMatch,
	mode: LocalBackgammonMode = "local",
) {
	writeJson(KEYS[mode], game);
	if (getBackgammonWinner(game.state.off))
		rememberFinished([
			`backgammon:${mode}:${game.startedAt ?? game.updatedAt}`,
		]);
}

/** Deletes the save, so the next visit starts a fresh match. */
export function clearLocalBackgammonGame(mode: LocalBackgammonMode = "local") {
	removeStored(KEYS[mode]);
}
