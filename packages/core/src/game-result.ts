import type { AvatarChoice } from "./avatars";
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

export type ResultPlayer = AvatarChoice & {
	id?: string;
	name: string;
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

/** One table can have namesakes. The seat identifies each winner, even a bot. */
export function tableResult({
	game,
	title,
	table,
	winners,
	nameOf,
}: {
	game: "card-games" | "dice-games";
	title: string;
	table: { you: number | null; seats: readonly AvatarChoice[] };
	winners: readonly number[];
	nameOf: (seat: number) => string;
}): GameResult {
	return {
		game,
		title,
		celebrate: winners.length === 1 && winners[0] === table.you,
		winners: winners.map((seat) => ({
			id: String(seat),
			avatar: table.seats[seat]?.avatar,
			hue: table.seats[seat]?.hue,
			name: nameOf(seat),
		})),
	};
}
