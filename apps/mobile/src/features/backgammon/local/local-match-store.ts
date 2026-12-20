import { rememberFinished } from "../../../storage/welcome";
/**
 * The matches kept on this phone: one pass-and-play match and one against
 * the computer. Each is stored whole in the synchronous local store, so it
 * survives a restart and works offline.
 */

import { getBackgammonWinner } from "@arcadeclub/core/backgammon";
import {
	COMPUTER_COLOR,
	hasLocalMatchMoved,
	type LocalMatch,
	newLocalMatch,
	parseLocalMatch,
} from "@arcadeclub/core/backgammon-local";
import type { BotStrength } from "@arcadeclub/core/bot-strength";
import type { Href } from "expo-router";
import type { Messages } from "../../../i18n";
import {
	readText,
	remove,
	STORAGE_KEYS,
	writeJson,
} from "../../../storage/local-store";

/** Two players on one phone, or the player against the computer. */
export type LocalMatchMode = "local" | "computer";

const KEYS: Record<LocalMatchMode, string> = {
	local: STORAGE_KEYS.backgammonLocal,
	computer: STORAGE_KEYS.backgammonComputer,
};

export const MATCH_HREF: Record<LocalMatchMode, Href> = {
	local: "/backgammon/local",
	computer: "/backgammon/computer",
};

const modeOf = (match: LocalMatch): LocalMatchMode =>
	match.computer ? "computer" : "local";

export function readLocalMatch(
	mode: LocalMatchMode = "local",
): LocalMatch | null {
	const raw = readText(KEYS[mode]);
	const match = raw ? parseLocalMatch(raw) : null;
	// Each save holds only its own kind of match.
	return match && modeOf(match) === mode ? match : null;
}

/** Saves the match in the slot of its kind. */
export function writeLocalMatch(match: LocalMatch) {
	writeJson(KEYS[modeOf(match)], match);
	if (getBackgammonWinner(match.state.off))
		rememberFinished([
			`backgammon:${modeOf(match)}:${match.startedAt ?? match.updatedAt}`,
		]);
}

export function clearLocalMatch(mode: LocalMatchMode = "local") {
	remove(KEYS[mode]);
}

/** Replaces the saved match with a new one, back on the default options. */
export function startNewLocalMatch() {
	writeLocalMatch(newLocalMatch(Date.now()));
}

/** Replaces the saved match against the computer with a new one at `strength`. */
export function startComputerMatch(strength: BotStrength) {
	writeLocalMatch(
		newLocalMatch(Date.now(), undefined, { color: COMPUTER_COLOR, strength }),
	);
}

/** The Play tab lists the match only once someone has moved, not just rolled. */
export function playHomeListsMatch(match: LocalMatch) {
	return (
		getBackgammonWinner(match.state.off) === null && hasLocalMatchMoved(match)
	);
}

/** The matches the Play tab lists. Removing one deletes it. */
export function resumableItems() {
	return (["local", "computer"] as const).flatMap((mode) => {
		const match = readLocalMatch(mode);
		if (!match || !playHomeListsMatch(match)) return [];
		return [
			{
				id: `backgammon:${mode}`,
				gameType: "backgammon" as const,
				href: MATCH_HREF[mode],
				updatedAt: match.updatedAt,
				remove: () => clearLocalMatch(mode),
				label: (t: Messages) =>
					mode === "computer" ? t.play.againstComputer : t.play.passAndPlay,
			},
		];
	});
}
