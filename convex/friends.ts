/**
 * Friends (APP-1233 part 2), for signed-in players only. A 6-character code
 * is the only way to connect: there is no search and no public profile. Every
 * rule about who sees whom is enforced here, never in a client.
 * designs/profile/APP-1233-data-model.md.
 */

import { duelTurn, occupant, type SeatColumns } from "@arcadeclub/core/duel";
import {
	FRIEND_CODE_TRIES_PER_HOUR,
	friendLinkCode,
	INVITES_PER_HOUR,
	isFriendCode,
	makeFriendCode,
	normalizeFriendCode,
	PHONE_TURN_GAME_TYPES,
	RECENT_PLAYERS_LIMIT,
	TURN_GAME_TYPES,
	type TurnGameType,
} from "@arcadeclub/core/friends";
import { GAMES_WITH_HEARTBEAT } from "@arcadeclub/core/presence";
import { PUSH_TURN_GAME_TYPES } from "@arcadeclub/core/push";
import {
	MAX_PLAYER_NAME_LENGTH,
	trimToLength,
} from "@arcadeclub/core/sessions";
import {
	paginationOptsValidator,
	paginationResultValidator,
} from "convex/server";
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
import { RATE_WINDOW_MS } from "./lib/accountDeletion";
import { getOptionalUserId, requireUserId } from "./lib/auth";
import { DUELS } from "./lib/duel";
import { gameError } from "./lib/errors";
import { findGameState } from "./lib/gameSession";
import { findProfile } from "./lib/profiles";
import { notifyFriendRequest, notifyInvite, turnSeats } from "./lib/push";
import {
	deleteRoomInvites as deleteInvitesOf,
	INVITE_RETENTION_MS,
	INVITES_DELETED_PER_CALL,
} from "./lib/roomInvites";
import { dailyRow } from "./lib/sudokuDaily";
import { occupiedSeatIndex, TABLE_ENGINES } from "./lib/tableSeats";
import { literals } from "./lib/validators";
import { playedSeats } from "./profile";
import {
	avatarMotifValidator,
	gameTypeValidator,
	playerHueValidator,
} from "./schema";

type ReadCtx = QueryCtx | MutationCtx;
type PlayerId = Id<"playerProfiles">;
type ParticipantId = Id<"sessionParticipants">;

const HOUR = RATE_WINDOW_MS;
const DAY = 24 * HOUR;
/**
 * More friends than anyone keeps; bounds every list read, so a request or
 * accept that would pass it is refused (`full`, `friendListFull`).
 */
const MAX_FRIENDS = 200;
/** The latest seats a friend's live room is looked for in. */
const LIVE_SEATS = 10;
/**
 * The latest seats the caller's turns are looked for in: enough that a long
 * card game outlasts many quick games played beside it.
 */
const TURN_SEATS = 50;
/**
 * The latest finished games with other accounts recent players are looked
 * for in (`playedGames`): solo games are not among them.
 */
const RECENT_GAMES = 100;
/** Seats `recentPeople` reads at most across those games. */
const RECENT_SEAT_READS = 1000;
/** The caller's latest seats `addFromSeats` looks in, as before `playedGames`. */
const LEGACY_RECENT_SEATS = 300;
/**
 * Open invites shown to their recipient, from at most `INVITES_READ` of
 * theirs. Ending a room deletes its invites, so the read skips only invites
 * to locked rooms, rooms the recipient sits in and blocked hosts.
 */
const INVITES_SHOWN = 20;
const INVITES_READ = 200;
/** Blocked players on one page of the blocked list. */
const MAX_BLOCKS_PAGE = 50;
/** Invites between two players a block deletes in one go. */
const MAX_INVITES_DROPPED = 100;
/** Bounds what a caller may send. */
const MAX_CODE_INPUT = 32;
const MAX_ID_INPUT = 64;
/** Seats read per hosted lobby for the tab's count: one other player is enough. */
const MAX_ROOM_SEATS_READ = 60;
const MAX_DATE_LENGTH = 10;

const person = {
	name: v.string(),
	avatar: v.union(avatarMotifValidator, v.null()),
	hue: v.union(playerHueValidator, v.null()),
};

const liveRoom = v.object({
	gameType: gameTypeValidator,
	variant: v.union(v.string(), v.null()),
	// Only for a lobby that still takes players: a room's code, or a
	// two-seat game's share link while its second seat is open.
	joinCode: v.union(v.string(), v.null()),
	shareToken: v.union(v.string(), v.null()),
	lastSeen: v.number(),
});

/** A game the caller shares with a friend and that waits on the caller to move. */
const yourTurn = v.object({
	sessionId: v.id("gameSessions"),
	gameType: literals(TURN_GAME_TYPES),
	/** The card or dice game at a table; none for a two-seat game. */
	variant: v.union(v.string(), v.null()),
});

/** A friend as `list` gives them; what is live about them is `live`. */
const friendRow = v.object({ playerId: v.id("playerProfiles"), ...person });

/** `overview`'s friend: the row with what is live about them. */
const legacyFriendRow = v.object({
	playerId: v.id("playerProfiles"),
	...person,
	room: v.union(liveRoom, v.null()),
	yourTurn: v.union(yourTurn, v.null()),
});

const requestRow = v.object({ playerId: v.id("playerProfiles"), ...person });

// ---------------------------------------------------------------------------
// Reading people

async function profileOfUser(ctx: ReadCtx, userId: string) {
	return await findProfile(ctx, { userId });
}

/** The name a player's friends see: the one their client last sent, else their latest seat's. */
async function nameOf(
	ctx: ReadCtx,
	userId: string,
	profile: Doc<"playerProfiles"> | null,
) {
	if (profile?.displayName) return profile.displayName;
	const seat = await ctx.db
		.query("sessionParticipants")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.order("desc")
		.first();
	return seat?.displayName ?? "?";
}

async function personOf(ctx: ReadCtx, userId: string) {
	const profile = await profileOfUser(ctx, userId);
	return {
		profile,
		name: await nameOf(ctx, userId, profile),
		avatar: profile?.avatar ?? null,
		hue: profile?.hue ?? null,
	};
}

