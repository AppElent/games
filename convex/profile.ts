/**
 * A player's profile (APP-1233): avatar and hue for accounts and guests, the
 * account's stats and recent games, and the claim that gives an account the
 * seats it played as a guest. designs/profile/APP-1233-data-model.md.
 */

import type { AvatarMotif, PlayerHue } from "@arcadeclub/core/avatars";
import { teamMembers } from "@arcadeclub/core/beat-the-clock";
import { DICE_GAMES, viewDiceGame } from "@arcadeclub/core/dice/engine";
import {
	buildProfileStats,
	type ProfileSeat,
} from "@arcadeclub/core/profile-stats";
import { summarizeScores } from "@arcadeclub/core/quiz";
import {
	isUnguessableGuestId,
	removedBefore,
	seatPlayed,
} from "@arcadeclub/core/sessions";
import type { SUDOKU_DIFFICULTIES } from "@arcadeclub/core/sudoku";
import {
	dailyPuzzle,
	isDailyOffered,
	utcDailyDate,
} from "@arcadeclub/core/sudoku-daily";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
	internalMutation,
	type MutationCtx,
	mutation,
	type QueryCtx,
	query,
} from "./_generated/server";
import { getOptionalUserId, requireExpectedUserId } from "./lib/auth";
import { DUELS } from "./lib/duel";
import { gameError } from "./lib/errors";
import {
	findGameState,
	isGuestRowOf,
	listParticipants,
	moveHost,
} from "./lib/gameSession";
import { finishedQuizOutcome } from "./lib/liveQuiz";
import { type Placement, placement, tablePlacement } from "./lib/placement";
import { recordPlayedGame } from "./lib/playedGames";
import { findProfile, type ProfileOwner } from "./lib/profiles";
import { dailyRow } from "./lib/sudokuDaily";
import {
	avatarMotifValidator,
	gameTypeValidator,
	playerHueValidator,
} from "./schema";

/** Longer than any real guest id (`guest_` + a UUID); bounds what a caller may send. */
const MAX_GUEST_ID_LENGTH = 64;
const MAX_SUBJECT_LENGTH = 256;
/** Far longer than a Convex page cursor; bounds what a caller may send. */
const MAX_CURSOR_LENGTH = 4096;

/** The seats `save` refreshes: open games are always among a player's latest. */
const OPEN_SEATS_SCANNED = 50;
/** The seats the stats read (designs/profile/APP-1233-data-model.md). */
const STATS_SEATS = 1000;
const RECENT_GAMES = 20;
/** Other players named on a recent game; the rest are a count. */
const RECENT_PLAYERS = 5;
/** Seats the claim moves per call. */
const CLAIM_BATCH = 100;
/** Claimed finished games one call records in `playedGames`. */
const PLAYED_GAMES_PER_CALL = 10;

const avatarChoice = v.object({
	avatar: v.union(avatarMotifValidator, v.null()),
	hue: v.union(playerHueValidator, v.null()),
	/**
	 * The account it answered for, null for a guest: the phone keeps an answer
	 * only for the identity it belongs to, as Convex can lag a Clerk switch.
	 */
	userId: v.union(v.string(), v.null()),
});

function requireGuestId(guestId: string | undefined) {
	if (
		!guestId ||
		guestId.length > MAX_GUEST_ID_LENGTH ||
		!isUnguessableGuestId(guestId)
	) {
		throw gameError("guestIdInvalid");
	}
	return guestId;
}

/** The caller's own avatar: their account's, or for a guest the one of `guestId`. */
export const get = query({
	args: { guestId: v.optional(v.string()) },
	returns: avatarChoice,
	handler: async (ctx, { guestId }) => {
		const userId = await getOptionalUserId(ctx);
		const owner: ProfileOwner | null = userId
			? { userId }
			: guestId && guestId.length <= MAX_GUEST_ID_LENGTH
				? { guestId }
				: null;
		const profile = owner ? await findProfile(ctx, owner) : null;
		return {
			avatar: profile?.avatar ?? null,
			hue: profile?.hue ?? null,
			userId: userId ?? null,
		};
	},
});

