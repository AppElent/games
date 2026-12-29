import { collectAccountExport } from "@arcadeclub/core/account-export";
import { createInitialBackgammonState } from "@arcadeclub/core/backgammon";
import { CARD_ENGINE } from "@arcadeclub/core/cards/engine";
import { createConnectFourBoard } from "@arcadeclub/core/connect-four";
import {
	FRIEND_CODE_TRIES_PER_HOUR,
	INVITES_PER_HOUR,
} from "@arcadeclub/core/friends";
import { runToCompletion } from "@convex-dev/migrations";
import migrationsComponent from "@convex-dev/migrations/test";
import type { FunctionReturnType } from "convex/server";
import { describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { finishSession, reopenSession } from "./lib/gameSession";
import { recordPlayedGame } from "./lib/playedGames";
import {
	advance,
	expectCode,
	freezeClock,
	guestIdOf,
	type SessionId,
	setup,
	type T,
} from "./test.helpers";

freezeClock();

const ANN = "user_ann";
const BOB = "user_bob";
const CAT = "user_cat";
const DAN = "user_dan";
const NAMES: Record<string, string> = {
	[ANN]: "Ann",
	[BOB]: "Bob",
	[CAT]: "Cat",
	[DAN]: "Dan",
};
const TODAY = "2026-01-01";

const as = (t: T, subject: string) => t.withIdentity({ subject });

async function codeOf(t: T, subject: string) {
	return (await friendLinkOf(t, subject)).code;
}

async function friendLinkOf(t: T, subject: string) {
	return await as(t, subject).mutation(api.friends.ensureFriendLink, {
		displayName: NAMES[subject] ?? subject,
	});
}

async function request(t: T, from: string, to: string) {
	return await as(t, from).mutation(api.friends.sendRequest, {
		code: await codeOf(t, to),
		displayName: NAMES[from] ?? from,
	});
}

async function overview(t: T, subject: string) {
	const result = await as(t, subject).query(api.friends.list, {});
	if (!result) throw new Error("signed out");
	return result;
}

/** What `viewer` sees live about their friend `friend` (`friends.live`). */
async function liveOf(t: T, viewer: string, friend: string) {
	const playerId = await playerIdOf(t, friend);
	const rows = await as(t, viewer).query(api.friends.live, {});
	return rows.find((row) => row.playerId === playerId) ?? null;
}

/** The open room `viewer` sees for their friend `friend`, or null. */
async function roomOf(t: T, viewer: string, friend: string) {
	return (await liveOf(t, viewer, friend))?.room ?? null;
}

/** Every block `subject` placed, newest first, read a page at a time. */
async function blockedOf(t: T, subject: string) {
	const rows: FunctionReturnType<typeof api.friends.blocked>["page"] = [];
	let cursor: string | null = null;
	for (;;) {
		const result: FunctionReturnType<typeof api.friends.blocked> = await as(
			t,
			subject,
		).query(api.friends.blocked, {
			paginationOpts: { numItems: 50, cursor },
		});
		rows.push(...result.page);
		if (result.isDone) return rows;
		cursor = result.continueCursor;
	}
}

async function playerIdOf(t: T, subject: string) {
	return await t.run(async (ctx) => {
		const row = await ctx.db
			.query("playerProfiles")
			.withIndex("by_user", (q) => q.eq("userId", subject))
			.unique();
		if (!row) throw new Error(`no profile for ${subject}`);
		return row._id;
	});
}

async function befriend(t: T, a: string, b: string) {
	await request(t, a, b);
	await as(t, b).mutation(api.friends.respond, {
		playerId: await playerIdOf(t, a),
		accept: true,
		displayName: NAMES[b] ?? b,
	});
}

/** A solve of today's daily; `merged`, one a guest's device reported. */
async function solveDaily(
	t: T,
	subject: string,
	seconds: number,
	merged = false,
) {
	await t.run((ctx) =>
		ctx.db.insert("sudokuDailyResults", {
			userId: subject,
			date: TODAY,
			startedAt: Date.now(),
			solvedAt: Date.now(),
			seconds,
			counted: true,
			updatedAt: Date.now(),
			...(merged ? { mergedAt: Date.now() } : {}),
		}),
	);
}

/** Friends' times `subject` sees, or null while theirs is not checked. */
const timesSeenBy = async (t: T, subject: string) =>
	(
		await as(t, subject).query(api.friends.friendsToday, { date: TODAY })
	)?.friends.map((row) => `${row.name} ${row.seconds}`) ?? null;

/** A room `host` hosts, still open, and a seat for each of `players`. */
async function room(
	t: T,
	host: string,
	options: {
		status?: Doc<"gameSessions">["status"];
		gameType?: Doc<"gameSessions">["gameType"];
		locked?: boolean;
		players?: {
			userId: string;
			role?: "player" | "watcher";
			kickedAt?: number;
		}[];
	} = {},
) {
	return await t.run(async (ctx) => {
		const sessionId = await ctx.db.insert("gameSessions", {
			gameType: options.gameType ?? "hitster",
			status: options.status ?? "lobby",
			joinMode: "room",
			authPolicy: "signedInRequired",
			title: "Room",
			hostUserId: host,
			joinCode: `C${Math.floor(Math.random() * 1e5)}`,
			...(options.status === "completed" ? { endedAt: Date.now() } : {}),
			...(options.locked ? { locked: true } : {}),
		});
		const seats: Record<string, Id<"sessionParticipants">> = {};
		for (const player of [{ userId: host }, ...(options.players ?? [])]) {
			seats[player.userId] = await ctx.db.insert("sessionParticipants", {
				sessionId,
				userId: player.userId,
				displayName: NAMES[player.userId] ?? player.userId,
				role: player.userId === host ? "host" : (player.role ?? "player"),
				connected: true,
				lastSeen: Date.now(),
				...(player.kickedAt ? { kickedAt: player.kickedAt } : {}),
			});
		}
		await ctx.db.patch(sessionId, { hostParticipantId: seats[host] });
		// As `finishSession` does.
		if (options.status === "completed") await recordPlayedGame(ctx, sessionId);
		return { sessionId: sessionId as SessionId, seats };
	});
}

describe("friend requests", () => {
	it("excludes requests that can no longer be answered", async () => {
		const t = setup();
		await request(t, ANN, BOB);
		const ann = await playerIdOf(t, ANN);
		await t.run((ctx) => ctx.db.delete(ann));
		expect((await overview(t, BOB)).incoming).toEqual([]);
		expect(await as(t, BOB).query(api.friends.pendingCount, {})).toBe(0);
	});

	it("makes both players friends once the request is accepted", async () => {
		const t = setup();
		expect(await request(t, ANN, BOB)).toBe("sent");
		expect((await overview(t, ANN)).outgoing.map((r) => r.name)).toEqual([
			"Bob",
		]);
		expect((await overview(t, BOB)).incoming.map((r) => r.name)).toEqual([
			"Ann",
		]);

		await as(t, BOB).mutation(api.friends.respond, {
			playerId: await playerIdOf(t, ANN),
			accept: true,
			displayName: "Bob",
		});

		const ann = await overview(t, ANN);
		const bob = await overview(t, BOB);
		expect(await as(t, BOB).query(api.friends.pendingCount, {})).toBe(0);
		expect(ann.friends.map((f) => f.name)).toEqual(["Bob"]);
		expect(bob.friends.map((f) => f.name)).toEqual(["Ann"]);
		expect([ann.incoming, ann.outgoing, bob.incoming, bob.outgoing]).toEqual([
			[],
			[],
			[],
			[],
		]);
	});

	it("accepts at once when the other player already asked", async () => {
		const t = setup();
		await request(t, ANN, BOB);
		expect(await request(t, BOB, ANN)).toBe("friends");
		expect((await overview(t, ANN)).friends.map((f) => f.name)).toEqual([
			"Bob",
		]);
	});

	it("answers a wrong or own code without an error", async () => {
		const t = setup();
		const own = await codeOf(t, ANN);
		const send = (code: string) =>
			as(t, ANN).mutation(api.friends.sendRequest, {
				code,
				displayName: "Ann",
			});
		expect(await send("ZZZZZZ")).toBe("unknown");
		expect(await send("abc")).toBe("unknown");
		expect(await send(own.toLowerCase())).toBe("own");
	});

	it("limits friend codes to 10 tries an hour per account, wrong ones too", async () => {
		const t = setup();
		const bobCode = await codeOf(t, BOB);
		for (let i = 0; i < FRIEND_CODE_TRIES_PER_HOUR; i += 1) {
			await as(t, ANN).mutation(api.friends.sendRequest, {
				code: "ZZZZZZ",
				displayName: "Ann",
			});
		}
		await expectCode(
			as(t, ANN).mutation(api.friends.sendRequest, {
				code: bobCode,
				displayName: "Ann",
			}),
			"friendCodeTooMany",
		);
		// Another account has its own count.
		expect(await request(t, CAT, BOB)).toBe("sent");
		advance(60 * 60_000 + 1);
		expect(
			await as(t, ANN).mutation(api.friends.sendRequest, {
				code: bobCode,
				displayName: "Ann",
			}),
		).toBe("sent");
	});

	it("names a link's sharer only for a code and player id that belong together", async () => {
		const t = setup();
		const bob = await friendLinkOf(t, BOB);
		const cat = await friendLinkOf(t, CAT);
		const preview = (subject: string, code: string, from: string) =>
			as(t, subject).mutation(api.friends.previewLink, { code, from });

		expect(await preview(ANN, bob.code.toLowerCase(), bob.playerId)).toEqual({
			state: "person",
			name: "Bob",
			avatar: null,
			hue: null,
			friends: false,
		});
		// A code alone, or with someone else's id, names nobody.
		expect(await preview(ANN, bob.code, cat.playerId)).toEqual({
			state: "unknown",
		});
		expect(await preview(ANN, bob.code, "not-an-id")).toEqual({
			state: "unknown",
		});
		expect(await preview(ANN, bob.code, "x".repeat(65))).toEqual({
			state: "unknown",
		});
		expect(await preview(ANN, "ZZZZZZ", bob.playerId)).toEqual({
			state: "unknown",
		});
		// A link's code with more in it is refused, never cut down to a code.
		expect(await preview(ANN, `${bob.code}X`, bob.playerId)).toEqual({
			state: "unknown",
		});
		expect(await preview(ANN, ` ${bob.code}`, bob.playerId)).toEqual({
			state: "unknown",
		});
		expect(await preview(BOB, bob.code, bob.playerId)).toEqual({
			state: "own",
		});
		// Looking sends nothing.
		expect((await overview(t, BOB)).incoming).toEqual([]);

		await befriend(t, ANN, BOB);
		expect(await preview(ANN, bob.code, bob.playerId)).toMatchObject({
			state: "person",
			friends: true,
		});
	});

	it("hides a blocked sharer behind the same answer as a dead link", async () => {
		const t = setup();
		const bob = await friendLinkOf(t, BOB);
		await friendLinkOf(t, ANN);
		await as(t, BOB).mutation(api.friends.block, {
			playerId: await playerIdOf(t, ANN),
		});
		expect(
			await as(t, ANN).mutation(api.friends.previewLink, {
				code: bob.code,
				from: bob.playerId,
			}),
		).toEqual({ state: "unknown" });
	});

	it("counts each look towards the hourly friend code limit", async () => {
		const t = setup();
		const bob = await friendLinkOf(t, BOB);
		for (let i = 0; i < FRIEND_CODE_TRIES_PER_HOUR; i += 1) {
			await as(t, ANN).mutation(api.friends.previewLink, {
				code: "ZZZZZZ",
				from: bob.playerId,
			});
		}
		await expectCode(
			as(t, ANN).mutation(api.friends.previewLink, {
				code: bob.code,
				from: bob.playerId,
			}),
			"friendCodeTooMany",
		);
	});

	it("still makes a bare code for phone builds from before links named their sharer", async () => {
		const t = setup();
		const code = await as(t, ANN).mutation(api.friends.ensureCode, {
			displayName: "Ann",
		});
		expect((await friendLinkOf(t, ANN)).code).toBe(code);
		expect(await request(t, BOB, ANN)).toBe("sent");
	});

	it("gives the caller their own player id with their code", async () => {
		const t = setup();
		const ann = await friendLinkOf(t, ANN);
		expect(ann.playerId).toBe(await playerIdOf(t, ANN));
		expect((await overview(t, ANN)).playerId).toBe(ann.playerId);
	});

	it("refuses a request or an accept a full list could not show", async () => {
		const t = setup();
		await codeOf(t, BOB);
		await t.run(async (ctx) => {
			for (let i = 0; i < 200; i += 1) {
				await ctx.db.insert("friendLinks", {
					userId: BOB,
					otherUserId: `user_${i}`,
					state: "friends",
					since: Date.now(),
				});
			}
		});
		await request(t, BOB, ANN);
		await expectCode(
			as(t, ANN).mutation(api.friends.respond, {
				playerId: await playerIdOf(t, BOB),
				accept: true,
				displayName: "Ann",
			}),
			"friendListFull",
		);
		// Accepting by code answers instead, so the try still counts.
		expect(await request(t, ANN, BOB)).toBe("full");
		const tries = await t.run((ctx) =>
			ctx.db
				.query("friendCodeTries")
				.withIndex("by_user_at", (q) => q.eq("userId", ANN))
				.collect(),
		);
		expect(tries).toHaveLength(1);
	});

	it("declining or removing ends the request or the friendship on both sides", async () => {
		const t = setup();
		await request(t, ANN, BOB);
		await as(t, BOB).mutation(api.friends.respond, {
			playerId: await playerIdOf(t, ANN),
			accept: false,
			displayName: "Bob",
		});
		expect((await overview(t, ANN)).outgoing).toEqual([]);

		await befriend(t, ANN, BOB);
		await as(t, ANN).mutation(api.friends.remove, {
			playerId: await playerIdOf(t, BOB),
		});
		expect((await overview(t, BOB)).friends).toEqual([]);
		await expectCode(
			as(t, BOB).mutation(api.friends.respond, {
				playerId: await playerIdOf(t, ANN),
				accept: true,
				displayName: "Bob",
			}),
			"friendNotFound",
		);
	});

	it("shows a friend's open lobby with its code, and no code once it started", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const { sessionId } = await room(t, BOB);
		expect(await roomOf(t, ANN, BOB)).toEqual(
			expect.objectContaining({
				gameType: "hitster",
				joinCode: expect.any(String),
			}),
		);
		await t.run((ctx) => ctx.db.patch(sessionId, { status: "active" }));
		expect((await roomOf(t, ANN, BOB))?.joinCode).toBeNull();
	});

	it("shows a room in every game played with others, a quiz or a match too", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await room(t, BOB, { gameType: "live-quiz" });
		expect(await roomOf(t, ANN, BOB)).toMatchObject({
			gameType: "live-quiz",
			joinCode: expect.any(String),
		});
	});

	it("offers a two-seat game's share link only while its second seat is free", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const { shareToken } = await as(t, BOB).mutation(api.chess.create, {
			title: "Chess",
			displayName: "Bob",
			timeControl: "untimed",
			hostColor: "white",
		});
		expect(await roomOf(t, ANN, BOB)).toMatchObject({
			gameType: "chess",
			joinCode: null,
			shareToken,
		});
		// Cat takes the second seat; the game waits for its first move.
		await as(t, CAT).mutation(api.sessions.joinByToken, {
			shareToken: shareToken ?? "",
			displayName: "Cat",
		});
		expect(await roomOf(t, ANN, BOB)).toMatchObject({
			gameType: "chess",
			shareToken: null,
		});
	});

	it("leaves out a solo game: nobody can join it", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await room(t, BOB, { gameType: "sudoku" });
		expect(await roomOf(t, ANN, BOB)).toBeNull();
	});
});