/** Whether either of two accounts blocked the other. */
async function blockedEitherWay(ctx: ReadCtx, a: string, b: string) {
	for (const [userId, blockedUserId] of [
		[a, b],
		[b, a],
	]) {
		const row = await ctx.db
			.query("blocks")
			.withIndex("by_pair", (q) =>
				q.eq("userId", userId).eq("blockedUserId", blockedUserId),
			)
			.first();
		if (row) return true;
	}
	return false;
}

async function linkOf(ctx: ReadCtx, userId: string, otherUserId: string) {
	return await ctx.db
		.query("friendLinks")
		.withIndex("by_pair", (q) =>
			q.eq("userId", userId).eq("otherUserId", otherUserId),
		)
		.first();
}

async function linksOf(
	ctx: ReadCtx,
	userId: string,
	state: Doc<"friendLinks">["state"],
) {
	return await ctx.db
		.query("friendLinks")
		.withIndex("by_user_state", (q) =>
			q.eq("userId", userId).eq("state", state),
		)
		.take(MAX_FRIENDS);
}

/** The account's seat in a session, kicked or not, or null. */
async function seatIn(
	ctx: ReadCtx,
	sessionId: Id<"gameSessions">,
	userId: string,
) {
	return await ctx.db
		.query("sessionParticipants")
		.withIndex("by_session_user", (q) =>
			q.eq("sessionId", sessionId).eq("userId", userId),
		)
		.first();
}

/** Whether a list already holds `MAX_FRIENDS`, so one more would not show. */
async function listFull(
	ctx: ReadCtx,
	userId: string,
	state: Doc<"friendLinks">["state"],
) {
	return (await linksOf(ctx, userId, state)).length >= MAX_FRIENDS;
}

/** Makes two accounts friends and returns true, or false when either list is full. */
async function befriend(
	ctx: MutationCtx,
	userId: string,
	otherUserId: string,
	now: number,
) {
	if (
		(await listFull(ctx, userId, "friends")) ||
		(await listFull(ctx, otherUserId, "friends"))
	) {
		return false;
	}
	await setLink(ctx, userId, otherUserId, "friends", now);
	await setLink(ctx, otherUserId, userId, "friends", now);
	return true;
}

/** The account behind a player id, or null for a guest's or a missing profile. */
async function userOfPlayer(ctx: ReadCtx, playerId: PlayerId) {
	const profile = await ctx.db.get(playerId);
	return profile?.userId ?? null;
}

async function tableVariant(ctx: ReadCtx, session: Doc<"gameSessions">) {
	if (session.gameType !== "card-games" && session.gameType !== "dice-games")
		return null;
	const table = await findGameState(ctx, session.gameType, session._id);
	return table?.gameId ?? null;
}

/** Whether a two-seat game still has a seat for its share link to fill. */
async function duelSeatFree(ctx: ReadCtx, session: Doc<"gameSessions">) {
	const duel = DUELS.find(
		(candidate) => candidate.gameType === session.gameType,
	);
	if (!duel) return false;
	const state = await findGameState(ctx, duel.gameType, session._id);
	if (!state) return false;
	const row = state as unknown as SeatColumns<string, ParticipantId>;
	return duel.seats.some((seat) => !occupant<string, ParticipantId>(row, seat));
}

/**
 * A friend's open room, from their latest seats: the lobby or game they
 * still sit in and were last seen at. The client decides from `lastSeen`
 * whether they are there, so only games that keep `lastSeen` fresh count
 * (`GAMES_WITH_HEARTBEAT`).
 */
async function liveRoomOf(ctx: ReadCtx, userId: string) {
	const seats = await ctx.db
		.query("sessionParticipants")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.order("desc")
		.take(LIVE_SEATS);
	let room = null;
	for (const seat of seats) {
		if (seat.kickedAt || (room && room.lastSeen >= seat.lastSeen)) continue;
		const session = await ctx.db.get(seat.sessionId);
		if (
			!session ||
			(session.status !== "lobby" && session.status !== "active") ||
			!GAMES_WITH_HEARTBEAT.has(session.gameType)
		)
			continue;
		const open = session.status === "lobby" && !session.locked;
		room = {
			session,
			joinCode: open ? (session.joinCode ?? null) : null,
			shareToken:
				open && session.shareToken && (await duelSeatFree(ctx, session))
					? session.shareToken
					: null,
			lastSeen: seat.lastSeen,
		};
	}
	if (!room) return null;
	const { session, ...presence } = room;
	return {
		...presence,
		gameType: session.gameType,
		variant: await tableVariant(ctx, session),
	};
}

/**
 * The games, from the caller's latest seats, that wait on the caller to move,
 * each with the accounts playing it: a table (`TableEngine.waitingOn`) or a
 * two-seat game (`duelTurn`). Games without turns never wait on anyone. A
 * table seat on autopilot is left out, since the computer moves for it.
 */
async function gamesWaitingOn(ctx: ReadCtx, userId: string) {
	const seats = await ctx.db
		.query("sessionParticipants")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.order("desc")
		.take(TURN_SEATS);
	const games = [];
	for (const seat of seats) {
		if (seat.kickedAt) continue;
		const session = await ctx.db.get(seat.sessionId);
		if (session?.status !== "active") continue;
		const waiting = await waitingOnSeat(ctx, session, seat._id);
		if (!waiting) continue;
		const players = new Set<string>();
		for (const id of waiting.participants) {
			const participant = await ctx.db.get(id);
			if (participant?.userId && !participant.kickedAt)
				players.add(participant.userId);
		}
		games.push({
			turn: {
				sessionId: session._id,
				gameType: waiting.gameType,
				variant: waiting.variant,
			},
			players,
		});
	}
	return games;
}

/**
 * The game shared with this friend that waits on the caller, the newest
 * first, one the phone offers too ahead of a web-only one.
 */
function turnWith(
	games: Awaited<ReturnType<typeof gamesWaitingOn>>,
	friendUserId: string,
) {
	const shared = games.filter(({ players }) => players.has(friendUserId));
	return (
		(
			shared.find(({ turn }) => PHONE_TURN_GAME_TYPES.has(turn.gameType)) ??
			shared[0]
		)?.turn ?? null
	);
}

/**
 * The game in this session, when it waits on this seat to move, with the
 * participants seated at it; null otherwise.
 */