/**
 * Saves the caller's avatar and hue, and shows them at once in every game they
 * still sit in. A signed-in caller passes the account they mean
 * (`expectedSubject`); a guest their device's `guestId`. A guest's save the
 * Convex client resends after sign-in is refused (`accountChanged`), so it
 * never overwrites the account's avatar.
 */
export const save = mutation({
	args: {
		avatar: avatarMotifValidator,
		hue: playerHueValidator,
		guestId: v.optional(v.string()),
		expectedSubject: v.optional(v.string()),
	},
	returns: v.null(),
	handler: async (ctx, { avatar, hue, guestId, expectedSubject }) => {
		let owner: ProfileOwner;
		if (expectedSubject !== undefined) {
			owner = {
				userId: await requireExpectedUserId(
					ctx,
					expectedSubject.slice(0, MAX_SUBJECT_LENGTH),
				),
			};
		} else if (await getOptionalUserId(ctx)) {
			throw gameError("accountChanged");
		} else {
			owner = { guestId: requireGuestId(guestId) };
		}
		const now = Date.now();
		const profile = await findProfile(ctx, owner);
		if (profile) {
			await ctx.db.patch(profile._id, { avatar, hue, updatedAt: now });
		} else {
			await ctx.db.insert("playerProfiles", {
				...owner,
				avatar,
				hue,
				updatedAt: now,
			});
		}
		await refreshOpenSeats(ctx, owner, avatar, hue);
		return null;
	},
});

/**
 * Shows the owner's avatar on their seats in games still open; a finished
 * game keeps the avatar it was played with.
 */
async function refreshOpenSeats(
	ctx: MutationCtx,
	owner: ProfileOwner,
	avatar: AvatarMotif,
	hue: PlayerHue,
) {
	const seats =
		"userId" in owner
			? ctx.db
					.query("sessionParticipants")
					.withIndex("by_user", (q) => q.eq("userId", owner.userId))
			: ctx.db
					.query("sessionParticipants")
					.withIndex("by_guest", (q) => q.eq("guestId", owner.guestId));
	for (const seat of await seats.order("desc").take(OPEN_SEATS_SCANNED)) {
		if (seat.avatar === avatar && seat.hue === hue) continue;
		// An old row may carry an account and a guest id: it is the account's.
		if ("guestId" in owner && !isGuestRowOf(seat, owner.guestId)) continue;
		const session = await ctx.db.get(seat.sessionId);
		if (session?.status === "lobby" || session?.status === "active") {
			await ctx.db.patch(seat._id, { avatar, hue });
		}
	}
}

/**
 * Whether the claim leaves a guest's session where it is: an unfinished board
 * the guest started as a daily (`guestDaily`). `sudokuDaily`'s transfer copies
 * it onto the account's board of that date, where only a solve counts
 * (docs/contracts/sudoku-daily.md); claiming the guest's board too would give
 * the account two boards of one day. Once the account holds that date the
 * guest's board stays behind for good. Past the archive with no board of that
 * date, nothing can transfer it, so it moves as an ordinary puzzle.
 */
async function skipsClaim(
	ctx: QueryCtx,
	session: Doc<"gameSessions">,
	userId: string,
	now: number,
) {
	if (session.gameType !== "sudoku" || session.status === "completed") {
		return false;
	}
	const state = await findGameState(ctx, "sudoku", session._id);
	if (!state?.guestDaily || state.status === "completed") return false;
	return (
		(await dailyRow(ctx, userId, state.guestDaily)) !== null ||
		isDailyOffered(state.guestDaily, utcDailyDate(now))
	);
}

/** More than a browser keeps: its days and the boards they moved to. */
const MAX_CLAIM_DAILIES = 500;

/**
 * Marks the boards a browser holds as a guest's dailies, so a board from
 * before `guestDaily` existed is not claimed as an ordinary puzzle. Only this
 * guest's own boards whose givens are that date's daily.
 */