describe("blocking", () => {
	it("ends the friendship and stops requests and invites from that player", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const { sessionId } = await room(t, BOB);
		await as(t, BOB).mutation(api.friends.invite, {
			sessionId,
			playerId: await playerIdOf(t, ANN),
		});
		expect(await as(t, ANN).query(api.friends.invites, {})).toHaveLength(1);

		await as(t, ANN).mutation(api.friends.block, {
			playerId: await playerIdOf(t, BOB),
		});

		expect((await overview(t, ANN)).friends).toEqual([]);
		expect((await overview(t, BOB)).friends).toEqual([]);
		expect(await as(t, ANN).query(api.friends.invites, {})).toEqual([]);
		// Bob's request reads as an unknown code, so the block never shows.
		expect(await request(t, BOB, ANN)).toBe("unknown");
		expect((await overview(t, ANN)).incoming).toEqual([]);
		await expectCode(
			as(t, BOB).mutation(api.friends.invite, {
				sessionId,
				playerId: await playerIdOf(t, ANN),
			}),
			"inviteNotAllowed",
		);
	});

	it("lists only the caller's own blocks, newest first", async () => {
		const t = setup();
		await codeOf(t, BOB);
		await codeOf(t, CAT);
		await codeOf(t, ANN);
		await as(t, ANN).mutation(api.friends.block, {
			playerId: await playerIdOf(t, BOB),
		});
		advance(60_000);
		await as(t, ANN).mutation(api.friends.block, {
			playerId: await playerIdOf(t, CAT),
		});
		// Dan's block on Ann is his alone.
		await codeOf(t, DAN);
		await as(t, DAN).mutation(api.friends.block, {
			playerId: await playerIdOf(t, ANN),
		});

		const blocked = await blockedOf(t, ANN);
		expect(blocked.map((row) => row.name)).toEqual(["Cat", "Bob"]);
		expect(blocked[0]).toMatchObject({ avatar: null, hue: null });
		expect(await blockedOf(t, BOB)).toEqual([]);
		expect((await blockedOf(t, DAN)).map((row) => row.name)).toEqual(["Ann"]);
	});

	it("unblocks without bringing back the friendship, and lets requests in again", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await as(t, ANN).mutation(api.friends.block, {
			playerId: await playerIdOf(t, BOB),
		});
		const [row] = await blockedOf(t, ANN);
		if (!row) throw new Error("Bob is not blocked");

		await as(t, ANN).mutation(api.friends.unblock, { blockId: row.blockId });

		expect(await blockedOf(t, ANN)).toEqual([]);
		expect((await overview(t, ANN)).friends).toEqual([]);
		expect((await overview(t, BOB)).friends).toEqual([]);
		expect(await request(t, BOB, ANN)).not.toBe("unknown");
		expect((await overview(t, ANN)).incoming.map((p) => p.name)).toEqual([
			"Bob",
		]);
		await as(t, ANN).mutation(api.friends.respond, {
			playerId: await playerIdOf(t, BOB),
			accept: true,
			displayName: "Ann",
		});
		const { sessionId } = await room(t, ANN);
		await as(t, ANN).mutation(api.friends.invite, {
			sessionId,
			playerId: await playerIdOf(t, BOB),
		});
		expect(await as(t, BOB).query(api.friends.invites, {})).toHaveLength(1);
	});

	it("reaches every block a page at a time, past 200", async () => {
		const t = setup();
		await codeOf(t, ANN);
		await t.run(async (ctx) => {
			for (let i = 0; i < 230; i++)
				await ctx.db.insert("blocks", {
					userId: ANN,
					blockedUserId: `user_${i}`,
					createdAt: Date.now() + i,
				});
		});
		await codeOf(t, BOB);
		advance(1000);
		await as(t, ANN).mutation(api.friends.block, {
			playerId: await playerIdOf(t, BOB),
		});
		const blocked = await blockedOf(t, ANN);
		expect(blocked).toHaveLength(231);
		expect(blocked[0]?.name).toBe("Bob");
		const page = await as(t, ANN).query(api.friends.blocked, {
			paginationOpts: { numItems: 500, cursor: null },
		});
		expect(page.page).toHaveLength(50);
	});

	it("never brings back an invite from before the block, however many there were", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const open = await room(t, BOB);
		const done = await room(t, BOB, { status: "completed" });
		await t.run(async (ctx) => {
			for (const [from, to] of [
				[BOB, ANN],
				[ANN, BOB],
			]) {
				await ctx.db.insert("roomInvites", {
					sessionId: open.sessionId,
					fromUserId: from,
					toUserId: to,
					createdAt: Date.now(),
				});
				for (let i = 1; i <= 250; i++)
					await ctx.db.insert("roomInvites", {
						sessionId: done.sessionId,
						fromUserId: from,
						toUserId: to,
						createdAt: Date.now() + i,
						dismissedAt: Date.now() + i,
					});
			}
		});
		expect(await as(t, ANN).query(api.friends.invites, {})).toHaveLength(1);
		await as(t, ANN).mutation(api.friends.block, {
			playerId: await playerIdOf(t, BOB),
		});
		const [row] = await blockedOf(t, ANN);
		if (!row) throw new Error("Bob is not blocked");

		await as(t, ANN).mutation(api.friends.unblock, { blockId: row.blockId });
		// Still clearing: the block holds and no longer lists.
		expect(await blockedOf(t, ANN)).toEqual([]);
		expect(await as(t, ANN).query(api.friends.invites, {})).toEqual([]);
		expect(await request(t, BOB, ANN)).toBe("unknown");

		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect(await t.run((ctx) => ctx.db.query("blocks").collect())).toEqual([]);
		expect(await t.run((ctx) => ctx.db.query("roomInvites").collect())).toEqual(
			[],
		);
		expect(await as(t, ANN).query(api.friends.invites, {})).toEqual([]);
	});

	it("keeps a block placed again while an unblock was still clearing", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const done = await room(t, BOB, { status: "completed" });
		await t.run(async (ctx) => {
			for (let i = 0; i < 250; i++)
				await ctx.db.insert("roomInvites", {
					sessionId: done.sessionId,
					fromUserId: BOB,
					toUserId: ANN,
					createdAt: Date.now() + i,
				});
		});
		const bob = await playerIdOf(t, BOB);
		await as(t, ANN).mutation(api.friends.block, { playerId: bob });
		const [row] = await blockedOf(t, ANN);
		if (!row) throw new Error("Bob is not blocked");
		await as(t, ANN).mutation(api.friends.unblock, { blockId: row.blockId });

		await as(t, ANN).mutation(api.friends.block, { playerId: bob });
		await t.finishAllScheduledFunctions(vi.runAllTimers);

		expect((await blockedOf(t, ANN)).map((r) => r.name)).toEqual(["Bob"]);
		expect(await request(t, BOB, ANN)).toBe("unknown");
	});

	it("pages past blocks still being lifted, with no empty page while more remain", async () => {
		const t = setup();
		await codeOf(t, ANN);
		await codeOf(t, BOB);
		await as(t, ANN).mutation(api.friends.block, {
			playerId: await playerIdOf(t, BOB),
		});
		// 120 newer blocks still being lifted sit before Bob's, mixed with two
		// active ones.
		await t.run(async (ctx) => {
			for (let i = 1; i <= 120; i++)
				await ctx.db.insert("blocks", {
					userId: ANN,
					blockedUserId: `user_${i}`,
					createdAt: Date.now() + i,
					...(i === 40 || i === 90 ? {} : { liftingAt: Date.now() }),
				});
		});
		const pages = [];
		let cursor: string | null = null;
		for (;;) {
			const result: FunctionReturnType<typeof api.friends.blocked> = await as(
				t,
				ANN,
			).query(api.friends.blocked, {
				paginationOpts: { numItems: 1, cursor },
			});
			pages.push(result.page.length);
			if (result.isDone) break;
			expect(result.page).not.toHaveLength(0);
			cursor = result.continueCursor;
		}
		expect(pages.slice(0, 3)).toEqual([1, 1, 1]);
		const blocked = await blockedOf(t, ANN);
		expect(blocked).toHaveLength(3);
		expect(blocked[2]?.name).toBe("Bob");
	});

	it("never lets a stale unblock of the old id lift a block placed again", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const done = await room(t, BOB, { status: "completed" });
		await t.run(async (ctx) => {
			for (let i = 0; i < 250; i++)
				await ctx.db.insert("roomInvites", {
					sessionId: done.sessionId,
					fromUserId: BOB,
					toUserId: ANN,
					createdAt: Date.now() + i,
				});
		});
		const bob = await playerIdOf(t, BOB);
		await as(t, ANN).mutation(api.friends.block, { playerId: bob });
		const [old] = await blockedOf(t, ANN);
		if (!old) throw new Error("Bob is not blocked");
		await as(t, ANN).mutation(api.friends.unblock, { blockId: old.blockId });
		await as(t, ANN).mutation(api.friends.block, { playerId: bob });
		const [fresh] = await blockedOf(t, ANN);
		expect(fresh?.blockId).not.toBe(old.blockId);

		// A delayed duplicate of the first unblock, before and after the lift.
		// Before: it leaves the old row to its scheduled run.
		await as(t, ANN).mutation(api.friends.unblock, { blockId: old.blockId });
		expect(
			(await t.run((ctx) => ctx.db.get(old.blockId)))?.liftingAt,
		).toBeDefined();
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		await as(t, ANN).mutation(api.friends.unblock, { blockId: old.blockId });

		const rows = await t.run((ctx) => ctx.db.query("blocks").collect());
		expect(rows.map((row) => row._id)).toEqual([fresh?.blockId]);
		expect(rows[0]?.liftingAt).toBeUndefined();
		expect((await blockedOf(t, ANN)).map((r) => r.name)).toEqual(["Bob"]);
		expect(await request(t, BOB, ANN)).toBe("unknown");
	});

	it("ignores an unblock of a lifted block or of someone else's", async () => {
		const t = setup();
		await codeOf(t, ANN);
		await codeOf(t, BOB);
		await as(t, BOB).mutation(api.friends.block, {
			playerId: await playerIdOf(t, ANN),
		});
		const [bobsBlock] = await blockedOf(t, BOB);
		if (!bobsBlock) throw new Error("Ann is not blocked");

		// Ann can't lift Bob's block on her.
		await as(t, ANN).mutation(api.friends.unblock, {
			blockId: bobsBlock.blockId,
		});
		expect(await blockedOf(t, BOB)).toHaveLength(1);

		await as(t, BOB).mutation(api.friends.unblock, {
			blockId: bobsBlock.blockId,
		});
		await as(t, BOB).mutation(api.friends.unblock, {
			blockId: bobsBlock.blockId,
		});
		expect(await blockedOf(t, BOB)).toEqual([]);
	});
});

