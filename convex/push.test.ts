import { collectAccountExport } from "@arcadeclub/core/account-export";
import { PUSH_AWAY_MS, PUSH_REPEAT_MS } from "@arcadeclub/core/push";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
	advance,
	arrange,
	expectCode,
	fixRandom,
	freezeClock,
	guestIdOf,
	HOST_USER,
	HOSTED,
	type ParticipantId,
	type SessionId,
	seatSecretOf,
	setup,
	shareTokenOf,
	signedInHost,
	type T,
} from "./test.helpers";

freezeClock();

const BOB = "user_bob";
const HOST_TOKEN = "ExponentPushToken[host-phone]";
const BOB_TOKEN = "ExponentPushToken[bob-phone]";
const HOST_SESSION = "sess_host1";
const BOB_SESSION = "sess_bob1";

type Sent = { to: string; title: string; body: string; data: unknown };

type Job = {
	_id: string;
	name: string;
	args: unknown[];
	scheduledTime: number;
};

async function jobs(t: T, name: string) {
	const all = (await t.run((ctx) =>
		ctx.db.system.query("_scheduled_functions").collect(),
	)) as unknown as Job[];
	return all.filter((job) => job.name.includes(name));
}

/** Every push handed to delivery so far, in order. */
async function sentPushes(t: T) {
	return (await jobs(t, "sendPush")).flatMap(
		(job) => (job.args[0] as { messages: Sent[] }).messages,
	);
}

const COMMIT_DRIFT_MS = 50;

/** The turn checks already run by `wait`, per test. */
let ran = new Set<string>();

beforeEach(() => {
	ran = new Set();
});

const as = (t: T, subject: string) => t.withIdentity({ subject });

async function register(
	t: T,
	subject: string,
	token: string,
	sessionId: string,
	locale: "en" | "nl" = "en",
) {
	await as(t, subject).mutation(api.push.registerDevice, {
		token,
		platform: "ios",
		locale,
		sessionId,
	});
}

async function tokensOf(t: T, subject: string) {
	return await t.run(async (ctx) =>
		(
			await ctx.db
				.query("pushTokens")
				.withIndex("by_user", (q) => q.eq("userId", subject))
				.collect()
		).map((row) => row.token),
	);
}

/** Lets `ms` pass, running the turn checks that fall due on the way, as the scheduler would. */
async function wait(t: T, ms: number) {
	advance(ms);
	// convex-test stamps each commit a few milliseconds past the frozen clock.
	const until = Date.now() + COMMIT_DRIFT_MS;
	for (;;) {
		const due = (await jobs(t, "checkTurn")).filter(
			(job) => !ran.has(job._id) && job.scheduledTime <= until,
		);
		if (due.length === 0) return;
		for (const job of due) {
			ran.add(job._id);
			await t.mutation(internal.push.checkTurn, job.args[0] as never);
		}
	}
}

/** A backgammon match between the host (white) and Bob (black), both accounts. */
async function match(t: T) {
	const { sessionId, participantId: white } = await signedInHost(t).mutation(
		api.backgammon.create,
		HOSTED,
	);
	const { participantId: black } = await as(t, BOB).mutation(
		api.sessions.joinByToken,
		{ shareToken: await shareTokenOf(t, sessionId), displayName: "Bob" },
	);
	return { sessionId, white, black };
}

async function heartbeat(t: T, subject: string, participantId: ParticipantId) {
	await as(t, subject).mutation(api.sessions.heartbeat, { participantId });
}

/** White has rolled and played: ending the turn leaves it to Bob. */
async function passTurnToBob(t: T, sessionId: SessionId, white: ParticipantId) {
	const board = await t.run(async (ctx) =>
		ctx.db
			.query("backgammonGameStates")
			.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
			.unique(),
	);
	if (!board) throw new Error("no board");
	fixRandom(0);
	await signedInHost(t).mutation(api.backgammon.rollDice, {
		sessionId,
		participantId: white,
	});
	vi.restoreAllMocks();
	// Every die used, so the turn may end.
	await arrange(t, board._id, { usedDice: [1, 1, 1, 1] });
	await signedInHost(t).mutation(api.backgammon.endTurn, {
		sessionId,
		participantId: white,
	});
}