async function markGuestDailies(
	ctx: MutationCtx,
	guestId: string,
	dailies: ReadonlyArray<{ sessionId: string; date: string }>,
) {
	for (const { sessionId, date } of dailies.slice(0, MAX_CLAIM_DAILIES)) {
		const id = ctx.db.normalizeId("gameSessions", sessionId);
		const session = id ? await ctx.db.get(id) : null;
		if (session?.gameType !== "sudoku") continue;
		const seats = await listParticipants(ctx, session._id);
		if (!seats.some((seat) => isGuestRowOf(seat, guestId))) continue;
		const state = await findGameState(ctx, "sudoku", session._id);
		if (!state || state.guestDaily) continue;
		if (dailyPuzzle(date)?.givens !== state.givens) continue;
		await ctx.db.patch(state._id, { guestDaily: date });
	}
}

const bestTime = v.optional(v.number());
const sudokuBestValidator = v.object({
	easy: bestTime,
	medium: bestTime,
	hard: bestTime,
	expert: bestTime,
} satisfies Record<(typeof SUDOKU_DIFFICULTIES)[number], typeof bestTime>);

const overviewValidator = v.union(
	v.null(),
	v.object({
		/** The account it answered for, like `profile.get`'s. */
		userId: v.string(),
		/** The account's first seat, for "Playing since". */
		since: v.union(v.number(), v.null()),
		stats: v.object({
			gamesPlayed: v.number(),
			wins: v.number(),
			playedMost: v.union(gameTypeValidator, v.null()),
			games: v.array(
				v.object({
					gameType: gameTypeValidator,
					played: v.number(),
					won: v.number(),
				}),
			),
			bestSudoku: sudokuBestValidator,
			bestYatzy: v.union(v.number(), v.null()),
			bestStreak: v.number(),
		}),
		recent: v.array(
			v.object({
				sessionId: v.id("gameSessions"),
				gameType: gameTypeValidator,
				/** Which game of a card or dice table it was, such as "mexen". */
				variant: v.union(v.string(), v.null()),
				endedAt: v.number(),
				placement: v.optional(
					v.object({ position: v.number(), count: v.number() }),
				),
				result: v.union(
					v.literal("won"),
					v.literal("lost"),
					v.literal("solved"),
					v.literal("finished"),
					v.literal("hosted"),
				),
				/** A solved Sudoku's time. */
				seconds: v.union(v.number(), v.null()),
				players: v.array(
					v.object({
						/** Null for a computer player, which the client names by `botIndex`. */
						name: v.union(v.string(), v.null()),
						botIndex: v.union(v.number(), v.null()),
						avatar: v.union(avatarMotifValidator, v.null()),
						hue: v.union(playerHueValidator, v.null()),
					}),
				),
				/** Everyone else who played, named or not. */
				otherPlayers: v.number(),
			}),
		),
	}),
);

/** What a finished game of this seat adds to the stats beyond a win. */
async function seatExtras(
	ctx: QueryCtx,
	session: Doc<"gameSessions">,
	lineup: Lineup | null,
	seatIndex: number,
): Promise<Pick<ProfileSeat, "sudoku" | "yatzyScore">> {
	if (session.gameType === "sudoku") {
		const board = await findGameState(ctx, "sudoku", session._id);
		if (board?.status !== "completed") return {};
		// Every solve shows its time; only a classic board's counts towards the
		// best time of its difficulty.
		const classic = (board.variant ?? "classic") === "classic";
		return {
			sudoku: {
				difficulty: classic ? (board.difficulty ?? null) : null,
				seconds: board.elapsedSeconds,
			},
		};
	}
	const table = lineup?.table;
	if (session.gameType === "dice-games" && table?.gameId === "yatzy") {
		if (!table.game) return {};
		const view = viewDiceGame(
			DICE_GAMES.yatzy,
			table.options,
			table.game,
			null,
		);
		return { yatzyScore: view.sheets[seatIndex]?.total ?? null };
	}
	return {};
}

/** A seat in a game's lineup: a participant, or a computer with its `botIndex`. */
type LineupSeat = {
	participantId?: Id<"sessionParticipants">;
	botIndex?: number;
};