describe("friends today", () => {
	it("stays hidden until you finish today's daily yourself", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await solveDaily(t, BOB, 300);
		expect(await timesSeenBy(t, ANN)).toBeNull();
		await solveDaily(t, ANN, 400);
		expect(await timesSeenBy(t, ANN)).toEqual(["Bob 300"]);
	});

	it("is hidden from declined, removed and blocked players", async () => {
		const t = setup();
		await solveDaily(t, ANN, 400);
		await solveDaily(t, BOB, 300);
		await solveDaily(t, CAT, 200);

		await request(t, BOB, ANN);
		await as(t, ANN).mutation(api.friends.respond, {
			playerId: await playerIdOf(t, BOB),
			accept: false,
			displayName: "Ann",
		});
		expect(await timesSeenBy(t, BOB)).toEqual([]);

		await befriend(t, ANN, BOB);
		await as(t, ANN).mutation(api.friends.remove, {
			playerId: await playerIdOf(t, BOB),
		});
		expect(await timesSeenBy(t, BOB)).toEqual([]);

		await befriend(t, ANN, CAT);
		expect(await timesSeenBy(t, CAT)).toEqual(["Ann 400"]);
		await as(t, ANN).mutation(api.friends.block, {
			playerId: await playerIdOf(t, CAT),
		});
		expect(await timesSeenBy(t, CAT)).toEqual([]);
	});

	it("counts only solves the server checked, not a guest device's word", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await befriend(t, ANN, CAT);
		await solveDaily(t, BOB, 300);
		await solveDaily(t, CAT, 1, true);
		await solveDaily(t, ANN, 400, true);
		expect(await timesSeenBy(t, ANN)).toBeNull();
		// Bob solved on the server; Cat's merged 1 second does not rank.
		expect(await timesSeenBy(t, BOB)).toEqual([]);
		await solveDaily(t, DAN, 500);
		await befriend(t, DAN, BOB);
		await befriend(t, DAN, CAT);
		expect(await timesSeenBy(t, DAN)).toEqual(["Bob 300"]);
	});

	it("keeps a checked time that a merged guest solve replaced", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await solveDaily(t, BOB, 300);
		await t.run((ctx) =>
			ctx.db.insert("sudokuDailyResults", {
				userId: ANN,
				date: TODAY,
				startedAt: Date.now(),
				solvedAt: Date.now(),
				seconds: 90,
				counted: true,
				mergedAt: Date.now(),
				checkedSeconds: 400,
				updatedAt: Date.now(),
			}),
		);
		expect(await timesSeenBy(t, ANN)).toEqual(["Bob 300"]);
		expect(await timesSeenBy(t, BOB)).toEqual(["Ann 400"]);
		// Ann ranks herself by the same checked time Bob sees.
		const own = await as(t, ANN).query(api.friends.friendsToday, {
			date: TODAY,
		});
		expect(own?.seconds).toBe(400);
	});

	it("shares nothing of an account part way through deleting its data", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await solveDaily(t, ANN, 400);
		await solveDaily(t, BOB, 300);
		await as(t, BOB).mutation(api.friends.setShareDailyTimes, { share: false });
		// A deletion batch ended after Bob's profile went, before his links.
		const bob = await playerIdOf(t, BOB);
		await t.run((ctx) => ctx.db.delete(bob));
		expect(await timesSeenBy(t, ANN)).toEqual([]);
	});

	it("shows nobody your times while sharing is off", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await befriend(t, ANN, CAT);
		await solveDaily(t, ANN, 400);
		await solveDaily(t, BOB, 300);
		await solveDaily(t, CAT, 200);
		await as(t, ANN).mutation(api.friends.setShareDailyTimes, { share: false });
		expect(await timesSeenBy(t, BOB)).toEqual([]);
		expect(await timesSeenBy(t, CAT)).toEqual([]);
		// Ann still sees theirs, fastest first.
		expect(await timesSeenBy(t, ANN)).toEqual(["Cat 200", "Bob 300"]);
		expect((await overview(t, ANN)).shareDailyTimes).toBe(false);
	});
});