describe("registerDevice and releaseDevice", () => {
	it("keeps one row per token, moving it to whoever registers it last", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN, HOST_SESSION);
		await register(t, HOST_USER, HOST_TOKEN, HOST_SESSION, "nl");
		expect(await tokensOf(t, HOST_USER)).toEqual([HOST_TOKEN]);
		await register(t, BOB, HOST_TOKEN, BOB_SESSION);
		expect(await tokensOf(t, HOST_USER)).toEqual([]);
		expect(await tokensOf(t, BOB)).toEqual([HOST_TOKEN]);
	});

	it("refuses a guest, a token that is not Expo's and a session that is not Clerk's", async () => {
		const t = setup();
		await expect(
			t.mutation(api.push.registerDevice, {
				token: HOST_TOKEN,
				platform: "ios",
				locale: "en",
				sessionId: HOST_SESSION,
			}),
		).rejects.toThrow();
		await expectCode(
			register(t, HOST_USER, "not-a-token", HOST_SESSION),
			"pushTokenInvalid",
		);
		await expectCode(
			register(t, HOST_USER, HOST_TOKEN, "session"),
			"pushTokenInvalid",
		);
	});

	it("releases a token on sign-out only with the session it registered under", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN, HOST_SESSION);
		await t.mutation(api.push.releaseDevice, {
			token: HOST_TOKEN,
			sessionId: "sess_other",
		});
		expect(await tokensOf(t, HOST_USER)).toEqual([HOST_TOKEN]);
		// Signed out already: no identity is needed.
		await t.mutation(api.push.releaseDevice, {
			token: HOST_TOKEN,
			sessionId: HOST_SESSION,
		});
		expect(await tokensOf(t, HOST_USER)).toEqual([]);
	});

	it("keeps an account's newest ten phones", async () => {
		const t = setup();
		for (let phone = 0; phone < 12; phone++) {
			advance(1);
			await register(
				t,
				HOST_USER,
				`ExponentPushToken[p${phone}]`,
				HOST_SESSION,
			);
		}
		const tokens = await tokensOf(t, HOST_USER);
		expect(tokens).toHaveLength(10);
		expect(tokens).not.toContain("ExponentPushToken[p0]");
		expect(tokens).not.toContain("ExponentPushToken[p1]");
	});
});

describe("settings", () => {
	it("starts with every switch on and turns one off on its own", async () => {
		const t = setup();
		expect(await t.query(api.push.settings, {})).toBeNull();
		expect(await as(t, BOB).query(api.push.settings, {})).toEqual({
			turn: true,
			roomJoin: true,
			invite: true,
			friendRequest: true,
		});
		await as(t, BOB).mutation(api.push.setSetting, {
			event: "turn",
			on: false,
		});
		expect(await as(t, BOB).query(api.push.settings, {})).toEqual({
			turn: false,
			roomJoin: true,
			invite: true,
			friendRequest: true,
		});
	});
});

describe("turn pushes", () => {
	it("pushes the player to move once they have been away a minute, in their phone's language", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN, BOB_SESSION, "nl");
		const { sessionId, white } = await match(t);
		advance(PUSH_AWAY_MS + 1);
		await passTurnToBob(t, sessionId, white);
		await wait(t, PUSH_AWAY_MS + 1_000);
		expect(await sentPushes(t)).toEqual([
			{
				to: BOB_TOKEN,
				title: "Jij bent aan de beurt",
				body: "Backgammon wacht op je.",
				data: { target: { kind: "game", gameType: "backgammon", sessionId } },
				sound: "default",
			},
		]);
	});

	it("sends nothing while the player is looking at the game, then pushes once they leave", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN, BOB_SESSION);
		const { sessionId, white, black } = await match(t);
		await passTurnToBob(t, sessionId, white);
		// Bob's screen keeps sending heartbeats for two minutes.
		for (let beat = 0; beat < 6; beat++) {
			await wait(t, 20_000);
			await heartbeat(t, BOB, black);
		}
		expect(await sentPushes(t)).toEqual([]);
		// Then he puts the phone away.
		await wait(t, PUSH_AWAY_MS + 2_000);
		expect((await sentPushes(t)).map((push) => push.to)).toEqual([BOB_TOKEN]);
	});

	it("pushes at most once per game per ten minutes", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN, BOB_SESSION);
		const { sessionId, white } = await match(t);
		const board = await t.run(async (ctx) =>
			ctx.db
				.query("backgammonGameStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
				.unique(),
		);
		if (!board) throw new Error("no board");
		await passTurnToBob(t, sessionId, white);
		await wait(t, PUSH_AWAY_MS + 1_000);
		expect(await sentPushes(t)).toHaveLength(1);
		// The turn comes back to Bob a few minutes later.
		await arrange(t, board._id, { activeColor: "white", dice: [] });
		await passTurnToBob(t, sessionId, white);
		await wait(t, PUSH_AWAY_MS + 1_000);
		expect(await sentPushes(t)).toHaveLength(1);
		advance(PUSH_REPEAT_MS);
		await arrange(t, board._id, { activeColor: "white", dice: [] });
		await passTurnToBob(t, sessionId, white);
		await wait(t, PUSH_AWAY_MS + 1_000);
		expect(await sentPushes(t)).toHaveLength(2);
	});

	it("sends nothing once the player turned turn pushes off, or when a newer move came first", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN, BOB_SESSION);
		await as(t, BOB).mutation(api.push.setSetting, {
			event: "turn",
			on: false,
		});
		const { sessionId, white } = await match(t);
		await passTurnToBob(t, sessionId, white);
		await wait(t, PUSH_AWAY_MS + 1_000);
		expect(await sentPushes(t)).toEqual([]);

		// A check for a state that has moved on does nothing.
		await as(t, BOB).mutation(api.push.setSetting, { event: "turn", on: true });
		await t.mutation(internal.push.checkTurn, {
			sessionId,
			stamp: 0,
			since: Date.now(),
		});
		expect(await sentPushes(t)).toEqual([]);
	});

	it("waits on the player who must answer a double", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN, BOB_SESSION);
		const { sessionId, white } = await match(t);
		const board = await t.run(async (ctx) =>
			ctx.db
				.query("backgammonGameStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
				.unique(),
		);
		if (!board) throw new Error("no board");
		await arrange(t, board._id, {
			phase: "active",
			cube: { value: 1 },
			activeColor: "white",
			dice: [],
		});
		// The first roll starts a session; this game skips it.
		await arrange(t, sessionId, { status: "active" });
		await signedInHost(t).mutation(api.backgammon.offerDouble, {
			sessionId,
			participantId: white,
		});
		await wait(t, PUSH_AWAY_MS + 1_000);
		expect((await sentPushes(t)).map((push) => push.to)).toEqual([BOB_TOKEN]);
	});
});

