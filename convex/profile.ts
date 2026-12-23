/**
 * A player's profile (APP-1233): avatar and hue for accounts and guests, the
 * account's stats and recent games, and the claim that gives an account the
 * seats it played as a guest. designs/profile/APP-1233-data-model.md.
 */

import type { AvatarMotif, PlayerHue } from "@arcadeclub/core/avatars";
import { DICE_GAMES, viewDiceGame } from "@arcadeclub/core/dice/engine";
import {
	buildProfileStats,
	type ProfileSeat,
} from "@arcadeclub/core/profile-stats";
import { isUnguessableGuestId, seatPlayed } from "@arcadeclub/core/sessions";
import type { SUDOKU_DIFFICULTIES } from "@arcadeclub/core/sudoku";
import {
	dailyPuzzle,
	isDailyOffered,
	utcDailyDate,
} from "@arcadeclub/core/sudoku-daily";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
	type MutationCtx,
	mutation,
	type QueryCtx,
	query,
} from "./_generated/server";
import { getOptionalUserId, requireExpectedUserId } from "./lib/auth";
import { gameError } from "./lib/errors";
import {
	findGameState,
	isGuestRowOf,
	listParticipants,
} from "./lib/gameSession";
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

const avatarChoice = v.object({
	avatar: v.union(avatarMotifValidator, v.null()),
	hue: v.union(playerHueValidator, v.null()),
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
		return { avatar: profile?.avatar ?? null, hue: profile?.hue ?? null };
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
	seat: Doc<"sessionParticipants">,
): Promise<Pick<ProfileSeat, "sudoku" | "yatzyScore">> {
	if (session.status !== "completed") return {};
	if (session.gameType === "sudoku") {
		const board = await findGameState(ctx, "sudoku", session._id);
		// Only a classic board's time compares with another of its difficulty.
		if (
			board?.status !== "completed" ||
			(board.variant ?? "classic") !== "classic"
		) {
			return {};
		}
		return {
			sudoku: {
				difficulty: board.difficulty ?? null,
				seconds: board.elapsedSeconds,
			},
		};
	}
	if (session.gameType === "dice-games") {
		const table = await findGameState(ctx, "dice-games", session._id);
		if (table?.gameId !== "yatzy" || !table.game) return {};
		const seatIndex = table.seats.findIndex(
			(entry) => entry.participantId === seat._id,
		);
		if (seatIndex < 0) return {};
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

/**
 * The account's stats and its 20 latest finished games, from its latest
 * 1,000 seats. Watchers, seats the host removed and who joined a card or dice
 * table without a seat are left out. A live quiz the account hosted is a
 * recent game (it opens the report) but not a game played. A guest gets
 * null: the profile asks them to sign in.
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
			table: TableState | null;
			/** The live quiz's host: in recent games for its report, not in stats. */
			hosted: boolean;
		}> = [];
		for (const seat of seats) {
			if (seat.role === "watcher" || seat.kickedAt) continue;
			const session = await ctx.db.get(seat.sessionId);
			if (!session) continue;
			const table = await tableOf(ctx, session);
			// Who joined a table after the deal watched it: only a seat plays.
			if (
				table &&
				!table.seats.some((entry) => entry.participantId === seat._id)
			) {
				continue;
			}
			const hosted = !seatPlayed(session.gameType, seat);
			played.push({ session, seat, table, hosted });
		}
		// Newest finish first, not newest seat: a long game joined early and
		// finished last is the latest one, and breaks a "played most" tie.
		const finishedAt = ({ session }: { session: Doc<"gameSessions"> }) =>
			session.status === "completed"
				? (session.endedAt ?? session._creationTime)
				: Number.POSITIVE_INFINITY;
		played.sort((a, b) => finishedAt(b) - finishedAt(a));
		const rows: ProfileSeat[] = [];
		const recent: Array<{
			session: Doc<"gameSessions">;
			seat: Doc<"sessionParticipants">;
			table: TableState | null;
			won: boolean;
			hosted: boolean;
			seconds: number | null;
		}> = [];
		for (const { session, seat, table, hosted } of played) {
			const won = Boolean(session.winnerParticipantIds?.includes(seat._id));
			const extras = hosted ? {} : await seatExtras(ctx, session, seat);
			if (!hosted) {
				rows.push({
					gameType: session.gameType,
					status: session.status,
					won,
					...extras,
				});
			}
			if (session.status === "completed" && recent.length < RECENT_GAMES) {
				recent.push({
					session,
					seat,
					table,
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
			since: first?._creationTime ?? null,
			stats: buildProfileStats(rows, best?.streak ?? 0),
			recent: await Promise.all(
				recent.map(async ({ session, seat, table, won, hosted, seconds }) => {
					const others = table
						? await tablePlayers(ctx, table, seat)
						: await sessionPlayers(ctx, session, seat);
					return {
						sessionId: session._id,
						gameType: session.gameType,
						variant: table?.gameId ?? null,
						endedAt: session.endedAt ?? session._creationTime,
						result: hosted
							? ("hosted" as const)
							: resultOf(session, won, seconds, table),
						seconds,
						players: others.slice(0, RECENT_PLAYERS),
						otherPlayers: others.length,
					};
				}),
			),
		};
	},
});

type RecentPlayer = {
	name: string | null;
	botIndex: number | null;
	avatar: AvatarMotif | null;
	hue: PlayerHue | null;
};

/**
 * A card or dice table: it seats the computer outside `sessionParticipants`
 * and keeps its winners as seats, so a bot's win is only on the table.
 */
type TableState = {
	gameId: string;
	seats: Array<{
		participantId?: Id<"sessionParticipants">;
		botIndex?: number;
	}>;
	game?: { winners: readonly number[] };
};

async function tableOf(
	ctx: QueryCtx,
	session: Doc<"gameSessions">,
): Promise<TableState | null> {
	if (session.gameType === "card-games")
		return findGameState(ctx, "card-games", session._id);
	if (session.gameType === "dice-games")
		return findGameState(ctx, "dice-games", session._id);
	return null;
}

async function tablePlayers(
	ctx: QueryCtx,
	table: TableState,
	seat: Doc<"sessionParticipants">,
): Promise<RecentPlayer[]> {
	const players: RecentPlayer[] = [];
	for (const entry of table.seats) {
		if (entry.participantId === seat._id) continue;
		if (!entry.participantId) {
			players.push({
				name: null,
				botIndex: entry.botIndex ?? null,
				avatar: null,
				hue: null,
			});
			continue;
		}
		const other = await ctx.db.get(entry.participantId);
		if (!other) continue;
		players.push(asRecentPlayer(other));
	}
	return players;
}

async function sessionPlayers(
	ctx: QueryCtx,
	session: Doc<"gameSessions">,
	seat: Doc<"sessionParticipants">,
): Promise<RecentPlayer[]> {
	return (await listParticipants(ctx, session._id))
		.filter(
			(other) => other._id !== seat._id && seatPlayed(session.gameType, other),
		)
		.map(asRecentPlayer);
}

function asRecentPlayer(other: Doc<"sessionParticipants">): RecentPlayer {
	return {
		name: other.displayName,
		botIndex: null,
		avatar: other.avatar ?? null,
		hue: other.hue ?? null,
	};
}

function resultOf(
	session: Doc<"gameSessions">,
	won: boolean,
	seconds: number | null,
	table: TableState | null,
): "won" | "lost" | "solved" | "finished" {
	if (session.gameType === "sudoku")
		return seconds === null ? "finished" : "solved";
	if (won) return "won";
	// A co-op game or a solo one names no winner: nobody lost it.
	const winners = table
		? (table.game?.winners.length ?? 0)
		: (session.winnerParticipantIds?.length ?? 0);
	return winners > 0 ? "lost" : "finished";
}

/**
 * Gives the account every seat this device played as a guest, so its games,
 * boards and stats follow the player into the account; then the guest's avatar,
 * when the account has none yet, and the account's avatar on its open seats. A
 * seat in a game the account already sits in stays the guest's, so nothing
 * counts twice, and so does an unfinished daily Sudoku board, which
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
		for (const seat of page.page) {
			if (seat.userId) continue;
			const session = await ctx.db.get(seat.sessionId);
			if (!session || (await skipsClaim(ctx, session, userId, now))) continue;
			const seated = await listParticipants(ctx, seat.sessionId);
			if (seated.some((other) => other.userId === userId)) continue;
			const open = session.status === "lobby" || session.status === "active";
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
			claimed += 1;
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