async function waitingOnSeat(
	ctx: ReadCtx,
	session: Doc<"gameSessions">,
	participantId: ParticipantId,
): Promise<{
	gameType: TurnGameType;
	variant: string | null;
	participants: ParticipantId[];
} | null> {
	const { gameType } = session;
	if (gameType === "card-games" || gameType === "dice-games") {
		const table = await findGameState(ctx, gameType, session._id);
		if (table?.status !== "playing" || !table.game) return null;
		const index = occupiedSeatIndex(table, participantId);
		if (index < 0 || table.seats[index].autopilot) return null;
		if (!TABLE_ENGINES[gameType].waitingOn(table.game).includes(index))
			return null;
		return {
			gameType,
			variant: table.gameId,
			participants: table.seats.flatMap((other) =>
				other.participantId ? [other.participantId] : [],
			),
		};
	}
	const duel = DUELS.find((candidate) => candidate.gameType === gameType);
	if (!duel) return null;
	const state = await findGameState(ctx, duel.gameType, session._id);
	if (!state) return null;
	const seats: readonly [string, string] = duel.seats;
	const row = state as unknown as SeatColumns<string, ParticipantId> & {
		phase: string;
		activeColor: string;
	};
	if (!duelTurn(seats, row, participantId).ok) return null;
	return {
		gameType: duel.gameType,
		variant: null,
		participants: seats.flatMap((color) => {
			const id = occupant<string, ParticipantId>(row, color);
			return id ? [id] : [];
		}),
	};
}

// ---------------------------------------------------------------------------
// Writing the caller's own profile

/** The caller's account profile, made if missing, with the name their client sent. */
async function ownProfile(
	ctx: MutationCtx,
	userId: string,
	displayName: string,
) {
	const name = trimToLength(displayName.trim(), MAX_PLAYER_NAME_LENGTH);
	const profile = await profileOfUser(ctx, userId);
	if (!profile) {
		const id = await ctx.db.insert("playerProfiles", {
			userId,
			updatedAt: Date.now(),
			...(name ? { displayName: name } : {}),
		});
		return (await ctx.db.get(id)) as Doc<"playerProfiles">;
	}
	if (name && profile.displayName !== name) {
		await ctx.db.patch(profile._id, { displayName: name });
	}
	return profile;
}

/**
 * Spends one of the caller's tries in a rate-limit log, or throws `error`
 * when `limit` were spent in the last hour. Prunes the caller's rows older
 * than a day.
 */
async function spendTry(
	ctx: MutationCtx,
	table: "friendCodeTries" | "inviteSends",
	userId: string,
	limit: number,
	error: "friendCodeTooMany" | "inviteTooMany",
	now: number,
) {
	const recent = await ctx.db
		.query(table)
		.withIndex("by_user_at", (q) => q.eq("userId", userId).gt("at", now - HOUR))
		.take(limit);
	if (recent.length >= limit) throw gameError(error);
	await ctx.db.insert(table, { userId, at: now });
	const stale = await ctx.db
		.query(table)
		.withIndex("by_user_at", (q) => q.eq("userId", userId).lt("at", now - DAY))
		.take(limit);
	for (const row of stale) await ctx.db.delete(row._id);
}

async function codeTaken(ctx: MutationCtx, code: string) {
	return (
		(await ctx.db
			.query("playerProfiles")
			.withIndex("by_friend_code", (q) => q.eq("friendCode", code))
			.first()) !== null
	);
}

function secureRandom() {
	const value = new Uint32Array(1);
	crypto.getRandomValues(value);
	return value[0] / 2 ** 32;
}

async function ensureCodeFor(ctx: MutationCtx, profile: Doc<"playerProfiles">) {
	if (profile.friendCode) return profile.friendCode;
	let code = makeFriendCode(secureRandom);
	while (await codeTaken(ctx, code)) code = makeFriendCode(secureRandom);
	await ctx.db.patch(profile._id, { friendCode: code });
	return code;
}

async function setLink(
	ctx: MutationCtx,
	userId: string,
	otherUserId: string,
	state: Doc<"friendLinks">["state"],
	now: number,
) {
	const link = await linkOf(ctx, userId, otherUserId);
	if (link) await ctx.db.patch(link._id, { state, since: now });
	else
		await ctx.db.insert("friendLinks", {
			userId,
			otherUserId,
			state,
			since: now,
		});
}

async function dropLinks(ctx: MutationCtx, a: string, b: string) {
	for (const [userId, otherUserId] of [
		[a, b],
		[b, a],
	]) {
		const link = await linkOf(ctx, userId, otherUserId);
		if (link) await ctx.db.delete(link._id);
	}
}

async function dropInvites(
	ctx: MutationCtx,
	fromUserId: string,
	toUserId: string,
) {
	// Bounded: a block hides any left over (`invites` checks blocks), and an
	// unblock lifts the block only once none are left (`liftBlock`).
	const invites = await ctx.db
		.query("roomInvites")
		.withIndex("by_pair", (q) =>
			q.eq("fromUserId", fromUserId).eq("toUserId", toUserId),
		)
		.take(MAX_INVITES_DROPPED);
	for (const invite of invites) await ctx.db.delete(invite._id);
	/** Whether some may be left. */
	return invites.length === MAX_INVITES_DROPPED;
}

/**
 * Deletes a block once no invite from before it is left either way, so none
 * comes back with the player. Past one batch it marks the block as lifting,
 * which the blocked list hides, and goes on in a scheduled run.
 */
async function liftBlock(ctx: MutationCtx, row: Doc<"blocks">) {
	const more =
		(await dropInvites(ctx, row.userId, row.blockedUserId)) ||
		(await dropInvites(ctx, row.blockedUserId, row.userId));
	if (!more) {
		await ctx.db.delete(row._id);
		return;
	}
	if (row.liftingAt === undefined) {
		await ctx.db.patch(row._id, { liftingAt: Date.now() });
	}
	await ctx.scheduler.runAfter(0, internal.friends.continueUnblock, {
		blockId: row._id,
	});
}

// ---------------------------------------------------------------------------
// Queries

