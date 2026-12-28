/**
 * The words the web "My games" page and the phone Profile tab share: the
 * avatar's label, who a recent game was with, and how it ended.
 */
import type { AvatarMotif, PlayerHue } from "./avatars";
import { formatElapsed } from "./elapsed";
import type { GameType } from "./games";
import type { Messages } from "./i18n/en";
import type { profile } from "./i18n/en/profile";
import { fmt, joinNames, plural } from "./i18n/format";

type MeMessages = (typeof profile)["me"];

export function gameRecord(
	me: MeMessages,
	{ played, won }: { played: number; won: number },
): string {
	if (!played) return fmt(me.playedWon, { played, won });
	return fmt(me.playedWonRate, {
		played,
		won,
		rate: Math.round((100 * won) / played),
	});
}

/** "Pink · Fox". */
export function avatarLabel(
	me: MeMessages,
	hue: PlayerHue,
	motif: AvatarMotif,
): string {
	return fmt(me.avatarLabel, { hue: me.hues[hue], motif: me.motifs[motif] });
}

type NameMessages = Pick<Messages, "catalog" | "games">;

/** "Mexico" for a game at a card or dice table, else the catalog's title. */
export function recentGameName(
	t: NameMessages,
	gameType: GameType,
	variant: string | null,
): string {
	const games =
		gameType === "card-games"
			? t.games.cards.games
			: gameType === "dice-games"
				? t.games.dice.games
				: null;
	const name =
		games && variant
			? (games as Record<string, { name: string } | undefined>)[variant]?.name
			: undefined;
	return name ?? t.catalog[gameType].title;
}

/** A recent game's other players, the computer named as at its table. */
export function namedRecentPlayers<
	P extends { name: string | null; botIndex: number | null },
>(t: NameMessages, players: readonly P[]): Array<P & { name: string }> {
	const bots = t.games.cards.bots as Record<string, string>;
	return players.map((player) => ({
		...player,
		name: player.name ?? bots[`bot${player.botIndex}`] ?? bots.bot0,
	}));
}

/** The most names a recent game lists before "and 3 more". */
const NAMED_PLAYERS = 3;

/**
 * "With Noor, Daan and 3 more". `players` are the named other players,
 * `otherPlayers` everyone else who played, named or not.
 */
export function recentPlayersLine(
	me: MeMessages,
	locale: string,
	players: readonly { name: string }[],
	otherPlayers: number,
): string {
	if (otherPlayers === 0) return me.alone;
	const names = players.slice(0, NAMED_PLAYERS).map((player) => player.name);
	if (names.length === 0) return plural(locale, otherPlayers, me.withOthers);
	const more = otherPlayers - names.length;
	if (more > 0) {
		return fmt(me.withMore, { names: names.join(", "), count: more });
	}
	return fmt(me.withPlayers, { names: joinNames(names, me.and) });
}

/** "Won", "Lost", "Solved 9:48", "Finished" or "Hosted". */
export function recentResult(
	me: MeMessages,
	result: "won" | "lost" | "solved" | "finished" | "hosted",
	seconds: number | null,
	placement?: { position: number; count: number },
): string {
	if (placement) {
		const n = placement.position;
		const digit = n % 100 >= 11 && n % 100 <= 13 ? 0 : n % 10;
		const key =
			digit === 1
				? "first"
				: digit === 2
					? "second"
					: digit === 3
						? "third"
						: "other";
		return fmt(me.result[key], placement);
	}
	if (result === "solved" && seconds !== null) {
		return fmt(me.result.solved, { time: formatElapsed(seconds) });
	}
	return result === "solved" ? me.result.finished : me.result[result];
}

/** Match the live rotation order. Former players may only have a played record. */
export function resultGroups<P extends { participantId: string | null }>(
	players: P[],
	teams: string[][] | undefined,
	names: readonly string[],
	unknownTeam: string,
) {
	if (!teams) return [{ title: null, players }];
	const remaining = new Map(
		players.map((player) => [player.participantId, player]),
	);
	const groups = teams.map((ids, team) => ({
		title: names[team] ?? unknownTeam,
		players: ids.flatMap((id) => {
			const player = remaining.get(id);
			remaining.delete(id);
			return player ? [player] : [];
		}),
	}));
	if (remaining.size)
		groups.push({ title: unknownTeam, players: [...remaining.values()] });
	return groups;
}
