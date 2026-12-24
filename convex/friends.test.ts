import { collectAccountExport } from "@arcadeclub/core/account-export";
import {
	FRIEND_CODE_TRIES_PER_HOUR,
	INVITES_PER_HOUR,
} from "@arcadeclub/core/friends";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
	advance,
	expectCode,
	freezeClock,
	type SessionId,
	setup,
	type T,
} from "./test.helpers";

freezeClock();

const ANN = "user_ann";
const BOB = "user_bob";
const CAT = "user_cat";
const NAMES: Record<string, string> = {
	[ANN]: "Ann",
	[BOB]: "Bob",
	[CAT]: "Cat",
};
const TODAY = "2026-01-01";

const as = (t: T, subject: string) => t.withIdentity({ subject });

async function codeOf(t: T, subject: string) {
	return await as(t, subject).mutation(api.friends.ensureCode, {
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
	const result = await as(t, subject).query(api.friends.overview, {});
	if (!result) throw new Error("signed out");
	return result;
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

async function solveDaily(t: T, subject: string, seconds: number) {
	await t.run((ctx) =>
		ctx.db.insert("sudokuDailyResults", {
			userId: subject,
			date: TODAY,
			startedAt: Date.now(),
			solvedAt: Date.now(),
			seconds,
			counted: true,
			updatedAt: Date.now(),
		}),
	);
}

const timesSeenBy = async (t: T, subject: string) =>
	(await as(t, subject).query(api.friends.friendsToday, { date: TODAY })).map(
		(row) => `${row.name} ${row.seconds}`,
	);

/** A room `host` hosts, still open, and a seat for each of `players`. */
async function room(
	t: T,
	host: string,
	options: {
		status?: Doc<"gameSessions">["status"];
		players?: {
			userId: string;
			role?: "player" | "watcher";
			kickedAt?: number;
		}[];
	} = {},
) {
	return await t.run(async (ctx) => {
		const sessionId = await ctx.db.insert("gameSessions", {
			gameType: "hitster",
			status: options.status ?? "lobby",
			joinMode: "room",
			authPolicy: "signedInRequired",
			title: "Room",
			hostUserId: host,
			joinCode: `C${Math.floor(Math.random() * 1e5)}`,
			...(options.status === "completed" ? { endedAt: Date.now() } : {}),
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
		return { sessionId: sessionId as SessionId, seats };
	});
}

describe("friend requests", () => {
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
		const [friend] = (await overview(t, ANN)).friends;
		expect(friend.room).toEqual(
			expect.objectContaining({
				gameType: "hitster",
				joinCode: expect.any(String),
			}),
		);
		await t.run((ctx) => ctx.db.patch(sessionId, { status: "active" }));
		expect((await overview(t, ANN)).friends[0].room?.joinCode).toBeNull();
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
});

describe("friends today", () => {
	it("stays hidden until you finish today's daily yourself", async () => {
		const t = setup();
		await befriend(t, ANN, BOB);
		await solveDaily(t, BOB, 300);
		expect(await timesSeenBy(t, ANN)).toEqual([]);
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
		const left = await t.run(async (ctx) => ({
			links: await ctx.db.query("friendLinks").collect(),
			blocks: await ctx.db.query("blocks").collect(),
			invites: await ctx.db.query("roomInvites").collect(),
			tries: await ctx.db.query("friendCodeTries").collect(),
		}));
		const mentionsAnn = (row: Record<string, unknown>) =>
			Object.values(row).includes(ANN);
		expect(
			[...left.links, ...left.blocks, ...left.invites, ...left.tries].filter(
				mentionsAnn,
			),
		).toEqual([]);
		expect((await overview(t, BOB)).friends).toEqual([]);
	});
});