/** The caller's friend code, sharing switch, friends and requests both ways. */
async function friendsOf(ctx: ReadCtx, userId: string) {
	const profile = await profileOfUser(ctx, userId);
	const rowsOf = async (state: Doc<"friendLinks">["state"]) => {
		const rows = [];
		for (const link of await linksOf(ctx, userId, state)) {
			const other = await personOf(ctx, link.otherUserId);
			if (!other.profile) continue;
			rows.push({
				userId: link.otherUserId,
				playerId: other.profile._id,
				name: other.name,
				avatar: other.avatar,
				hue: other.hue,
			});
		}
		return rows;
	};
	const friends = await rowsOf("friends");
	friends.sort((a, b) => a.name.localeCompare(b.name));
	const strip = (rows: typeof friends) =>
		rows.map(({ userId: _, ...row }) => row);
	return {
		code: profile?.friendCode ?? null,
		playerId: profile?._id ?? null,
		shareDailyTimes: profile?.shareDailyTimes !== false,
		friends,
		incoming: strip(await rowsOf("incoming")),
		outgoing: strip(await rowsOf("outgoing")),
	};
}

/**
 * What is live about each friend: their open room (`liveRoomOf`) and the
 * game shared with them that waits on the caller (`gamesWaitingOn`). Both
 * read seats that heartbeats keep writing, so they stay out of `list`.
 */
async function liveFriends(
	ctx: ReadCtx,
	userId: string,
	friends: { userId: string; playerId: PlayerId }[],
) {
	const waiting = friends.length ? await gamesWaitingOn(ctx, userId) : [];
	const rows = new Map<
		string,
		{
			room: Awaited<ReturnType<typeof liveRoomOf>>;
			yourTurn: ReturnType<typeof turnWith>;
		}
	>();
	for (const friend of friends) {
		rows.set(friend.userId, {
			room: await liveRoomOf(ctx, friend.userId),
			yourTurn: turnWith(waiting, friend.userId),
		});
	}
	return rows;
}

const overviewShape = {
	code: v.union(v.string(), v.null()),
	/** The caller's own player id, which their friend link carries. */
	playerId: v.union(v.id("playerProfiles"), v.null()),
	shareDailyTimes: v.boolean(),
	incoming: v.array(requestRow),
	outgoing: v.array(requestRow),
};

/**
 * The caller's friends, requests both ways, their own code and sharing
 * switch. Null for a guest. What is live about a friend is `live`, so their
 * heartbeats never re-run this.
 */
export const list = query({
	args: {},
	returns: v.union(
		v.null(),
		v.object({ ...overviewShape, friends: v.array(friendRow) }),
	),
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return null;
		const { friends, ...rest } = await friendsOf(ctx, userId);
		return { ...rest, friends: friends.map(({ userId: _, ...row }) => row) };
	},
});

/**
 * `list` with each friend's open room and turn, re-run by every heartbeat
 * at a friend's seat. Kept for phone builds from before `list` and `live`
 * (APP-2153); retired by APP-2299 once no supported build calls it.
 */
export const overview = query({
	args: {},
	returns: v.union(
		v.null(),
		v.object({ ...overviewShape, friends: v.array(legacyFriendRow) }),
	),
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return null;
		const { friends, ...rest } = await friendsOf(ctx, userId);
		const live = await liveFriends(ctx, userId, friends);
		return {
			...rest,
			friends: friends.map(({ userId: friendId, ...row }) => {
				const state = live.get(friendId);
				return {
					...row,
					room: state?.room ?? null,
					yourTurn: state?.yourTurn ?? null,
				};
			}),
		};
	},
});

/**
 * What is live about each friend who has something: their open room and
 * the game shared with them that waits on the caller, by player id. Apart
 * from `list`, since every heartbeat at a seat it reads re-runs it.
 */
export const live = query({
	args: {},
	returns: v.array(
		v.object({
			playerId: v.id("playerProfiles"),
			room: v.union(liveRoom, v.null()),
			yourTurn: v.union(yourTurn, v.null()),
		}),
	),
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const friends = [];
		for (const link of await linksOf(ctx, userId, "friends")) {
			const profile = await profileOfUser(ctx, link.otherUserId);
			if (profile)
				friends.push({ userId: link.otherUserId, playerId: profile._id });
		}
		const live = await liveFriends(ctx, userId, friends);
		const rows = [];
		for (const { userId: friendId, playerId } of friends) {
			const state = live.get(friendId);
			if (state?.room || state?.yourTurn)
				rows.push({
					playerId,
					room: state.room,
					yourTurn: state.yourTurn,
				});
		}
		return rows;
	},
});

/**
 * The last people the caller finished a game with, the latest finished
 * game first, from `playedGames` (topped up by `addFromSeats`): who played it (`playedSeats`: never
 * watchers, a table's unseated joiners or players removed during it), not
 * removed since, and nobody either side blocked. Each comes with the seat
 * they had in the latest such game, which names them for an invite.
 */
async function recentPeople(ctx: ReadCtx, userId: string) {
	const games = await ctx.db
		.query("playedGames")
		.withIndex("by_user_ended", (q) => q.eq("userId", userId))
		.order("desc")
		.take(RECENT_GAMES);
	const seen = new Set<string>([userId]);
	const people: { seat: Doc<"sessionParticipants">; userId: string }[] = [];
	const add = async (other: Doc<"sessionParticipants">) => {
		if (!other.userId || other.kickedAt || seen.has(other.userId)) return;
		seen.add(other.userId);
		if (await blockedEitherWay(ctx, userId, other.userId)) return;
		people.push({ seat: other, userId: other.userId });
	};
	let reads = 0;
	read: for (const game of games) {
		for (const id of game.players) {
			if (people.length >= RECENT_PLAYERS_LIMIT) return people;
			if (id === game.seatId) continue;
			// Bounds a query over many large rooms of people already listed.
			if (++reads > RECENT_SEAT_READS) break read;
			const other = await ctx.db.get(id);
			if (other) await add(other);
		}
	}
	await addFromSeats(ctx, userId, people, add);
	return people;
}

/**
 * Tops `recentPeople` up from the caller's latest seats, as it read before
 * `playedGames`, so nobody drops out while the backfill runs or if it
 * fails. Retired by APP-2299 once every deployment ran it.
 */