/**
 * Who played a game whose state keeps its players: a card or dice table's
 * seats, computers among them; a duel's two seats; Music Timeline's and
 * legacy Bluff Dice's turn order; who played Beat the Clock, also when they
 * left during it; who answered a live quiz. Who joined after the start sits
 * outside it and only watched. `winners` are seat indexes; `decided` says the
 * game had a result, a co-op team's loss too. Null for every other game:
 * there `playedSeat` decides.
 */
type Lineup = {
	clockTeams?: string[][];
	// Only compute standings for the recent rows, after filtering removed seats.
	rank?: (
		id: Id<"sessionParticipants">,
		players: Set<string>,
	) => Placement | null | Promise<Placement | null>;
	seats: LineupSeat[];
	winners: number[];
	decided: boolean;
	/** The card or dice table, for its game and Yatzy totals. */
	table: Doc<"cardGameStates"> | null;
};

async function lineupOf(
	ctx: QueryCtx,
	session: Doc<"gameSessions">,
): Promise<Lineup | null> {
	const ofPlayers = (
		ids: readonly string[],
		won: (id: Id<"sessionParticipants">) => boolean,
		lost = false,
	): Lineup => {
		const seats = [
			...new Set(
				ids.flatMap(
					(id) => ctx.db.normalizeId("sessionParticipants", id) ?? [],
				),
			),
		].map((participantId) => ({ participantId }));
		const winners = seats.flatMap(({ participantId }, index) =>
			won(participantId) ? [index] : [],
		);
		return { seats, winners, decided: winners.length > 0 || lost, table: null };
	};
	const namedWinner = (id: Id<"sessionParticipants">) =>
		Boolean(session.winnerParticipantIds?.includes(id));
	switch (session.gameType) {
		case "card-games":
		case "dice-games": {
			const table = await findGameState(ctx, session.gameType, session._id);
			if (!table) return null;
			const winners = [...(table.game?.winners ?? [])];
			return {
				seats: table.seats,
				rank: (id, kept) => tablePlacement(table, id, kept),
				winners,
				decided: winners.length > 0,
				table,
			};
		}
		case "hitster": {
			const state = await findGameState(ctx, "hitster", session._id);
			if (!state) return null;
			// A co-op team names no winner: its result is the whole team's.
			return state.coopResult
				? ofPlayers(
						state.turnOrder,
						() => state.coopResult === "won",
						state.coopResult === "lost",
					)
				: {
						...ofPlayers(state.turnOrder, namedWinner),
						rank: (id, players) => {
							const rows = state.timelines.flatMap(
								({ participantId, cardIds }) =>
									participantId && players.has(participantId)
										? [{ participantId, cardIds }]
										: [],
							);
							// The deck-empty result compares cards only. Tokens do not break ties.
							return placement(
								rows.map((row) => row.cardIds.length),
								rows.findIndex((row) => row.participantId === id),
							);
						},
					};
		}
		case "backgammon":
		case "chess":
		case "connect-four": {
			const duel = DUELS.find((entry) => entry.gameType === session.gameType);
			const state =
				duel && (await findGameState(ctx, duel.gameType, session._id));
			if (!duel || !state) return null;
			const columns = state as unknown as Record<string, string | undefined>;
			return ofPlayers(
				duel.seats.flatMap((seat) => columns[`${seat}ParticipantId`] ?? []),
				namedWinner,
			);
		}
		case "live-quiz": {
			// Who answered: its host only asks, also when the hosting moved.
			const quiz = await findGameState(ctx, "live-quiz", session._id);
			const { players, winners } = await finishedQuizOutcome(
				ctx,
				session,
				quiz,
			);
			return {
				...ofPlayers(players, (id) => winners.includes(id)),
				rank: async (id, kept) => {
					if (!winners.length) return null;
					let standings = quiz?.standings;
					// Between saving the answering players and saving totals, quizzes
					// only kept the roster. Bound this fallback across the 20 recent rows.
					if (!standings && quiz?.players) {
						const answers = await ctx.db
							.query("liveQuizAnswers")
							.withIndex("by_session", (q) => q.eq("sessionId", session._id))
							.take(501);
						if (answers.length > 500) return null;
						standings = summarizeScores(answers).ranking;
					}
					const rows =
						standings?.filter((row) => kept.has(row.participantId)) ?? [];
					if (rows.length !== kept.size) return null;
					return placement(
						rows.map((row) => row.score),
						rows.findIndex((row) => row.participantId === id),
					);
				},
			};
		}
		case "bluff-dice": {
			const state = await findGameState(ctx, "bluff-dice", session._id);
			return state && ofPlayers(state.turnOrder, namedWinner);
		}
		case "beat-the-clock": {
			const state = await findGameState(ctx, "beat-the-clock", session._id);
			// `played` keeps who left mid-game; a game stored before it was kept
			// has only who was still on a team at the end.
			return (
				state && {
					clockTeams: Array.from({ length: state.teamCount }, (_, team) =>
						teamMembers(state, team).map((member) => member.participantId),
					),
					rank: (id) =>
						placement(
							state.scores,
							state.members.find((member) => member.participantId === id)
								?.team ?? -1,
						),
					...ofPlayers(
						[
							...(state.played ?? []),
							...state.members.map((member) => member.participantId),
						],
						namedWinner,
					),
				}
			);
		}
		default:
			return null;
	}
}

