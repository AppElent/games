/**
 * What deleting an account does to every table. Players in finished games keep
 * their history: in a session someone else played, the account's seat is
 * anonymised rather than deleted, because other players' game state, moves and
 * results point at it. A session nobody else ever joined is the account's
 * alone and goes entirely. Shared catalogs (sample quiz sets) are untouched.
 */
import type { NamedTableInfo, Query } from "convex/server";
import { internal } from "../_generated/api";
import type { DataModel, Doc, Id, TableNames } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { requireExpectedUserId } from "./auth";
import { gameError } from "./errors";
import { lastActivityAt, listParticipants } from "./gameSession";

export type Db = QueryCtx["db"];
type SessionId = Id<"gameSessions">;
export type Rows<T extends TableNames> = Query<NamedTableInfo<DataModel, T>>;

/**
 * Why the account's data goes. `"data"`: the player deletes their data and
 * keeps their sign-in, so the same account plays on. `"login"`: the Clerk
 * user is gone and never comes back.
 */
export type Fate = { kind: "data" | "login"; now: number };

/**
 * A rate-limit log's rows: all of them once the login is gone; while it
 * stays, only those older than the hour the limit counts, so deleting data
 * never resets a limit. `scheduleRateLogPrune` takes the rest later.
 */
function rateRows<T extends "friendCodeTries" | "inviteSends">(
	db: Db,
	table: T,
	userId: string,
	fate: Fate,
): Rows<T> {
	return db
		.query(table as "friendCodeTries")
		.withIndex("by_user_at", (q) =>
			fate.kind === "login"
				? q.eq("userId", userId)
				: q.eq("userId", userId).lt("at", fate.now - RATE_WINDOW_MS),
		) as Rows<T>;
}

/** The window every rate limit counts in (`convex/friends.ts`). */
export const RATE_WINDOW_MS = 60 * 60_000;

type Treatment<T extends TableNames> =
	/**
	 * Rows only this account owns: deleted. `mirror` reads the rows other
	 * accounts hold about this one (the other side of a friendship, a block
	 * or an invite), which go with it; null leaves them for that `fate`.
	 */
	| {
			owned: (db: Db, userId: string, fate: Fate) => Rows<T>;
			mirror?: (db: Db, userId: string, fate: Fate) => Rows<T> | null;
	  }
	/** The account's seats: see `eraseSeat`. */
	| { seats: (db: Db, userId: string) => Rows<T> }
	/**
	 * Rows of one session, holding participant ids but nothing personal of
	 * their own: deleted with a session only this account played, kept in
	 * anyone else's under the anonymised seat.
	 */
	| { inSession: (db: Db, sessionId: SessionId) => Rows<T> }
	/** Not read through an owner; the reason says how it is still covered. */
	| { excluded: string };

/** The account's seats, every session it took part in. */
export function seatsOf(db: Db, userId: string) {
	return db
		.query("sessionParticipants")
		.withIndex("by_user", (q) => q.eq("userId", userId));
}

/**
 * Every table states its treatment, so a new table fails typecheck until it
 * does.
 */