async function addFromSeats(
	ctx: ReadCtx,
	userId: string,
	people: unknown[],
	add: (seat: Doc<"sessionParticipants">) => Promise<void>,
) {
	if (people.length >= RECENT_PLAYERS_LIMIT) return;
	const seats = await ctx.db
		.query("sessionParticipants")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.order("desc")
		.take(LEGACY_RECENT_SEATS);
	const games: {
		seat: Doc<"sessionParticipants">;
		session: Doc<"gameSessions">;
	}[] = [];
	for (const seat of seats) {
		const session = await ctx.db.get(seat.sessionId);
		if (session?.status === "completed") games.push({ seat, session });
	}
	// Seats are in the order they were taken; a game joined early can
	// finish last.
	const finished = ({ session }: (typeof games)[number]) =>
		session.endedAt ?? session._creationTime;
	games.sort((a, b) => finished(b) - finished(a));
	for (const { seat, session } of games) {
		if (people.length >= RECENT_PLAYERS_LIMIT) return;
		const played = await playedSeats(ctx, session);
		if (!played.some((p) => p._id === seat._id)) continue;
		for (const other of played) {
			if (people.length >= RECENT_PLAYERS_LIMIT) return;
			await add(other);
		}
	}
}

/** `recentPeople`, for the host's invite list. */
export const recentPlayers = query({
	args: {},
	returns: v.array(
		v.object({
			seatId: v.id("sessionParticipants"),
			...person,
			friend: v.boolean(),
		}),
	),
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const rows = [];
		for (const { seat, userId: otherUserId } of await recentPeople(
			ctx,
			userId,
		)) {
			const link = await linkOf(ctx, userId, otherUserId);
			rows.push({
				seatId: seat._id,
				name: seat.displayName,
				avatar: seat.avatar ?? null,
				hue: seat.hue ?? null,
				friend: link?.state === "friends",
			});
		}
		return rows;
	},
});

/**
 * The time of a daily solved on a board the server checked, or undefined.
 * A guest's solve merged at sign-in (`mergedAt`) is the device's word, so
 * it neither unlocks nor ranks friends' times; it still counts for the
 * player's own history. A checked solve it replaced, or the first one after
 * it, keeps its time in `checkedSeconds`.
 */
function checkedTime(row: Doc<"sudokuDailyResults"> | null) {
	if (row?.solvedAt === undefined) return undefined;
	return row.mergedAt === undefined ? row.seconds : row.checkedSeconds;
}

/**
 * The caller's checked time for one daily Sudoku, the one friends see, and
 * friends' times for it, fastest first: only friends who share their times
 * and solved it too. Null until the caller solved that daily themselves, so
 * nothing shows instead of "no friends finished".
 */
export const friendsToday = query({
	args: { date: v.string() },
	returns: v.union(
		v.null(),
		v.object({
			seconds: v.number(),
			friends: v.array(v.object({ ...person, seconds: v.number() })),
		}),
	),
	handler: async (ctx, { date }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId || date.length > MAX_DATE_LENGTH) return null;
		const own = checkedTime(await dailyRow(ctx, userId, date));
		if (own === undefined) return null;
		const rows = [];
		for (const link of await linksOf(ctx, userId, "friends")) {
			if (await blockedEitherWay(ctx, userId, link.otherUserId)) continue;
			// Both sides, and their profile: an account part way through
			// deleting its data shares nothing, whatever is left of it.
			const back = await linkOf(ctx, link.otherUserId, userId);
			const other = await personOf(ctx, link.otherUserId);
			if (back?.state !== "friends" || !other.profile) continue;
			if (other.profile.shareDailyTimes === false) continue;
			const seconds = checkedTime(await dailyRow(ctx, link.otherUserId, date));
			if (seconds === undefined) continue;
			rows.push({
				name: other.name,
				avatar: other.avatar,
				hue: other.hue,
				seconds,
			});
		}
		return {
			seconds: own,
			friends: rows.sort((a, b) => a.seconds - b.seconds),
		};
	},
});

async function openInvites(ctx: QueryCtx, userId: string) {
	// Dismissed invites stay for the limits; they are not read here.
	const rows = ctx.db
		.query("roomInvites")
		.withIndex("by_to_open", (q) =>
			q.eq("toUserId", userId).eq("dismissedAt", undefined),
		)
		.order("desc");
	const shown = [];
	let read = 0;
	for await (const invite of rows) {
		if (shown.length >= INVITES_SHOWN || ++read > INVITES_READ) break;
		const session = await ctx.db.get(invite.sessionId);
		if (
			!session?.joinCode ||
			session.locked ||
			(session.status !== "lobby" && session.status !== "active")
		)
			continue;
		// Already in the room, or removed from it: nothing to join.
		if (await seatIn(ctx, session._id, userId)) continue;
		if (await blockedEitherWay(ctx, userId, invite.fromUserId)) continue;
		shown.push({ invite, session, joinCode: session.joinCode });
	}
	return shown;
}

/** Navigation needs no names, table states or subscriptions to friends' heartbeats. */
export const pendingCount = query({
	args: {},
	returns: v.number(),
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return 0;
		const incoming = await linksOf(ctx, userId, "incoming");
		let count = (await openInvites(ctx, userId)).length;
		// Match overview: only requests with a profile can be answered.
		for (const link of incoming)
			if (await profileOfUser(ctx, link.otherUserId)) count++;
		return count;
	},
});

/**
 * Everything that waits on the caller, for the web tab's title and favicon
 * (APP-1238): games waiting on their move, rooms they host where someone
 * joined and the game has not started, open invites and friend requests.
 * Null for a guest.
 */
export const attention = query({
	args: {},
	returns: v.union(
		v.null(),
		v.object({
			turns: v.number(),
			joins: v.number(),
			invites: v.number(),
			requests: v.number(),
		}),
	),
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return null;
		let requests = 0;
		// Match overview: only requests with a profile can be answered.
		for (const link of await linksOf(ctx, userId, "incoming"))
			if (await profileOfUser(ctx, link.otherUserId)) requests++;
		return {
			turns: await turnsWaitingOn(ctx, userId),
			joins: await hostedLobbiesJoined(ctx, userId),
			invites: (await openInvites(ctx, userId)).length,
			requests,
		};
	},
});

/**
 * The games among the caller's latest seats that wait on them. The games a
 * turn push covers read the push's own waiting seats (`turnSeats`), so a
 * double counts for the player who must answer it; the others read
 * `waitingOnSeat`.
 */