/**
 * Whether a seat played a game without a lineup: `seatPlayed`, not a watcher,
 * and in Signal Words on a team; never when the host removed it during the
 * game.
 */
function playedSeat(
	session: Doc<"gameSessions">,
	seat: Doc<"sessionParticipants">,
) {
	return (
		!removedBefore(seat, session.endedAt) && seatPlayed(session.gameType, seat)
	);
}

/**
 * The seats of the people who played a finished game, computers left out:
 * its roster's people, also for friends' recent players. A card or dice
 * table's joiner who never got a seat only watched.
 */
export async function playedSeats(
	ctx: QueryCtx,
	session: Doc<"gameSessions">,
): Promise<Doc<"sessionParticipants">[]> {
	const lineup = await lineupOf(ctx, session);
	const participants = await listParticipants(ctx, session._id);
	if (!lineup) {
		return participants.filter((participant) =>
			playedSeat(session, participant),
		);
	}
	const seated = new Set(
		lineup.seats.flatMap((seat) => seat.participantId ?? []),
	);
	return participants.filter(
		(participant) =>
			seated.has(participant._id) &&
			!removedBefore(participant, session.endedAt),
	);
}

type RosterPlayer = {
	participantId: Id<"sessionParticipants"> | null;
	/** Null for a computer player, which the client names by `botIndex`. */
	name: string | null;
	botIndex: number | null;
	avatar: AvatarMotif | null;
	hue: PlayerHue | null;
	won: boolean;
};

/** Everyone who played a game, computers included, in seat order. */
async function rosterOf(
	ctx: QueryCtx,
	session: Doc<"gameSessions">,
	lineup: Lineup | null,
): Promise<RosterPlayer[]> {
	const asPlayer = (
		participant: Doc<"sessionParticipants">,
		won: boolean,
	): RosterPlayer => ({
		participantId: participant._id,
		name: participant.displayName,
		botIndex: null,
		avatar: participant.avatar ?? null,
		hue: participant.hue ?? null,
		won,
	});
	if (!lineup) {
		const players: RosterPlayer[] = [];
		for (const participant of await listParticipants(ctx, session._id)) {
			if (playedSeat(session, participant)) {
				players.push(
					asPlayer(
						participant,
						Boolean(session.winnerParticipantIds?.includes(participant._id)),
					),
				);
			}
		}
		return players;
	}
	// One read for every seat, however big the room.
	const participants = new Map(
		(await listParticipants(ctx, session._id)).map((row) => [row._id, row]),
	);
	const players: RosterPlayer[] = [];
	for (const [index, seat] of lineup.seats.entries()) {
		const won = lineup.winners.includes(index);
		if (!seat.participantId) {
			players.push({
				participantId: null,
				name: null,
				botIndex: seat.botIndex ?? null,
				avatar: null,
				hue: null,
				won,
			});
			continue;
		}
		const participant = participants.get(seat.participantId);
		// Removed during the game: off it, as from their own stats.
		if (participant && !removedBefore(participant, session.endedAt)) {
			players.push(asPlayer(participant, won));
		}
	}
	return players;
}