const DELETION: { [T in TableNames]: Treatment<T> } = {
	gameSessions: {
		excluded:
			"The parent of every seat: `hostUserId` is cleared with the host's seat, and a session only this account played is deleted with it.",
	},
	sessionParticipants: { seats: seatsOf },
	playerProfiles: {
		owned: (db, userId) =>
			db
				.query("playerProfiles")
				.withIndex("by_user", (q) => q.eq("userId", userId)),
	},
	friendLinks: {
		owned: (db, userId) =>
			db
				.query("friendLinks")
				.withIndex("by_pair", (q) => q.eq("userId", userId)),
		mirror: (db, userId) =>
			db
				.query("friendLinks")
				.withIndex("by_other", (q) => q.eq("otherUserId", userId)),
	},
	blocks: {
		owned: (db, userId) =>
			db.query("blocks").withIndex("by_pair", (q) => q.eq("userId", userId)),
		// Others' blocks on an account that plays on stay theirs: deleting
		// data must not lift them.
		mirror: (db, userId, fate) =>
			fate.kind === "login"
				? db
						.query("blocks")
						.withIndex("by_blocked", (q) => q.eq("blockedUserId", userId))
				: null,
	},
	roomInvites: {
		owned: (db, userId) =>
			db
				.query("roomInvites")
				.withIndex("by_from_time", (q) => q.eq("fromUserId", userId)),
		mirror: (db, userId) =>
			db
				.query("roomInvites")
				.withIndex("by_to_open", (q) => q.eq("toUserId", userId)),
	},
	playedGames: {
		// Others' rows keep the account's seat id, which is anonymised with it.
		owned: (db, userId) =>
			db
				.query("playedGames")
				.withIndex("by_user_ended", (q) => q.eq("userId", userId)),
	},
	friendCodeTries: {
		owned: (db, userId, fate) => rateRows(db, "friendCodeTries", userId, fate),
	},
	inviteSends: {
		owned: (db, userId, fate) => rateRows(db, "inviteSends", userId, fate),
	},
	// Push notifications (APP-1238): the account's phones stop getting pushes.
	pushTokens: {
		owned: (db, userId) =>
			db
				.query("pushTokens")
				.withIndex("by_user", (q) => q.eq("userId", userId)),
	},
	pushEndedSessions: {
		excluded:
			"A Clerk session that ended, kept five minutes so its phone cannot register again (convex/push.ts `forgetSession`); `push.sweepEndedSession` deletes it then.",
	},
	pushSettings: {
		owned: (db, userId) =>
			db
				.query("pushSettings")
				.withIndex("by_user", (q) => q.eq("userId", userId)),
	},
	pushSends: {
		owned: (db, userId) =>
			db
				.query("pushSends")
				.withIndex("by_user_at", (q) => q.eq("userId", userId)),
	},
	contentDrafts: {
		owned: (db, userId) =>
			db
				.query("contentDrafts")
				.withIndex("by_owner", (q) => q.eq("ownerUserId", userId)),
	},
	quizSets: {
		// Sample sets have no owner, so the shared catalog is never matched.
		owned: (db, userId) =>
			db
				.query("quizSets")
				.withIndex("by_owner", (q) => q.eq("ownerUserId", userId)),
	},
	liveQuizStates: {
		inSession: (db, sessionId) =>
			db
				.query("liveQuizStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	liveQuizAnswers: {
		inSession: (db, sessionId) =>
			db
				.query("liveQuizAnswers")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	backgammonGameStates: {
		inSession: (db, sessionId) =>
			db
				.query("backgammonGameStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	backgammonMoves: {
		inSession: (db, sessionId) =>
			db
				.query("backgammonMoves")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	sudokuStates: {
		inSession: (db, sessionId) =>
			db
				.query("sudokuStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	sudokuInputSettings: {
		owned: (db, userId) =>
			db
				.query("sudokuInputSettings")
				.withIndex("by_user", (q) => q.eq("userId", userId)),
	},
	sudokuDailyResults: {
		owned: (db, userId) =>
			db
				.query("sudokuDailyResults")
				.withIndex("by_user_date", (q) => q.eq("userId", userId)),
	},
	hitsterGameStates: {
		inSession: (db, sessionId) =>
			db
				.query("hitsterGameStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	chessGameStates: {
		inSession: (db, sessionId) =>
			db
				.query("chessGameStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	connectFourStates: {
		inSession: (db, sessionId) =>
			db
				.query("connectFourStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	beatTheClockStates: {
		inSession: (db, sessionId) =>
			db
				.query("beatTheClockStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	sessionReactions: {
		// An emoji, a time and a seat id: nothing personal once the seat is
		// anonymised, and the hourly clean-up deletes it anyway.
		inSession: (db, sessionId) =>
			db
				.query("sessionReactions")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	signalWordsStates: {
		inSession: (db, sessionId) =>
			db
				.query("signalWordsStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	cardGameStates: {
		// A seat's secret is a random token, not personal data; once the seat
		// is anonymised the table's silent-seat takeover lets others go on.
		inSession: (db, sessionId) =>
			db
				.query("cardGameStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	bluffDiceStates: {
		inSession: (db, sessionId) =>
			db
				.query("bluffDiceStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId)),
	},
	guestRooms: {
		excluded:
			"Keyed by a guest id, never an account. A claimed room is the account's through its seat and `hostUserId`; the hourly sweep deletes the row (convex/guestRooms.ts).",
	},
	jobFailureCursor: {
		excluded:
			"Job-failure bookkeeping (convex/jobFailures.ts), no account data.",
	},
	jobFailureWatch: {
		excluded:
			"Job-failure bookkeeping (convex/jobFailures.ts), no account data.",
	},
};

const TREATMENTS: Treatment<TableNames>[] = Object.values(DELETION);
const OWNED = TREATMENTS.flatMap((t) =>
	"owned" in t ? [t.owned, ...(t.mirror ? [t.mirror] : [])] : [],
);
const IN_SESSION = TREATMENTS.flatMap((t) =>
	"inSession" in t ? [t.inSession] : [],
);

/**
 * The name an anonymised seat shows other players. A symbol rather than a
 * word, because the backend stores no display text (clients render names as
 * they are).
 */
export const DELETED_PLAYER_NAME = "—";

/** How long after its last sign of play a game with others blocks deletion. */
export const ACTIVE_GAME_WINDOW_MINUTES = 30;
const ACTIVE_GAME_WINDOW_MS = ACTIVE_GAME_WINDOW_MINUTES * 60_000;

/**
 * Whether the account holds a seat in a game other players are in right now:
 * open, and played, joined or started within the window. Deleting then would
 * pull the seat out from under them. An older open game counts as abandoned,
 * since games have no way to leave, and must not block deletion forever.
 */
export async function inActiveGame(
	ctx: QueryCtx | MutationCtx,
	userId: string,
	now: number,
) {
	const seats = await seatsOf(ctx.db, userId).collect();
	for (const seat of seats) {
		if (seat.kickedAt || seat.role === "watcher") continue;
		const session = await ctx.db.get(seat.sessionId);
		if (!session || (session.status !== "lobby" && session.status !== "active"))
			continue;
		const others = (await listParticipants(ctx, session._id)).filter(
			(participant) =>
				participant.userId !== userId &&
				!participant.kickedAt &&
				participant.role !== "watcher",
		);
		if (others.length === 0) continue;
		const lastActivity = await lastActivityAt(ctx, session, others);
		if (now - lastActivity < ACTIVE_GAME_WINDOW_MS) return true;
	}
	return false;
}

/** Rows deleted or anonymised per call, well inside a mutation's limits. */
export const DELETION_BATCH = 500;

/**
 * One checked batch of the signed-in account's own deletion, shared by the
 * in-app `account.deleteMyData` and the portal's `accountPortal.deleteAppData`:
 * refuses another account than `expectedSubject` (`accountChanged`) and a
 * seat in a game others are playing (`accountInActiveGame`), then deletes
 * one `DELETION_BATCH`. Returns whether it is done. Keeps the last hour of
 * the account's rate-limit rows and the blocks other players placed on it
 * (`Fate`), schedules
 * `friends.pruneRateLogs` an hour after the last batch, and never touches
 * the Clerk login.
 */
export async function deleteOwnDataBatch(
	ctx: MutationCtx,
	expectedSubject: string,
) {
	const userId = await requireExpectedUserId(ctx, expectedSubject);
	const now = Date.now();
	if (await inActiveGame(ctx, userId, now)) {
		throw gameError("accountInActiveGame", {
			minutes: ACTIVE_GAME_WINDOW_MINUTES,
		});
	}
	const done = await deleteAccountData(ctx, userId, DELETION_BATCH, {
		kind: "data",
		now,
	});
	if (done) {
		await ctx.scheduler.runAfter(
			RATE_WINDOW_MS,
			internal.friends.pruneRateLogs,
			{ userId },
		);
	}
	return done;
}

/**
 * Deletes or anonymises at most about `budget` rows of the account's data.
 * Returns whether nothing is left; callers repeat until it is. Each step
 * leaves the data consistent, so an interrupted run resumes where it stopped.
 */
export async function deleteAccountData(
	ctx: MutationCtx,
	userId: string,
	budget: number,
	fate: Fate,
) {
	let remaining = budget;
	for (const rows of OWNED) {
		const query = rows(ctx.db, userId, fate);
		if (!query) continue;
		const batch = await query.take(remaining + 1);
		for (const row of batch.slice(0, remaining)) await ctx.db.delete(row._id);
		if (batch.length > remaining) return false;
		remaining -= batch.length;
	}
	while (remaining > 0) {
		const seat = await seatsOf(ctx.db, userId).first();
		if (!seat) return true;
		const used = await eraseSeat(ctx, userId, seat, remaining);
		if (used === null) return false;
		remaining -= used;
	}
	return (await seatsOf(ctx.db, userId).first()) === null;
}

/**
 * One seat of the account. A session where every seat is the account's is
 * deleted with all its rows. Anywhere else the account's seats keep their ids
 * (and with them every move, answer and result) but lose the account and the
 * name, and a session it hosted forgets the host's account. Returns the rows
 * written, or null when the budget ran out part way.
 */
async function eraseSeat(
	ctx: MutationCtx,
	userId: string,
	seat: Doc<"sessionParticipants">,
	budget: number,
): Promise<number | null> {
	const session = await ctx.db.get(seat.sessionId);
	if (!session) {
		await ctx.db.delete(seat._id);
		return 1;
	}
	const participants = await listParticipants(ctx, session._id);
	if (participants.some((participant) => participant.userId !== userId)) {
		const own = participants.filter(
			(participant) => participant.userId === userId,
		);
		for (const participant of own) {
			await ctx.db.patch(participant._id, {
				userId: undefined,
				guestId: undefined,
				displayName: DELETED_PLAYER_NAME,
				avatar: undefined,
				hue: undefined,
				connected: false,
			});
		}
		if (session.hostUserId === userId) {
			await ctx.db.patch(session._id, { hostUserId: undefined });
		}
		return own.length + 1;
	}
	let remaining = budget;
	for (const rows of IN_SESSION) {
		const batch = await rows(ctx.db, session._id).take(remaining + 1);
		for (const row of batch.slice(0, remaining)) await ctx.db.delete(row._id);
		if (batch.length > remaining) return null;
		remaining -= batch.length;
	}
	for (const participant of participants) await ctx.db.delete(participant._id);
	await ctx.db.delete(session._id);
	return budget - remaining + participants.length + 1;
}