describe("room join pushes", () => {
	it("tells an away host who joined, at most once per room per ten minutes", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN, HOST_SESSION);
		const { sessionId } = await signedInHost(t).mutation(
			api.backgammon.create,
			HOSTED,
		);
		advance(PUSH_AWAY_MS + 1);
		await as(t, BOB).mutation(api.sessions.joinByToken, {
			shareToken: await shareTokenOf(t, sessionId),
			displayName: "Bob",
		});
		expect(await sentPushes(t)).toEqual([
			expect.objectContaining({
				to: HOST_TOKEN,
				title: "Bob joined your room",
				data: { target: { kind: "game", gameType: "backgammon", sessionId } },
			}),
		]);
		await t.mutation(api.sessions.joinByToken, {
			shareToken: await shareTokenOf(t, sessionId),
			displayName: "Cat",
			guestId: guestIdOf("cat"),
		});
		expect(await sentPushes(t)).toHaveLength(1);
	});

	it("tells a host who is in the room nothing", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN, HOST_SESSION);
		const { sessionId } = await signedInHost(t).mutation(
			api.backgammon.create,
			HOSTED,
		);
		await as(t, BOB).mutation(api.sessions.joinByToken, {
			shareToken: await shareTokenOf(t, sessionId),
			displayName: "Bob",
		});
		expect(await sentPushes(t)).toEqual([]);
	});
});

describe("friend request and invite pushes", () => {
	async function codeOf(t: T, subject: string, name: string) {
		return await as(t, subject).mutation(api.friends.ensureCode, {
			displayName: name,
		});
	}

	it("pushes a friend request once, and an invite to the room's code", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN, BOB_SESSION);
		const code = await codeOf(t, BOB, "Bob");
		await codeOf(t, HOST_USER, "Host");
		for (let attempt = 0; attempt < 2; attempt++) {
			await as(t, HOST_USER).mutation(api.friends.sendRequest, {
				code,
				displayName: "Host",
			});
		}
		expect(await sentPushes(t)).toEqual([
			expect.objectContaining({
				to: BOB_TOKEN,
				title: "Friend request",
				body: "Host wants to be friends.",
				data: { target: { kind: "friends" } },
			}),
		]);

		const hostPlayer = await t.run(async (ctx) => {
			const row = await ctx.db
				.query("playerProfiles")
				.withIndex("by_user", (q) => q.eq("userId", HOST_USER))
				.unique();
			return row?._id as Id<"playerProfiles">;
		});
		await as(t, BOB).mutation(api.friends.respond, {
			playerId: hostPlayer,
			accept: true,
			displayName: "Bob",
		});
		const bobPlayer = await t.run(async (ctx) => {
			const row = await ctx.db
				.query("playerProfiles")
				.withIndex("by_user", (q) => q.eq("userId", BOB))
				.unique();
			return row?._id as Id<"playerProfiles">;
		});
		const { sessionId } = await signedInHost(t).mutation(
			api.cardGames.createTable,
			{
				...HOSTED,
				seatSecret: seatSecretOf("host"),
				joinMode: "room",
				gameId: "pesten",
				options: [],
				bots: 0,
				start: false,
			},
		);
		await as(t, HOST_USER).mutation(api.friends.invite, {
			sessionId,
			playerId: bobPlayer,
		});
		const joinCode = await t.run(
			async (ctx) => (await ctx.db.get(sessionId))?.joinCode,
		);
		expect((await sentPushes(t)).at(-1)).toEqual(
			expect.objectContaining({
				to: BOB_TOKEN,
				title: "Host invited you",
				body: "Join their Card Club room.",
				data: { target: { kind: "invite", code: joinCode } },
			}),
		);
	});
});