const rosterPlayerValidator = v.object({
	participantId: v.union(v.id("sessionParticipants"), v.null()),
	name: v.union(v.string(), v.null()),
	botIndex: v.union(v.number(), v.null()),
	avatar: v.union(avatarMotifValidator, v.null()),
	hue: v.union(playerHueValidator, v.null()),
	won: v.boolean(),
});

/**
 * Who played a finished game and who won it, computers included, for its
 * results page. Null for a session that does not exist or is still on.
 * Deliberately public, as every game's own bundle: whoever holds the session
 * id sees its names, avatars and winners, nothing of anyone's account.
 */
async function resultDetailsOf(ctx: QueryCtx, sessionId: Id<"gameSessions">) {
	const session = await ctx.db.get(sessionId);
	if (session?.status !== "completed") return null;
	const lineup = await lineupOf(ctx, session);
	const players = await rosterOf(ctx, session, lineup);
	// Only expose team membership for people still visible in the roster.
	const visible = new Set<string | null>(
		players.map((player) => player.participantId),
	);
	return {
		clockTeams: lineup?.clockTeams?.map((ids) =>
			ids.filter((id) => visible.has(id)),
		),
		variant: lineup?.table?.gameId ?? null,
		players,
	};
}

export const resultDetails = query({
	args: { sessionId: v.id("gameSessions") },
	returns: v.union(
		v.null(),
		v.object({
			clockTeams: v.optional(v.array(v.array(v.string()))),
			variant: v.union(v.string(), v.null()),
			players: v.array(rosterPlayerValidator),
		}),
	),
	handler: (ctx, { sessionId }) => resultDetailsOf(ctx, sessionId),
});

// Installed phone builds consume the roster as an array.
export const results = query({
	args: { sessionId: v.id("gameSessions") },
	returns: v.union(v.null(), v.array(rosterPlayerValidator)),
	handler: async (ctx, { sessionId }) =>
		(await resultDetailsOf(ctx, sessionId))?.players ?? null,
});

/**
 * The account's stats and its 20 latest finished games, from its latest
 * 1,000 seats. Watchers, seats the host removed and who joined a game after
 * its start are left out. A live quiz the account hosted is a recent game (it
 * opens the report) but not a game played. A guest gets null: the profile
 * asks them to sign in.
 */