describe("invites", () => {
	it.each([
		["card-games", "pesten"],
		["dice-games", "yatzy"],
	] as const)(
		"counts actionable items and names the %s table",
		async (gameType, gameId) => {
			const t = setup();
			await befriend(t, ANN, BOB);
			await request(t, CAT, ANN);
			const { sessionId } = await room(t, BOB, { gameType });
			await t.run((ctx) =>
				ctx.db.insert("cardGameStates", {
					sessionId,
					gameId,
					options: [],
					seats: [],
					status: "lobby",
					version: 1,
					createdAt: Date.now(),
					updatedAt: Date.now(),
				}),
			);
			await as(t, BOB).mutation(api.friends.invite, {
				sessionId,
				playerId: await playerIdOf(t, ANN),
			});
			const count = () => as(t, ANN).query(api.friends.pendingCount, {});
			expect(await count()).toBe(2);
			expect(await as(t, CAT).query(api.friends.pendingCount, {})).toBe(0);
			expect((await roomOf(t, ANN, BOB))?.variant).toBe(gameId);
			const [invite] = await as(t, ANN).query(api.friends.invites, {});
			expect(invite.variant).toBe(gameId);
			await as(t, ANN).mutation(api.friends.dismissInvite, {
				inviteId: invite.inviteId,
			});
			expect(await count()).toBe(1);
			await as(t, ANN).mutation(api.friends.respond, {
				playerId: await playerIdOf(t, CAT),
				accept: false,
				displayName: "Ann",
			});
			expect(await count()).toBe(0);
		},
	);

	it("lets a host invite a friend or a recent player, at most 10 an hour", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const others = Array.from(
			{ length: INVITES_PER_HOUR },
			(_, i) => `user_${i}`,
		);
		const finished = await room(t, ANN, {
			status: "completed",
			players: others.map((userId) => ({ userId })),
		});
		const open = await room(t, ANN);

		await as(t, ANN).mutation(api.friends.invite, {
			sessionId: open.sessionId,
			playerId: await playerIdOf(t, BOB),
		});
		// The same player again sends nothing new and is not counted.
		await as(t, ANN).mutation(api.friends.invite, {
			sessionId: open.sessionId,
			playerId: await playerIdOf(t, BOB),
		});
		for (const userId of others.slice(0, INVITES_PER_HOUR - 1)) {
			await as(t, ANN).mutation(api.friends.invite, {
				sessionId: open.sessionId,
				seatId: finished.seats[userId],
			});
		}
		await expectCode(
			as(t, ANN).mutation(api.friends.invite, {
				sessionId: open.sessionId,
				seatId: finished.seats[others[INVITES_PER_HOUR - 1]],
			}),
			"inviteTooMany",
		);

		const [invite] = await as(t, BOB).query(api.friends.invites, {});
		expect(invite).toEqual(
			expect.objectContaining({
				from: { name: "Ann", avatar: null, hue: null },
				gameType: "hitster",
				joinCode: expect.any(String),
			}),
		);
		await as(t, BOB).mutation(api.friends.dismissInvite, {
			inviteId: invite.inviteId,
		});
		expect(await as(t, BOB).query(api.friends.invites, {})).toEqual([]);
	});

	it("refuses a player who is neither a friend nor played with the host, and a non-host", async () => {
		const t = setup();
		const open = await room(t, ANN, { players: [{ userId: CAT }] });
		const watched = await room(t, BOB, {
			status: "completed",
			players: [{ userId: ANN, role: "watcher" }],
		});
		await codeOf(t, CAT);
		await expectCode(
			as(t, ANN).mutation(api.friends.invite, {
				sessionId: open.sessionId,
				playerId: await playerIdOf(t, CAT),
			}),
			"inviteNotAllowed",
		);
		// Ann only watched Bob's game.
		await expectCode(
			as(t, ANN).mutation(api.friends.invite, {
				sessionId: open.sessionId,
				seatId: watched.seats[BOB],
			}),
			"inviteNotAllowed",
		);
		await expectCode(
			as(t, CAT).mutation(api.friends.invite, {
				sessionId: open.sessionId,
				seatId: watched.seats[BOB],
			}),
			"inviteNotHost",
		);
	});

	it("counts dismissed invites towards the limit and never resends one", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const bob = await playerIdOf(t, BOB);
		const inviteBob = async (sessionId: SessionId) => {
			await as(t, ANN).mutation(api.friends.invite, {
				sessionId,
				playerId: bob,
			});
			const shown = await as(t, BOB).query(api.friends.invites, {});
			for (const { inviteId } of shown) {
				await as(t, BOB).mutation(api.friends.dismissInvite, { inviteId });
			}
			return shown.length;
		};
		const first = await room(t, ANN);
		expect(await inviteBob(first.sessionId)).toBe(1);
		// Dismissed: the same room is not sent again, and costs nothing.
		expect(await inviteBob(first.sessionId)).toBe(0);
		for (let i = 1; i < INVITES_PER_HOUR; i += 1) {
			expect(await inviteBob((await room(t, ANN)).sessionId)).toBe(1);
		}
		await expectCode(
			inviteBob((await room(t, ANN)).sessionId),
			"inviteTooMany",
		);
	});

	it("sends nothing to a player already in the room and refuses one removed from it", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await befriend(t, ANN, CAT);
		const open = await room(t, ANN);
		const invite = async (subject: string) =>
			await as(t, ANN).mutation(api.friends.invite, {
				sessionId: open.sessionId,
				playerId: await playerIdOf(t, subject),
			});
		expect(await invite(BOB)).toBe("sent");
		expect(await invite(BOB)).toBe("sent");
		expect(await as(t, BOB).query(api.friends.invites, {})).toHaveLength(1);
		expect(await as(t, BOB).query(api.friends.pendingCount, {})).toBe(1);
		// Bob joins: his invite is done with.
		const seat = await t.run((ctx) =>
			ctx.db.insert("sessionParticipants", {
				sessionId: open.sessionId,
				userId: BOB,
				displayName: "Bob",
				role: "player",
				connected: true,
				lastSeen: Date.now(),
			}),
		);
		expect(await as(t, BOB).query(api.friends.invites, {})).toEqual([]);
		expect(await as(t, BOB).query(api.friends.pendingCount, {})).toBe(0);
		await t.run((ctx) =>
			ctx.db.insert("sessionParticipants", {
				sessionId: open.sessionId,
				userId: CAT,
				displayName: "Cat",
				role: "player",
				connected: true,
				lastSeen: Date.now(),
			}),
		);
		expect(await invite(CAT)).toBe("inRoom");
		expect(await as(t, CAT).query(api.friends.invites, {})).toEqual([]);
		// Removed by the host: no way back in through an invite.
		await t.run((ctx) => ctx.db.patch(seat, { kickedAt: Date.now() }));
		await expectCode(invite(BOB), "inviteRemoved");
		expect(await as(t, BOB).query(api.friends.invites, {})).toEqual([]);
	});

	it("refuses a locked room, and a former host once hosting passed on", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const bob = await playerIdOf(t, BOB);
		const locked = await room(t, ANN, { locked: true });
		await expectCode(
			as(t, ANN).mutation(api.friends.invite, {
				sessionId: locked.sessionId,
				playerId: bob,
			}),
			"roomLocked",
		);
		const open = await room(t, ANN, { players: [{ userId: CAT }] });
		// Hosting passed to Cat's seat; `hostUserId` would still name Ann.
		await t.run((ctx) =>
			ctx.db.patch(open.sessionId, { hostParticipantId: open.seats[CAT] }),
		);
		await expectCode(
			as(t, ANN).mutation(api.friends.invite, {
				sessionId: open.sessionId,
				playerId: bob,
			}),
			"inviteNotHost",
		);
	});

	it("hides invites to rooms that are over", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const open = await room(t, ANN);
		await as(t, ANN).mutation(api.friends.invite, {
			sessionId: open.sessionId,
			playerId: await playerIdOf(t, BOB),
		});
		await t.run((ctx) => ctx.db.patch(open.sessionId, { status: "completed" }));
		expect(await as(t, BOB).query(api.friends.invites, {})).toEqual([]);
	});

	it("hides an invite while its room is locked, and shows it again after", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const open = await room(t, ANN);
		await as(t, ANN).mutation(api.friends.invite, {
			sessionId: open.sessionId,
			playerId: await playerIdOf(t, BOB),
		});
		await t.run((ctx) => ctx.db.patch(open.sessionId, { locked: true }));
		expect(await as(t, BOB).query(api.friends.invites, {})).toEqual([]);
		await t.run((ctx) => ctx.db.patch(open.sessionId, { locked: false }));
		expect(await as(t, BOB).query(api.friends.invites, {})).toHaveLength(1);
	});
});