async function turnsWaitingOn(ctx: ReadCtx, userId: string) {
	const seats = await ctx.db
		.query("sessionParticipants")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.order("desc")
		.take(TURN_SEATS);
	let count = 0;
	for (const seat of seats) {
		if (seat.kickedAt) continue;
		const session = await ctx.db.get(seat.sessionId);
		if (session?.status !== "active") continue;
		let waits: boolean;
		if (PUSH_TURN_GAME_TYPES.has(session.gameType as never)) {
			// As the turn push: against bots alone nobody is waited for.
			const { waiting, seated } = await turnSeats(ctx, session);
			waits =
				waiting.includes(seat._id) &&
				seated.some((other) => other !== seat._id);
		} else {
			waits = (await waitingOnSeat(ctx, session, seat._id)) !== null;
		}
		if (waits) count++;
	}
	return count;
}

/** Lobbies among the caller's latest seats that they host and someone else joined. */
async function hostedLobbiesJoined(ctx: ReadCtx, userId: string) {
	const seats = await ctx.db
		.query("sessionParticipants")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.order("desc")
		.take(LIVE_SEATS);
	let count = 0;
	for (const seat of seats) {
		if (seat.kickedAt) continue;
		const session = await ctx.db.get(seat.sessionId);
		if (session?.status !== "lobby" || session.hostParticipantId !== seat._id)
			continue;
		const others = await ctx.db
			.query("sessionParticipants")
			.withIndex("by_session", (q) => q.eq("sessionId", session._id))
			.take(MAX_ROOM_SEATS_READ);
		if (
			others.some(
				(other) =>
					other._id !== seat._id && other.role !== "watcher" && !other.kickedAt,
			)
		)
			count++;
	}
	return count;
}

/**
 * Open invites to rooms that still take players, newest first, from nobody
 * blocked. A locked room's invite shows again once the host unlocks it.
 */
export const invites = query({
	args: {},
	returns: v.array(
		v.object({
			inviteId: v.id("roomInvites"),
			from: v.object(person),
			gameType: gameTypeValidator,
			variant: v.union(v.string(), v.null()),
			joinCode: v.string(),
			createdAt: v.number(),
		}),
	),
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const shown = [];
		for (const { invite, session, joinCode } of await openInvites(
			ctx,
			userId,
		)) {
			const from = await personOf(ctx, invite.fromUserId);
			shown.push({
				inviteId: invite._id,
				from: { name: from.name, avatar: from.avatar, hue: from.hue },
				gameType: session.gameType,
				joinCode,
				variant: await tableVariant(ctx, session),
				createdAt: invite.createdAt,
			});
		}
		return shown;
	},
});

// ---------------------------------------------------------------------------
// Mutations

/**
 * The caller's friend code, made on first use, and the name friends see.
 * Phone builds from before APP-2244 still call it; current clients use
 * `ensureFriendLink`. Remove it once no installed build calls it.
 */
export const ensureCode = mutation({
	args: { displayName: v.string() },
	returns: v.string(),
	handler: async (ctx, { displayName }) => {
		const userId = await requireUserId(ctx);
		return await ensureCodeFor(ctx, await ownProfile(ctx, userId, displayName));
	},
});

/**
 * The caller's friend code, made on first use, with the player id their
 * friend link carries (`friendLinkPath`), and the name friends see.
 */
export const ensureFriendLink = mutation({
	args: { displayName: v.string() },
	returns: v.object({ code: v.string(), playerId: v.id("playerProfiles") }),
	handler: async (ctx, { displayName }) => {
		const userId = await requireUserId(ctx);
		const profile = await ownProfile(ctx, userId, displayName);
		return { code: await ensureCodeFor(ctx, profile), playerId: profile._id };
	},
});

/**
 * Who a friend link would send a request to, so the player can check before
 * sending. It names someone only when `code` and `from` (the sharer's player
 * id, which only their link carries) belong to the same player: a short code
 * alone never reveals a name, and each look counts towards the same hourly
 * limit as sending. A code or id that matches nobody, the two not matching,
 * and a block either way all read as `unknown`, so a block never shows.
 */
export const previewLink = mutation({
	args: { code: v.string(), from: v.string() },
	returns: v.union(
		v.object({ state: v.literal("unknown") }),
		v.object({ state: v.literal("own") }),
		v.object({
			state: v.literal("person"),
			...person,
			/** Already friends: sending changes nothing. */
			friends: v.boolean(),
		}),
	),
	handler: async (ctx, { code, from }) => {
		const userId = await requireUserId(ctx);
		await spendTry(
			ctx,
			"friendCodeTries",
			userId,
			FRIEND_CODE_TRIES_PER_HOUR,
			"friendCodeTooMany",
			Date.now(),
		);
		const unknown = { state: "unknown" as const };
		// A link's code is exactly a code: one with more in it names nobody.
		const linkCode = code.length > MAX_CODE_INPUT ? null : friendLinkCode(code);
		if (!linkCode || from.length > MAX_ID_INPUT) return unknown;
		const playerId = ctx.db.normalizeId("playerProfiles", from);
		const target = playerId ? await ctx.db.get(playerId) : null;
		if (!target?.userId || target.friendCode !== linkCode) return unknown;
		if (target.userId === userId) return { state: "own" as const };
		if (await blockedEitherWay(ctx, userId, target.userId)) return unknown;
		const other = await personOf(ctx, target.userId);
		const link = await linkOf(ctx, userId, target.userId);
		return {
			state: "person" as const,
			name: other.name,
			avatar: other.avatar,
			hue: other.hue,
			friends: link?.state === "friends",
		};
	},
});

/**
 * Sends a request to the owner of `code`, or accepts theirs when they
 * already asked. Each call counts towards the hourly limit, also for a code
 * that matches nobody or a full list, so those are answers, not errors (an
 * error would undo the count). A blocked player's code reads as unknown, so
 * a block never shows.
 */