export const overview = query({
	args: {},
	returns: overviewValidator,
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return null;
		const seats = await ctx.db
			.query("sessionParticipants")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.order("desc")
			.take(STATS_SEATS);
		const first = await ctx.db
			.query("sessionParticipants")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.first();
		const played: Array<{
			session: Doc<"gameSessions">;
			seat: Doc<"sessionParticipants">;
			lineup: Lineup | null;
			/** The seat's place in the lineup; -1 without one. */
			seatIndex: number;
			/** The live quiz's host: in recent games for its report, not in stats. */
			hosted: boolean;
		}> = [];
		for (const seat of seats) {
			const session = await ctx.db.get(seat.sessionId);
			// Only a finished game has a result; one still on reads no state.
			if (session?.status !== "completed") continue;
			if (removedBefore(seat, session.endedAt)) continue;
			const lineup = await lineupOf(ctx, session);
			const seatIndex =
				lineup?.seats.findIndex((entry) => entry.participantId === seat._id) ??
				-1;
			// A lineup says who played, also for a seat whose role it outlived.
			const playedIt = lineup ? seatIndex >= 0 : playedSeat(session, seat);
			const hosted =
				!playedIt && session.gameType === "live-quiz" && seat.role === "host";
			if (playedIt || hosted) {
				played.push({ session, seat, lineup, seatIndex, hosted });
			}
		}
		// Newest finish first, not newest seat: a long game joined early and
		// finished last is the latest one, and breaks a "played most" tie.
		const finishedAt = ({ session }: { session: Doc<"gameSessions"> }) =>
			session.endedAt ?? session._creationTime;
		played.sort((a, b) => finishedAt(b) - finishedAt(a));
		const rows: ProfileSeat[] = [];
		const recent: Array<{
			session: Doc<"gameSessions">;
			seat: Doc<"sessionParticipants">;
			lineup: Lineup | null;
			won: boolean;
			hosted: boolean;
			seconds: number | null;
		}> = [];
		for (const { session, seat, lineup, seatIndex, hosted } of played) {
			const won = lineup
				? lineup.winners.includes(seatIndex)
				: Boolean(session.winnerParticipantIds?.includes(seat._id));
			const extras = hosted
				? {}
				: await seatExtras(ctx, session, lineup, seatIndex);
			if (!hosted) {
				rows.push({
					gameType: session.gameType,
					status: session.status,
					won,
					...extras,
				});
			}
			if (recent.length < RECENT_GAMES) {
				recent.push({
					session,
					seat,
					lineup,
					won,
					hosted,
					seconds: extras.sudoku?.seconds ?? null,
				});
			}
		}
		const best = await ctx.db
			.query("sudokuDailyResults")
			.withIndex("by_user_streak", (q) => q.eq("userId", userId))
			.order("desc")
			.first();
		return {
			userId,
			since: first?._creationTime ?? null,
			stats: buildProfileStats(rows, best?.streak ?? 0),
			recent: await Promise.all(
				recent.map(async ({ session, seat, lineup, won, hosted, seconds }) => {
					const roster = await rosterOf(ctx, session, lineup);
					const kept = new Set<string>(
						roster.flatMap((player) => player.participantId ?? []),
					);
					const place =
						hosted || roster.length < 3
							? null
							: await lineup?.rank?.(seat._id, kept);
					const others = roster
						.filter((player) => player.participantId !== seat._id)
						.map(({ name, botIndex, avatar, hue }) => ({
							name,
							botIndex,
							avatar,
							hue,
						}));
					return {
						sessionId: session._id,
						gameType: session.gameType,
						variant: lineup?.table?.gameId ?? null,
						...(place ? { placement: place } : {}),
						endedAt: finishedAt({ session }),
						result: hosted
							? ("hosted" as const)
							: resultOf(session, won, seconds, lineup),
						seconds,
						players: others.slice(0, RECENT_PLAYERS),
						otherPlayers: others.length,
					};
				}),
			),
		};
	},
});

function resultOf(
	session: Doc<"gameSessions">,
	won: boolean,
	seconds: number | null,
	lineup: Lineup | null,
): "won" | "lost" | "solved" | "finished" {
	if (session.gameType === "sudoku")
		return seconds === null ? "finished" : "solved";
	if (won) return "won";
	// A solo game, a draw or a co-op one never decided names no winner:
	// nobody lost it.
	const decided = lineup
		? lineup.decided
		: (session.winnerParticipantIds?.length ?? 0) > 0;
	return decided ? "lost" : "finished";
}

/**
 * Gives the account every seat this device played as a guest, so its games,
 * boards and stats follow the player into the account; then the guest's avatar,
 * when the account has none yet, and the account's avatar on its open seats. A
 * seat in a game the account already sits in stays the guest's, so nothing
 * counts twice, though the account takes over hosting an open room from it;
 * so does an unfinished daily Sudoku board, which
 * `sudokuDaily` moves. One page per call: the client repeats with the
 * returned cursor until `done`. Safe to repeat.
 */