describe("recent players", () => {
	it("lists who you finished a game with, without watchers, removed or blocked players", async () => {
		const t = setup();
		await room(t, ANN, {
			status: "completed",
			players: [
				{ userId: BOB },
				{ userId: CAT, role: "watcher" },
				{ userId: "user_kicked", kickedAt: Date.now() - 1 },
				{ userId: "user_blocked" },
			],
		});
		await room(t, ANN, { players: [{ userId: "user_open" }] });
		// Solo games since then do not push Bob out.
		for (let i = 0; i < 60; i += 1) await room(t, ANN, { status: "completed" });
		const recent = await as(t, ANN).query(api.friends.recentPlayers, {});
		const blocked = recent.find((r) => r.name === "user_blocked");
		if (!blocked) throw new Error("user_blocked is not a recent player");
		await as(t, ANN).mutation(api.friends.block, { seatId: blocked.seatId });
		expect(
			(await as(t, ANN).query(api.friends.recentPlayers, {})).map(
				(r) => r.name,
			),
		).toEqual(["Bob"]);
	});

	it("leaves out a player removed after the game, and puts the last game finished first", async () => {
		const t = setup();
		const early = await room(t, ANN, {
			status: "lobby",
			players: [{ userId: BOB }],
		});
		advance(60_000);
		await room(t, ANN, {
			status: "completed",
			players: [{ userId: CAT }, { userId: "user_kicked" }],
		});
		advance(60_000);
		// The room joined first finishes last.
		await t.run(async (ctx) => {
			await ctx.db.patch(early.sessionId, {
				status: "completed",
				endedAt: Date.now(),
			});
			await recordPlayedGame(ctx, early.sessionId);
		});
		await t.run(async (ctx) => {
			const kicked = await ctx.db
				.query("sessionParticipants")
				.withIndex("by_user", (q) => q.eq("userId", "user_kicked"))
				.first();
			if (kicked) await ctx.db.patch(kicked._id, { kickedAt: Date.now() });
		});
		expect(
			(await as(t, ANN).query(api.friends.recentPlayers, {})).map(
				(r) => r.name,
			),
		).toEqual(["Bob", "Cat"]);
	});
});