export const sendRequest = mutation({
	args: { code: v.string(), displayName: v.string() },
	returns: v.union(
		v.literal("sent"),
		v.literal("friends"),
		v.literal("unknown"),
		v.literal("own"),
		v.literal("full"),
	),
	handler: async (ctx, { code, displayName }) => {
		const userId = await requireUserId(ctx);
		const now = Date.now();
		await spendTry(
			ctx,
			"friendCodeTries",
			userId,
			FRIEND_CODE_TRIES_PER_HOUR,
			"friendCodeTooMany",
			now,
		);

		if (code.length > MAX_CODE_INPUT || !isFriendCode(code)) return "unknown";
		const own = await ownProfile(ctx, userId, displayName);
		const target = await ctx.db
			.query("playerProfiles")
			.withIndex("by_friend_code", (q) =>
				q.eq("friendCode", normalizeFriendCode(code)),
			)
			.first();
		if (!target?.userId) return "unknown";
		if (target._id === own._id) return "own";
		const otherUserId = target.userId;
		if (await blockedEitherWay(ctx, userId, otherUserId)) return "unknown";
		const mine = await linkOf(ctx, userId, otherUserId);
		if (mine?.state === "friends") return "friends";
		if (mine?.state === "incoming") {
			return (await befriend(ctx, userId, otherUserId, now))
				? "friends"
				: "full";
		}
		if (
			mine?.state !== "outgoing" &&
			((await listFull(ctx, userId, "outgoing")) ||
				(await listFull(ctx, otherUserId, "incoming")))
		) {
			return "full";
		}
		await setLink(ctx, userId, otherUserId, "outgoing", now);
		await setLink(ctx, otherUserId, userId, "incoming", now);
		// Entering the same code again asks once.
		if (mine?.state !== "outgoing") {
			await notifyFriendRequest(
				ctx,
				otherUserId,
				(await personOf(ctx, userId)).name,
			);
		}
		return "sent";
	},
});

/** Accepts or declines a request the caller received. */
export const respond = mutation({
	args: {
		playerId: v.id("playerProfiles"),
		accept: v.boolean(),
		displayName: v.string(),
	},
	returns: v.null(),
	handler: async (ctx, { playerId, accept, displayName }) => {
		const userId = await requireUserId(ctx);
		const otherUserId = await userOfPlayer(ctx, playerId);
		const link = otherUserId ? await linkOf(ctx, userId, otherUserId) : null;
		if (!otherUserId || link?.state !== "incoming") {
			throw gameError("friendNotFound");
		}
		if (!accept) {
			await dropLinks(ctx, userId, otherUserId);
			return null;
		}
		await ownProfile(ctx, userId, displayName);
		if (!(await befriend(ctx, userId, otherUserId, Date.now()))) {
			throw gameError("friendListFull");
		}
		return null;
	},
});

/** Ends a friendship, or withdraws a request the caller sent. */
export const remove = mutation({
	args: { playerId: v.id("playerProfiles") },
	returns: v.null(),
	handler: async (ctx, { playerId }) => {
		const userId = await requireUserId(ctx);
		const otherUserId = await userOfPlayer(ctx, playerId);
		if (otherUserId) await dropLinks(ctx, userId, otherUserId);
		return null;
	},
});

/**
 * Blocks a friend, a requester or a recent player: ends the friendship and
 * any request, deletes invites either way, and refuses new ones.
 */
export const block = mutation({
	args: {
		playerId: v.optional(v.id("playerProfiles")),
		seatId: v.optional(v.id("sessionParticipants")),
	},
	returns: v.null(),
	handler: async (ctx, { playerId, seatId }) => {
		const userId = await requireUserId(ctx);
		const otherUserId = playerId
			? await userOfPlayer(ctx, playerId)
			: seatId
				? ((await ctx.db.get(seatId))?.userId ?? null)
				: null;
		if (!otherUserId || otherUserId === userId) {
			throw gameError("friendNotFound");
		}
		// A row an unblock is still lifting doesn't count: blocking again
		// meanwhile adds a fresh row, so a stale unblock of the old id, or the
		// lift's own scheduled runs, never touch the new block.
		const existing = await ctx.db
			.query("blocks")
			.withIndex("by_pair", (q) =>
				q.eq("userId", userId).eq("blockedUserId", otherUserId),
			)
			.filter((q) => q.eq(q.field("liftingAt"), undefined))
			.first();
		if (!existing) {
			await ctx.db.insert("blocks", {
				userId,
				blockedUserId: otherUserId,
				createdAt: Date.now(),
			});
		}
		await dropLinks(ctx, userId, otherUserId);
		await dropInvites(ctx, userId, otherUserId);
		await dropInvites(ctx, otherUserId, userId);
		return null;
	},
});

/**
 * The players the caller blocked, newest first, a page at a time. Never
 * blocks others placed, on the caller or anyone else, and not one being
 * unblocked. Empty for a guest.
 */
export const blocked = query({
	args: { paginationOpts: paginationOptsValidator },
	returns: paginationResultValidator(
		v.object({ blockId: v.id("blocks"), ...person }),
	),
	handler: async (ctx, { paginationOpts }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return { page: [], isDone: true, continueCursor: "" };
		const result = await ctx.db
			.query("blocks")
			.withIndex("by_user_lifting", (q) =>
				q.eq("userId", userId).eq("liftingAt", undefined),
			)
			.order("desc")
			.paginate({
				...paginationOpts,
				numItems: Math.min(paginationOpts.numItems, MAX_BLOCKS_PAGE),
			});
		const page = [];
		for (const row of result.page) {
			const other = await personOf(ctx, row.blockedUserId);
			page.push({
				blockId: row._id,
				name: other.name,
				avatar: other.avatar,
				hue: other.hue,
			});
		}
		return { ...result, page };
	},
});

/**
 * Lifts one of the caller's own blocks. The old friendship, requests and
 * invites stay gone. A block that is already lifted, or that someone else
 * placed, is left alone without an error.
 */
export const unblock = mutation({
	args: { blockId: v.id("blocks") },
	returns: v.null(),
	handler: async (ctx, { blockId }) => {
		const userId = await requireUserId(ctx);
		const row = await ctx.db.get(blockId);
		// Already lifting: its scheduled run finishes the job.
		if (row?.userId === userId && row.liftingAt === undefined) {
			await liftBlock(ctx, row);
		}
		return null;
	},
});

