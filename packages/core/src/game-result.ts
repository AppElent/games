import type { AvatarChoice } from "./avatars";
import { formatElapsed } from "./elapsed";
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
	finalScore?: string;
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

/** Equal scores share a place. Keep the engine's seat order for equal scores. */
export function rankedResults<T extends { score: number }>(
	rows: readonly T[],
	lowWins = false,
) {
	const sorted = [...rows].sort((a, b) =>
		lowWins ? a.score - b.score : b.score - a.score,
	);
	let rank = 0;
	return sorted.map((row, index) => {
		if (row.score !== sorted[index - 1]?.score) rank = index + 1;
		return { ...row, rank };
	});
}

export function backgammonScore(
	t: Messages,
	off: { white: number; black: number },
) {
	const { board, localPlay } = t.games.backgammon;
	return `${board.offLabel} · ${localPlay.colorWhite} ${off.white} – ${off.black} ${localPlay.colorBlack}`;
}

export function historyResult(
	t: Messages,
	game: GameType,
	players: readonly (ResultPlayer & { won: boolean })[],
	{
		coopResult,
		off,
		elapsedSeconds,
		teamScores,
		sharedCards,
	}: {
		coopResult?: "won" | "lost" | null;
		off?: { white: number; black: number };
		elapsedSeconds?: number;
		teamScores?: number[];
		sharedCards?: number;
	} = {},
): GameResult {
	const winners = players.flatMap((player, index) =>
		player.won ? [{ ...player, id: String(index) }] : [],
	);
	const title = coopResult
		? coopResult === "won"
			? t.games.hitster.stage.coopWon
			: t.games.hitster.stage.coopLost
		: game === "sudoku"
			? t.games.sudoku.game.solvedTitle
			: winners.length
				? fmt(t.common.results.winnersAnnouncement, {
						names: winners.map((w) => w.name).join(", "),
					})
				: t.common.results.kicker;
	let finalScore: string | undefined;
	if (elapsedSeconds !== undefined)
		finalScore = fmt(t.games.sudoku.game.completedIn, {
			time: formatElapsed(elapsedSeconds),
		});
	else if (off) finalScore = backgammonScore(t, off);
	else if (sharedCards !== undefined)
		finalScore = `${t.games.hitster.bits.scoreboard.teamProgress} · ${sharedCards}`;
	else if (teamScores)
		finalScore = rankedResults(
			teamScores.map((score, team) => ({ team, score })),
		)
			.map(
				({ rank, team, score }) =>
					`${rank}. ${t.games.beatTheClock.teams[team]} ${score}`,
			)
			.join(" · ");
	return { game, title, winners, finalScore };
}