/** A Connect Four game `red` hosts against `yellow`, in play. */
async function duel(t: T, red: string, yellow: string) {
	const game = await room(t, red, {
		status: "active",
		gameType: "connect-four",
		players: [{ userId: yellow }],
	});
	const stateId = await t.run((ctx) =>
		ctx.db.insert("connectFourStates", {
			sessionId: game.sessionId,
			phase: "active",
			redParticipantId: game.seats[red],
			yellowParticipantId: game.seats[yellow],
			board: createConnectFourBoard(),
			activeColor: "red",
			createdAt: Date.now(),
			updatedAt: Date.now(),
		}),
	);
	return { ...game, stateId };
}

/** Ends a game the way every game does (`finishSession`). */
async function finish(t: T, game: Awaited<ReturnType<typeof duel>>) {
	// Past the frozen clock, which convex-test moves on by a microsecond for
	// each row written in the same millisecond.
	advance(1_000);
	await t.run((ctx) =>
		finishSession(
			ctx,
			{ _id: game.stateId, sessionId: game.sessionId },
			{ phase: "finished" },
			{ now: Date.now(), winners: [] },
		),
	);
}

const recentNames = async (t: T, subject: string) =>
	(await as(t, subject).query(api.friends.recentPlayers, {})).map(
		(row) => row.name,
	);

describe("invites to rooms that ended", () => {
	it("deletes a room's invites when it finishes or is called off", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await befriend(t, ANN, CAT);
		const game = await duel(t, ANN, CAT);
		const lobby = await room(t, ANN);
		for (const sessionId of [game.sessionId, lobby.sessionId]) {
			await as(t, ANN).mutation(api.friends.invite, {
				sessionId,
				playerId: await playerIdOf(t, BOB),
			});
		}
		const invites = () => t.run((ctx) => ctx.db.query("roomInvites").collect());
		expect(await invites()).toHaveLength(2);
		await finish(t, game);
		expect((await invites()).map((row) => row.sessionId)).toEqual([
			lobby.sessionId,
		]);
		await as(t, ANN).mutation(api.sessions.cancel, {
			sessionId: lobby.sessionId,
			hostParticipantId: lobby.seats[ANN],
		});
		expect(await invites()).toEqual([]);
	});

	it("keeps an open room's invite however many invites to ended rooms are newer", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const open = await room(t, ANN);
		await as(t, ANN).mutation(api.friends.invite, {
			sessionId: open.sessionId,
			playerId: await playerIdOf(t, BOB),
		});
		// More than the 200 invites the list reads, past the hourly limit.
		for (let i = 0; i < 205; i += 1) {
			advance(1_000);
			const lobby = await room(t, CAT);
			await t.run((ctx) =>
				ctx.db.insert("roomInvites", {
					sessionId: lobby.sessionId,
					fromUserId: CAT,
					toUserId: BOB,
					createdAt: Date.now(),
				}),
			);
			await as(t, CAT).mutation(api.sessions.cancel, {
				sessionId: lobby.sessionId,
				hostParticipantId: lobby.seats[CAT],
			});
		}
		const shown = await as(t, BOB).query(api.friends.invites, {});
		expect(shown.map((invite) => invite.from.name)).toEqual(["Ann"]);
		expect(await as(t, BOB).query(api.friends.pendingCount, {})).toBe(1);
	});

	it("deletes a big room's invites in more than one go", async () => {
		const t = setup();
		const lobby = await room(t, ANN);
		await t.run(async (ctx) => {
			for (let i = 0; i < 150; i += 1) {
				await ctx.db.insert("roomInvites", {
					sessionId: lobby.sessionId,
					fromUserId: ANN,
					toUserId: `user_${i}`,
					createdAt: Date.now(),
				});
			}
		});
		await as(t, ANN).mutation(api.sessions.cancel, {
			sessionId: lobby.sessionId,
			hostParticipantId: lobby.seats[ANN],
		});
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect(await t.run((ctx) => ctx.db.query("roomInvites").collect())).toEqual(
			[],
		);
	});

	it("keeps an invite sent after Play again while the last game's are still being deleted", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const game = await duel(t, ANN, CAT);
		await t.run(async (ctx) => {
			for (let i = 0; i < 150; i += 1) {
				await ctx.db.insert("roomInvites", {
					sessionId: game.sessionId,
					fromUserId: ANN,
					toUserId: `user_${i}`,
					createdAt: Date.now(),
				});
			}
		});
		await finish(t, game);
		// Play again before the scheduled call deletes the rest.
		advance(1_000);
		await t.run((ctx) => reopenSession(ctx, game.sessionId));
		await as(t, ANN).mutation(api.friends.invite, {
			sessionId: game.sessionId,
			playerId: await playerIdOf(t, BOB),
		});
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect(
			(await t.run((ctx) => ctx.db.query("roomInvites").collect())).map(
				(row) => row.toUserId,
			),
		).toEqual([BOB]);
	});

	it("forgets invites to a room that never ends after the retention window", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const stale = await room(t, ANN);
		await as(t, ANN).mutation(api.friends.invite, {
			sessionId: stale.sessionId,
			playerId: await playerIdOf(t, BOB),
		});
		advance(29 * 24 * 60 * 60_000);
		const newer = await room(t, ANN);
		await as(t, ANN).mutation(api.friends.invite, {
			sessionId: newer.sessionId,
			playerId: await playerIdOf(t, BOB),
		});
		advance(2 * 24 * 60 * 60_000);
		await t.mutation(internal.friends.pruneOldInvites, {});
		expect(
			(await t.run((ctx) => ctx.db.query("roomInvites").collect())).map(
				(row) => row.sessionId,
			),
		).toEqual([newer.sessionId]);
	});
});

describe("recent players' record", () => {
	it("finds the latest finished game after hundreds of newer seats", async () => {
		const t = setup();
		const long = await duel(t, ANN, BOB);
		// Ann takes 300+ seats in solo games while the long game goes on.
		for (let i = 0; i < 310; i += 1)
			await room(t, ANN, { status: "completed" });
		expect(await recentNames(t, ANN)).toEqual([]);
		await finish(t, long);
		expect(await recentNames(t, ANN)).toEqual(["Bob"]);
		expect(await recentNames(t, BOB)).toEqual(["Ann"]);
	});

	it("keeps the last opponent through Play again, for the list and invites", async () => {
		const t = setup();
		const game = await duel(t, ANN, BOB);
		await finish(t, game);
		await t.run((ctx) => reopenSession(ctx, game.sessionId));
		expect(await recentNames(t, ANN)).toEqual(["Bob"]);
		const [bob] = await as(t, ANN).query(api.friends.recentPlayers, {});
		const next = await room(t, ANN);
		expect(
			await as(t, ANN).mutation(api.friends.invite, {
				sessionId: next.sessionId,
				seatId: bob.seatId,
			}),
		).toBe("sent");
	});

	it("moves a rematch's players to its finish and leaves who sat it out", async () => {
		const t = setup();
		const first = await room(t, ANN, {
			status: "active",
			gameType: "connect-four",
			players: [{ userId: BOB }, { userId: CAT }],
		});
		const game = { ...(await duel(t, ANN, DAN)), ...first };
		await finish(t, game);
		advance(60_000);
		const other = await duel(t, ANN, DAN);
		await finish(t, other);
		expect(await recentNames(t, ANN)).toEqual(["Dan", "Bob", "Cat"]);
		advance(60_000);
		await t.run((ctx) => reopenSession(ctx, first.sessionId));
		// Cat sits the rematch out.
		await t.run((ctx) =>
			ctx.db.patch(first.seats[CAT], { kickedAt: Date.now() }),
		);
		await finish(t, game);
		expect(await recentNames(t, ANN)).toEqual(["Bob", "Dan"]);
		const rows = await t.run((ctx) =>
			ctx.db
				.query("playedGames")
				.withIndex("by_session", (q) => q.eq("sessionId", first.sessionId))
				.collect(),
		);
		const ended = Object.fromEntries(
			rows.map((row) => [row.userId, row.endedAt]),
		);
		expect(ended[ANN]).toBe(ended[BOB]);
		expect(ended[CAT]).toBeLessThan(ended[ANN] ?? 0);
	});

	it("still lists a game finished before the record, before the backfill reaches it", async () => {
		const t = setup();
		const recorded = await duel(t, ANN, CAT);
		await finish(t, recorded);
		advance(60_000);
		const game = await duel(t, ANN, BOB);
		// Finished before this deploy: no record yet.
		await t.run((ctx) =>
			ctx.db.patch(game.sessionId, {
				status: "completed",
				endedAt: Date.now(),
			}),
		);
		expect(await recentNames(t, ANN)).toEqual(["Cat", "Bob"]);
		const bob = (await as(t, ANN).query(api.friends.recentPlayers, {}))[1];
		const next = await room(t, ANN);
		expect(
			await as(t, ANN).mutation(api.friends.invite, {
				sessionId: next.sessionId,
				seatId: bob.seatId,
			}),
		).toBe("sent");
	});

	it("adds a guest who signs in and claims their seat in a finished game", async () => {
		const t = setup();
		const guestId = guestIdOf("recent-guest");
		const game = await duel(t, ANN, BOB);
		await t.run((ctx) =>
			ctx.db.patch(game.seats[BOB], { userId: undefined, guestId }),
		);
		await finish(t, game);
		expect(await recentNames(t, ANN)).toEqual([]);
		await as(t, BOB).mutation(api.profile.claimGuest, {
			expectedSubject: BOB,
			guestId,
			cursor: null,
		});
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect(await recentNames(t, ANN)).toEqual(["Bob"]);
		expect(await recentNames(t, BOB)).toEqual(["Ann"]);
	});
});