export const claimGuest = mutation({
	args: {
		expectedSubject: v.string(),
		guestId: v.string(),
		cursor: v.union(v.string(), v.null()),
		// The daily boards the browser holds for this guest, sent with the
		// first page: older ones have no `guestDaily` of their own.
		dailies: v.optional(
			v.array(v.object({ sessionId: v.string(), date: v.string() })),
		),
	},
	returns: v.object({
		claimed: v.number(),
		cursor: v.string(),
		done: v.boolean(),
	}),
	handler: async (ctx, { expectedSubject, cursor, dailies, ...args }) => {
		const userId = await requireExpectedUserId(
			ctx,
			expectedSubject.slice(0, MAX_SUBJECT_LENGTH),
		);
		const guestId = requireGuestId(args.guestId);
		if (cursor !== null && cursor.length > MAX_CURSOR_LENGTH) {
			throw gameError("guestClaimCursorInvalid");
		}
		const now = Date.now();
		if (cursor === null && dailies) {
			await markGuestDailies(ctx, guestId, dailies);
		}
		const page = await ctx.db
			.query("sessionParticipants")
			.withIndex("by_guest", (q) => q.eq("guestId", guestId))
			.paginate({ cursor, numItems: CLAIM_BATCH });
		// The account's avatar wins; without one, the guest's comes along.
		const guestProfile = await findProfile(ctx, { guestId });
		const accountProfile = await findProfile(ctx, { userId });
		const winner = accountProfile?.avatar ? accountProfile : guestProfile;
		let claimed = 0;
		const finished: Id<"gameSessions">[] = [];
		for (const seat of page.page) {
			if (seat.userId) continue;
			const session = await ctx.db.get(seat.sessionId);
			if (!session || (await skipsClaim(ctx, session, userId, now))) continue;
			const seated = await ctx.db
				.query("sessionParticipants")
				.withIndex("by_session_user", (q) =>
					q.eq("sessionId", seat.sessionId).eq("userId", userId),
				)
				.first();
			const open = session.status === "lobby" || session.status === "active";
			if (seated) {
				// The account already plays here: it takes over hosting, so the
				// room stops being a guest's room (APP-2218). The guest seat
				// keeps playing, with its team and progress.
				if (
					open &&
					session.hostParticipantId === seat._id &&
					!seated.kickedAt
				) {
					await moveHost(ctx, session, seat, seated);
				}
				continue;
			}
			await ctx.db.patch(seat._id, {
				userId,
				guestId: undefined,
				...(open && winner?.avatar && winner.hue
					? { avatar: winner.avatar, hue: winner.hue }
					: {}),
			});
			// Also when hosting was handed to the guest: the account hosts now.
			if (session.hostParticipantId === seat._id) {
				await ctx.db.patch(session._id, { hostUserId: userId });
			}
			// The finished game now has this account among its players.
			if (session.status === "completed") finished.push(session._id);
			claimed += 1;
		}
		// The first few at once, so Play again right after signing in cannot
		// reopen them first; the rest in scheduled calls.
		for (const sessionId of finished.slice(0, PLAYED_GAMES_PER_CALL))
			await recordPlayedGame(ctx, sessionId);
		for (
			let i = PLAYED_GAMES_PER_CALL;
			i < finished.length;
			i += PLAYED_GAMES_PER_CALL
		) {
			await ctx.scheduler.runAfter(0, internal.profile.recordClaimedGames, {
				sessionIds: finished.slice(i, i + PLAYED_GAMES_PER_CALL),
			});
		}
		if (page.isDone) {
			const guest = guestProfile;
			let account = accountProfile;
			if (guest) {
				if (!account) {
					const id = await ctx.db.insert("playerProfiles", {
						userId,
						avatar: guest.avatar,
						hue: guest.hue,
						updatedAt: now,
					});
					account = await ctx.db.get(id);
				} else if (account.avatar === undefined && account.hue === undefined) {
					await ctx.db.patch(account._id, {
						avatar: guest.avatar,
						hue: guest.hue,
						updatedAt: now,
					});
					account = await ctx.db.get(account._id);
				}
				await ctx.db.delete(guest._id);
			}
			// The account's recent open seats get the avatar that won too; the
			// claimed seats got it above.
			if (account?.avatar && account.hue) {
				await refreshOpenSeats(ctx, { userId }, account.avatar, account.hue);
			}
		}
		return { claimed, cursor: page.continueCursor, done: page.isDone };
	},
});

/** Records finished games a guest's claimed seats played (`claimGuest`). */
export const recordClaimedGames = internalMutation({
	args: { sessionIds: v.array(v.id("gameSessions")) },
	returns: v.null(),
	handler: async (ctx, { sessionIds }) => {
		for (const sessionId of sessionIds) await recordPlayedGame(ctx, sessionId);
		return null;
	},
});