/** The next batch of an unblock past `MAX_INVITES_DROPPED` invites. */
export const continueUnblock = internalMutation({
	args: { blockId: v.id("blocks") },
	returns: v.null(),
	handler: async (ctx, { blockId }) => {
		const row = await ctx.db.get(blockId);
		// Gone: nothing to lift. Blocking again since added its own row.
		if (row?.liftingAt !== undefined) await liftBlock(ctx, row);
		return null;
	},
});

/** Whether friends see the caller's daily times. */
export const setShareDailyTimes = mutation({
	args: { share: v.boolean() },
	returns: v.null(),
	handler: async (ctx, { share }) => {
		const userId = await requireUserId(ctx);
		const profile = await ownProfile(ctx, userId, "");
		await ctx.db.patch(profile._id, { shareDailyTimes: share });
		return null;
	},
});

/**
 * Invites a friend (`playerId`) or someone the caller finished a game with
 * (`seatId`, that game's seat) to a room the caller hosts and others can
 * still join. At most `INVITES_PER_HOUR` per host; inviting the same player
 * to the same room again sends nothing new (`sent`), and someone already in
 * it gets nothing (`inRoom`).
 */
export const invite = mutation({
	args: {
		sessionId: v.id("gameSessions"),
		playerId: v.optional(v.id("playerProfiles")),
		seatId: v.optional(v.id("sessionParticipants")),
	},
	returns: v.union(v.literal("sent"), v.literal("inRoom")),
	handler: async (ctx, { sessionId, playerId, seatId }) => {
		const userId = await requireUserId(ctx);
		const session = await ctx.db.get(sessionId);
		// The host seat, not `hostUserId`: that stays with an account when
		// hosting passes to a guest.
		const hostSeat = session?.hostParticipantId
			? await ctx.db.get(session.hostParticipantId)
			: null;
		if (
			!session ||
			hostSeat?.userId !== userId ||
			!session.joinCode ||
			(session.status !== "lobby" && session.status !== "active")
		) {
			throw gameError("inviteNotHost");
		}
		if (session.locked) throw gameError("roomLocked");
		const toUserId = playerId
			? await friendUser(ctx, userId, playerId)
			: seatId
				? await recentUser(ctx, userId, seatId)
				: null;
		if (!toUserId || (await blockedEitherWay(ctx, userId, toUserId))) {
			throw gameError("inviteNotAllowed");
		}
		const seat = await seatIn(ctx, sessionId, toUserId);
		if (seat?.kickedAt) throw gameError("inviteRemoved");
		if (seat) return "inRoom";
		const again = await ctx.db
			.query("roomInvites")
			.withIndex("by_session_to", (q) =>
				q.eq("sessionId", sessionId).eq("toUserId", toUserId),
			)
			.first();
		if (again) return "sent";
		const now = Date.now();
		await spendTry(
			ctx,
			"inviteSends",
			userId,
			INVITES_PER_HOUR,
			"inviteTooMany",
			now,
		);
		await ctx.db.insert("roomInvites", {
			sessionId,
			fromUserId: userId,
			toUserId,
			createdAt: now,
		});
		await notifyInvite(
			ctx,
			toUserId,
			(await personOf(ctx, userId)).name,
			session,
			session.joinCode,
		);
		return "sent";
	},
});

/** The account of a friend of the caller, or null. */
async function friendUser(ctx: ReadCtx, userId: string, playerId: PlayerId) {
	const otherUserId = await userOfPlayer(ctx, playerId);
	if (!otherUserId) return null;
	const link = await linkOf(ctx, userId, otherUserId);
	return link?.state === "friends" ? otherUserId : null;
}

/** The account at `seatId` when it is one of the caller's `recentPeople`, or null. */
async function recentUser(
	ctx: ReadCtx,
	userId: string,
	seatId: Id<"sessionParticipants">,
) {
	const people = await recentPeople(ctx, userId);
	return people.find(({ seat }) => seat._id === seatId)?.userId ?? null;
}

/** Hides an invite the caller received; the host cannot send it again. */
export const dismissInvite = mutation({
	args: { inviteId: v.id("roomInvites") },
	returns: v.null(),
	handler: async (ctx, { inviteId }) => {
		const userId = await requireUserId(ctx);
		const invite = await ctx.db.get(inviteId);
		if (invite?.toUserId === userId && invite.dismissedAt === undefined) {
			await ctx.db.patch(inviteId, { dismissedAt: Date.now() });
		}
		return null;
	},
});

/**
 * Removes an account's rate-limit rows older than the hour the limits
 * count in: scheduled an hour after the player deleted their data, which
 * kept the newer ones (`deleteOwnDataBatch`).
 */
export const pruneRateLogs = internalMutation({
	args: { userId: v.string() },
	returns: v.null(),
	handler: async (ctx, { userId }) => {
		const before = Date.now() - HOUR;
		for (const table of ["friendCodeTries", "inviteSends"] as const) {
			const rows = await ctx.db
				.query(table)
				.withIndex("by_user_at", (q) => q.eq("userId", userId).lt("at", before))
				.take(INVITES_PER_HOUR * 24);
			for (const row of rows) await ctx.db.delete(row._id);
		}
		return null;
	},
});

/** The rest of a room's invites once it ended (`deleteRoomInvites`). */
export const deleteRoomInvites = internalMutation({
	args: { sessionId: v.id("gameSessions"), before: v.number() },
	returns: v.null(),
	handler: async (ctx, { sessionId, before }) => {
		await deleteInvitesOf(ctx, sessionId, before);
		return null;
	},
});

/**
 * Deletes invites older than `INVITE_RETENTION_MS`: those to rooms that never
 * ended. Daily; a backlog goes on in a scheduled call.
 */
export const pruneOldInvites = internalMutation({
	args: {},
	returns: v.null(),
	handler: async (ctx) => {
		const old = await ctx.db
			.query("roomInvites")
			.withIndex("by_creation_time", (q) =>
				q.lt("_creationTime", Date.now() - INVITE_RETENTION_MS),
			)
			.take(INVITES_DELETED_PER_CALL);
		for (const invite of old) await ctx.db.delete(invite._id);
		if (old.length === INVITES_DELETED_PER_CALL) {
			await ctx.scheduler.runAfter(0, internal.friends.pruneOldInvites, {});
		}
		return null;
	},
});