describe("backfill", () => {
	it("records games finished before the record, deletes invites to ended rooms, and changes nothing the second time", async () => {
		const t = setup();
		migrationsComponent.register(t);
		await befriend(t, ANN, BOB);
		const game = await duel(t, ANN, BOB);
		const open = await room(t, ANN);
		for (const sessionId of [game.sessionId, open.sessionId]) {
			await as(t, ANN).mutation(api.friends.invite, {
				sessionId,
				playerId: await playerIdOf(t, BOB),
			});
		}
		// Finished before this deploy: no record, its invite left behind.
		await t.run((ctx) =>
			ctx.db.patch(game.sessionId, {
				status: "completed",
				endedAt: Date.now(),
			}),
		);
		// Listed from the seats until the backfill records it.
		expect(await recentNames(t, ANN)).toEqual(["Bob"]);
		const snapshot = () =>
			t.run(async (ctx) => ({
				played: (await ctx.db.query("playedGames").collect()).map(
					({ userId, sessionId, seatId, players, endedAt }) => ({
						userId,
						sessionId,
						seatId,
						players,
						endedAt,
					}),
				),
				invites: (await ctx.db.query("roomInvites").collect()).map(
					(row) => row.sessionId,
				),
			}));
		const run = () =>
			t.run(async (ctx) => {
				for (const migration of [
					internal.migrations.backfillPlayedGames,
					internal.migrations.deleteEndedRoomInvites,
				]) {
					// From the start each time, so the second run reads every row again.
					await runToCompletion(ctx, components.migrations, migration, {
						cursor: null,
					});
				}
			});
		await run();
		const after = await snapshot();
		expect(after.played.map((row) => row.userId).sort()).toEqual([ANN, BOB]);
		expect(after.invites).toEqual([open.sessionId]);
		expect(await recentNames(t, ANN)).toEqual(["Bob"]);
		await run();
		expect(await snapshot()).toEqual(after);
	});
});

describe("overview for older phone builds", () => {
	it("still gives each friend's room and turn with the list", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const lobby = await room(t, BOB);
		const result = await as(t, ANN).query(api.friends.overview, {});
		const joinCode = await t.run(
			async (ctx) => (await ctx.db.get(lobby.sessionId))?.joinCode,
		);
		expect(result?.friends).toEqual([
			expect.objectContaining({
				name: "Bob",
				room: expect.objectContaining({ joinCode }),
				yourTurn: null,
			}),
		]);
		expect(await liveOf(t, ANN, BOB)).toEqual({
			playerId: await playerIdOf(t, BOB),
			room: result?.friends[0]?.room,
			yourTurn: null,
		});
	});
});

describe("friends' rooms", () => {
	it("shows the room a friend was last seen in, not their newest", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const lobby = await room(t, BOB);
		advance(60_000);
		// A newer game Bob left open and walked away from.
		const abandoned = await room(t, CAT, { players: [{ userId: BOB }] });
		await t.run((ctx) =>
			ctx.db.patch(abandoned.seats[BOB], { lastSeen: Date.now() - 120_000 }),
		);
		const joinCode = await t.run(
			async (ctx) => (await ctx.db.get(lobby.sessionId))?.joinCode,
		);
		expect((await roomOf(t, ANN, BOB))?.joinCode).toBe(joinCode);
	});
});

describe("your turn", () => {
	/** A started Pesten table: Ann in seat 0, Bob in seat 1, Ann to play. */
	async function table(t: T) {
		const { sessionId, seats } = await room(t, ANN, {
			gameType: "card-games",
			status: "active",
			players: [{ userId: BOB }],
		});
		const game = CARD_ENGINE.create("pesten", [], 2, () => 0.5, 0);
		const tableId = await t.run((ctx) =>
			ctx.db.insert("cardGameStates", {
				sessionId,
				gameId: "pesten",
				options: [],
				seats: [ANN, BOB].map((userId) => ({
					participantId: seats[userId],
					secret: "s",
					autopilot: false,
				})),
				status: "playing",
				game,
				version: 1,
				createdAt: Date.now(),
				updatedAt: Date.now(),
			}),
		);
		const patchGame = (patch: Record<string, unknown>) =>
			t.run(async (ctx) => {
				const row = await ctx.db.get(tableId);
				await ctx.db.patch(tableId, { game: { ...row?.game, ...patch } });
			});
		return { sessionId, tableId, patchGame };
	}

	const turnOf = async (t: T, subject: string) => {
		const live = await as(t, subject).query(api.friends.live, {});
		return (await overview(t, subject)).friends.map(
			(friend) =>
				live.find((row) => row.playerId === friend.playerId)?.yourTurn ?? null,
		);
	};

	it("shows the table on the friend's row while it waits on you, and only then", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const { sessionId, patchGame } = await table(t);
		expect(await turnOf(t, ANN)).toEqual([
			{ sessionId, gameType: "card-games", variant: "pesten" },
		]);
		expect(await turnOf(t, BOB)).toEqual([null]);
		await patchGame({ turn: 1 });
		expect(await turnOf(t, ANN)).toEqual([null]);
		expect(await turnOf(t, BOB)).toEqual([
			{ sessionId, gameType: "card-games", variant: "pesten" },
		]);
	});

	it("shows nothing once the game is over, or with the computer on your seat", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const { sessionId, tableId, patchGame } = await table(t);
		await patchGame({ phase: "finished" });
		expect(await turnOf(t, ANN)).toEqual([null]);
		await patchGame({ phase: "playing" });
		await t.run(async (ctx) => {
			const row = await ctx.db.get(tableId);
			if (!row) return;
			await ctx.db.patch(tableId, {
				seats: row.seats.map((seat, index) => ({
					...seat,
					autopilot: index === 0,
				})),
			});
		});
		expect(await turnOf(t, ANN)).toEqual([null]);
		await t.run(async (ctx) => {
			const row = await ctx.db.get(tableId);
			if (!row) return;
			await ctx.db.patch(tableId, {
				seats: row.seats.map((seat) => ({ ...seat, autopilot: false })),
			});
		});
		expect(await turnOf(t, ANN)).toEqual([
			expect.objectContaining({ sessionId }),
		]);
		await t.run((ctx) => ctx.db.patch(sessionId, { status: "completed" }));
		expect(await turnOf(t, ANN)).toEqual([null]);
	});

	it("keeps a long game's turn behind many quicker games played since", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const { sessionId } = await table(t);
		for (let game = 0; game < 12; game++) {
			await room(t, ANN, { gameType: "beat-the-clock", status: "completed" });
		}
		expect(await turnOf(t, ANN)).toEqual([
			expect.objectContaining({ sessionId }),
		]);
	});

	it("names a game the phone offers over a newer web-only one", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const pesten = await table(t);
		const four = await room(t, ANN, {
			gameType: "connect-four",
			status: "active",
			players: [{ userId: BOB }],
		});
		await t.run((ctx) =>
			ctx.db.insert("connectFourStates", {
				sessionId: four.sessionId,
				phase: "active",
				redParticipantId: four.seats[ANN],
				yellowParticipantId: four.seats[BOB],
				board: createConnectFourBoard(),
				activeColor: "red",
				createdAt: Date.now(),
				updatedAt: Date.now(),
			}),
		);
		expect(await turnOf(t, ANN)).toEqual([
			expect.objectContaining({ sessionId: pesten.sessionId }),
		]);
		await t.run((ctx) =>
			ctx.db.patch(pesten.sessionId, { status: "completed" }),
		);
		expect(await turnOf(t, ANN)).toEqual([
			{ sessionId: four.sessionId, gameType: "connect-four", variant: null },
		]);
	});

	it("says whose turn it is in a two-seat game, once both seats are taken", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		const { sessionId, seats } = await room(t, ANN, {
			gameType: "backgammon",
			status: "active",
			players: [{ userId: BOB }],
		});
		const { used: _, ...opening } = createInitialBackgammonState();
		const stateId = await t.run((ctx) =>
			ctx.db.insert("backgammonGameStates", {
				sessionId,
				phase: "waiting",
				whiteParticipantId: seats[ANN],
				...opening,
				usedDice: [],
				createdAt: Date.now(),
				updatedAt: Date.now(),
			}),
		);
		expect(await turnOf(t, ANN)).toEqual([null]);
		await t.run((ctx) =>
			ctx.db.patch(stateId, {
				phase: "active",
				blackParticipantId: seats[BOB],
			}),
		);
		expect(await turnOf(t, ANN)).toEqual([
			{ sessionId, gameType: "backgammon", variant: null },
		]);
		expect(await turnOf(t, BOB)).toEqual([null]);
		await t.run((ctx) => ctx.db.patch(stateId, { activeColor: "black" }));
		expect(await turnOf(t, ANN)).toEqual([null]);
		expect(await turnOf(t, BOB)).toEqual([
			{ sessionId, gameType: "backgammon", variant: null },
		]);
		await t.run((ctx) => ctx.db.patch(stateId, { phase: "finished" }));
		expect(await turnOf(t, BOB)).toEqual([null]);
	});

	it("shows nothing on a friend who is not at that table, or was removed from it", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await befriend(t, ANN, CAT);
		const { sessionId } = await table(t);
		const [bob, cat] = await turnOf(t, ANN);
		expect(bob).toEqual(expect.objectContaining({ sessionId }));
		expect(cat).toBeNull();
		await t.run(async (ctx) => {
			const seat = await ctx.db
				.query("sessionParticipants")
				.withIndex("by_session_user", (q) =>
					q.eq("sessionId", sessionId).eq("userId", BOB),
				)
				.first();
			if (seat) await ctx.db.patch(seat._id, { kickedAt: Date.now() });
		});
		expect(await turnOf(t, ANN)).toEqual([null, null]);
	});
});

