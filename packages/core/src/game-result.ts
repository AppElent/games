import type { AvatarMotif, PlayerHue } from "./avatars";
import type { GameType } from "./games";
import { fmt } from "./i18n/format";
import type { Messages } from "./messages";
import type { ProfileStats } from "./profile-stats";

export const resultActions = {
	"card-games": "rematch",
	"dice-games": "rematch",
	backgammon: "rematch",
	"beat-the-clock": "playAgain",
	hitster: "playAgain",
	sudoku: null,
} as const satisfies Partial<Record<GameType, string | null>>;

export type ResultPlayer = {
	id?: string;
	name: string;
	avatar?: AvatarMotif | null;
	hue?: PlayerHue | null;
};
export type GameResult = {
	game: GameType;
	title: string;
	winners?: readonly ResultPlayer[];
	celebrate?: boolean;
	/** Daily puzzles supply a spoiler-free share card and streak of their own. */
	daily?: boolean;
	shareText?: string;
};

export function resultStat(t: Messages, game: GameType, stats?: ProfileStats) {
	if (!stats) return null;
	const me = t.profile.me;
	if (game === "sudoku" && stats.bestStreak)
		return `${me.bestStreak} · ${stats.bestStreak}`;
	const entry = stats.games.find((row) => row.gameType === game);
	return entry
		? fmt(me.playedWon, { played: entry.played, won: entry.won })
		: null;
}

export function resultSummary(t: Messages, result: GameResult) {
	const game = t.catalog[result.game].title;
	return result.shareText ?? `Arcade Club · ${game}\n${result.title}`;
}