describe("deleting and exporting", () => {
	it("deletes the account's phones, switches and send log, and exports the switches", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN, BOB_SESSION, "nl");
		await as(t, BOB).mutation(api.push.setSetting, {
			event: "invite",
			on: false,
		});
		const exported = await collectAccountExport((cursor) =>
			as(t, BOB).query(api.account.exportMyData, { cursor }),
		);
		expect(exported.pushSettings).toEqual([
			expect.objectContaining({ invite: false, updatedAt: expect.any(Number) }),
		]);
		expect(exported.pushTokens).toEqual([
			{ platform: "ios", locale: "nl", updatedAt: expect.any(Number) },
		]);
		expect(JSON.stringify(exported)).not.toContain(BOB_TOKEN);

		let done = false;
		while (!done) {
			({ done } = await as(t, BOB).mutation(api.account.deleteMyData, {
				expectedSubject: BOB,
			}));
		}
		expect(await tokensOf(t, BOB)).toEqual([]);
		expect(await as(t, BOB).query(api.push.settings, {})).toEqual({
			turn: true,
			roomJoin: true,
			invite: true,
			friendRequest: true,
		});
	});

	it("deletes a deleted Clerk user's phones", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN, BOB_SESSION);
		await t.mutation(internal.account.purgeDeletedUser, { userId: BOB });
		expect(await tokensOf(t, BOB)).toEqual([]);
	});
});

describe("delivery", () => {
	it("posts to Expo, forgets an install Expo says is gone, and reads the rest's receipts later", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN, HOST_SESSION);
		await register(t, BOB, BOB_TOKEN, BOB_SESSION);
		const posted: unknown[] = [];
		vi.stubGlobal(
			"fetch",
			vi.fn(async (_url: string, init: { body: string }) => {
				posted.push(JSON.parse(init.body));
				return Response.json({
					data: [
						{ status: "ok", id: "ticket-host" },
						{ status: "error", details: { error: "DeviceNotRegistered" } },
					],
				});
			}),
		);
		try {
			const push = (to: string) => ({
				to,
				title: "Your turn",
				body: "Backgammon is waiting on you.",
				data: { target: { kind: "friends" as const } },
				sound: "default" as const,
			});
			await t.action(internal.push.sendPush, {
				messages: [push(HOST_TOKEN), push(BOB_TOKEN)],
			});
		} finally {
			vi.unstubAllGlobals();
		}
		expect(posted).toEqual([
			[
				expect.objectContaining({ to: HOST_TOKEN }),
				expect.objectContaining({ to: BOB_TOKEN }),
			],
		]);
		expect(await tokensOf(t, BOB)).toEqual([]);
		expect(await tokensOf(t, HOST_USER)).toEqual([HOST_TOKEN]);
		expect((await jobs(t, "checkReceipts")).map((job) => job.args[0])).toEqual([
			{ tickets: [{ id: "ticket-host", token: HOST_TOKEN }] },
		]);
	});

	it("posts a batch Expo did not take again later", async () => {
		const t = setup();
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("busy", { status: 503 })),
		);
		const message = {
			to: BOB_TOKEN,
			title: "Friend request",
			body: "Host wants to be friends.",
			data: { target: { kind: "friends" as const } },
			sound: "default" as const,
		};
		try {
			await t.action(internal.push.sendPush, { messages: [message] });
		} finally {
			vi.unstubAllGlobals();
		}
		expect((await jobs(t, "sendPush")).map((job) => job.args[0])).toEqual([
			{ messages: [message], attempt: 1 },
		]);
	});
});