describe("signed out", () => {
	it("refuses every change and shows nothing", async () => {
		const t = setup();
		await codeOf(t, ANN);
		const ann = await playerIdOf(t, ANN);
		const open = await room(t, ANN);
		const inviteId = await t.run((ctx) =>
			ctx.db.insert("roomInvites", {
				sessionId: open.sessionId,
				fromUserId: ANN,
				toUserId: BOB,
				createdAt: Date.now(),
			}),
		);
		const blockId = await t.run((ctx) =>
			ctx.db.insert("blocks", {
				userId: ANN,
				blockedUserId: BOB,
				createdAt: Date.now(),
			}),
		);
		const changes = [
			t.mutation(api.friends.ensureFriendLink, { displayName: "X" }),
			t.mutation(api.friends.ensureCode, { displayName: "X" }),
			t.mutation(api.friends.sendRequest, { code: "ZZZZZZ", displayName: "X" }),
			t.mutation(api.friends.previewLink, { code: "ZZZZZZ", from: ann }),
			t.mutation(api.friends.respond, {
				playerId: ann,
				accept: true,
				displayName: "X",
			}),
			t.mutation(api.friends.remove, { playerId: ann }),
			t.mutation(api.friends.block, { playerId: ann }),
			t.mutation(api.friends.setShareDailyTimes, { share: false }),
			t.mutation(api.friends.invite, {
				sessionId: open.sessionId,
				playerId: ann,
			}),
			t.mutation(api.friends.dismissInvite, { inviteId }),
			t.mutation(api.friends.unblock, { blockId }),
		];
		for (const change of changes) await expectCode(change, "signInRequired");
		expect(await t.query(api.friends.list, {})).toBeNull();
		expect(await t.query(api.friends.overview, {})).toBeNull();
		expect(await t.query(api.friends.live, {})).toEqual([]);
		expect(await t.query(api.friends.recentPlayers, {})).toEqual([]);
		expect(await t.query(api.friends.invites, {})).toEqual([]);
		expect(
			(
				await t.query(api.friends.blocked, {
					paginationOpts: { numItems: 10, cursor: null },
				})
			).page,
		).toEqual([]);
		expect(await t.query(api.friends.pendingCount, {})).toBe(0);
		expect(await t.query(api.friends.friendsToday, { date: TODAY })).toBeNull();
	});
});

describe("account data", () => {
	it("exports the account's own friend rows without the other person, and deletes both sides", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await request(t, ANN, CAT);
		const open = await room(t, BOB);
		await as(t, BOB).mutation(api.friends.invite, {
			sessionId: open.sessionId,
			playerId: await playerIdOf(t, ANN),
		});
		await as(t, CAT).mutation(api.friends.block, {
			playerId: await playerIdOf(t, ANN),
		});
		await finish(t, await duel(t, BOB, ANN));
		const playedByAnn = await t.run(
			async (ctx) =>
				(
					await ctx.db
						.query("playedGames")
						.withIndex("by_user_ended", (q) => q.eq("userId", ANN))
						.collect()
				).length,
		);
		expect(playedByAnn).toBe(1);

		const exported = await collectAccountExport((cursor) =>
			as(t, ANN).query(api.account.exportMyData, { cursor }),
		);
		expect(exported.friendLinks).toEqual([
			{ state: "friends", since: expect.any(Number) },
		]);
		expect(JSON.stringify(exported)).not.toContain(BOB);
		expect(exported.playerProfiles).toEqual([
			expect.objectContaining({ displayName: "Ann" }),
		]);

		// The open room is Bob's, so Ann's deletion is not held back by it.
		let done = false;
		while (!done) {
			({ done } = await as(t, ANN).mutation(api.account.deleteMyData, {
				expectedSubject: ANN,
			}));
		}
		const left = async () =>
			await t.run(async (ctx) => {
				const mentionsAnn = (row: Record<string, unknown>) =>
					Object.values(row).includes(ANN);
				return {
					played: (await ctx.db.query("playedGames").collect()).filter(
						mentionsAnn,
					).length,
					links: (await ctx.db.query("friendLinks").collect()).filter(
						mentionsAnn,
					),
					invites: (await ctx.db.query("roomInvites").collect()).filter(
						mentionsAnn,
					),
					blocks: (await ctx.db.query("blocks").collect()).filter(mentionsAnn)
						.length,
					tries: (await ctx.db.query("friendCodeTries").collect()).filter(
						mentionsAnn,
					).length,
				};
			});
		// Ann keeps her sign-in, so Cat's block on her stays, and so do her
		// tries of the last hour, until they no longer count.
		expect(await left()).toEqual({
			played: 0,
			links: [],
			invites: [],
			blocks: 1,
			tries: 2,
		});
		expect((await overview(t, BOB)).friends).toEqual([]);
		// Bob's record of the game keeps Ann's seat, which no longer names her.
		expect(await recentNames(t, BOB)).toEqual([]);
		expect(await request(t, ANN, CAT)).toBe("unknown");

		advance(2 * 60 * 60_000);
		await t.mutation(internal.friends.pruneRateLogs, { userId: ANN });
		expect((await left()).tries).toBe(0);

		// Once her Clerk user is gone, the block on her goes too.
		await t.mutation(internal.account.purgeDeletedUser, { userId: ANN });
		expect(await left()).toEqual({
			played: 0,
			links: [],
			invites: [],
			blocks: 0,
			tries: 0,
		});
	});
});
