import { collectAccountExport } from "@arcadeclub/core/account-export";
import {
	PUSH_AWAY_MS,
	PUSH_REPEAT_MS,
	PUSH_ROOM_AWAY_MS,
} from "@arcadeclub/core/push";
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
type Delivery = {
	tokenId: Id<"pushTokens">;
	title: string;
	body: string;
	target: unknown;
};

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

/** Every push handed to delivery so far, in order, as the message it would post. */
async function sentPushes(t: T) {
	const deliveries = (await jobs(t, "sendPush")).flatMap(
		(job) => (job.args[0] as { deliveries: Delivery[] }).deliveries,
	);
	return await t.run(async (ctx) =>
		Promise.all(
			deliveries.map(async (delivery) => ({
				to: (await ctx.db.get(delivery.tokenId))?.token,
				title: delivery.title,
				body: delivery.body,
				data: { target: delivery.target },
				sound: "default",
			})),
		),
	);
}

/** The deliveries queued so far, as `sendPush` takes them. */
async function queued(t: T) {
	return (await jobs(t, "sendPush")).flatMap(
		(job) => (job.args[0] as { deliveries: never[] }).deliveries,
	);
}

/** Runs `sendPush` against a fake Expo; resolves to the batches posted. */
async function deliver(
	t: T,
	deliveries: never[],
	answer: (batch: { to: string }[]) => Response = (batch) =>
		Response.json({
			data: batch.map((_, index) => ({ status: "ok", id: `ticket-${index}` })),
		}),
) {
	const posted: { to: string }[][] = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (_url: string, init: { body: string }) => {
			const batch = JSON.parse(init.body) as { to: string }[];
			posted.push(batch);
			return answer(batch);
		}),
	);
	try {
		await t.action(internal.push.sendPush, { deliveries });
	} finally {
		vi.unstubAllGlobals();
	}
	return posted;
}

const COMMIT_DRIFT_MS = 50;

/** The turn and join checks already run by `wait`, per test. */
let ran = new Set<string>();

beforeEach(() => {
	ran = new Set();
});

const as = (t: T, subject: string) => t.withIdentity({ subject });

async function register(
	t: T,
	subject: string,
	token: string,
	locale: "en" | "nl" = "en",
) {
	const { releaseKey } = await as(t, subject).mutation(
		api.push.registerDevice,
		{ token, platform: "ios", locale, expectedUserId: subject },
	);
	return releaseKey;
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

/** Lets `ms` pass, running the turn and join checks that fall due on the way, as the scheduler would. */
async function wait(t: T, ms: number) {
	advance(ms);
	// convex-test stamps each commit a few milliseconds past the frozen clock.
	const until = Date.now() + COMMIT_DRIFT_MS;
	for (;;) {
		const due = [
			...(await jobs(t, "checkTurn")),
			...(await jobs(t, "checkRoomJoin")),
		].filter((job) => !ran.has(job._id) && job.scheduledTime <= until);
		if (due.length === 0) return;
		for (const job of due) {
			ran.add(job._id);
			await t.mutation(
				job.name.includes("checkTurn")
					? internal.push.checkTurn
					: internal.push.checkRoomJoin,
				job.args[0] as never,
			);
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
		await register(t, HOST_USER, HOST_TOKEN);
		await register(t, HOST_USER, HOST_TOKEN, "nl");
		expect(await tokensOf(t, HOST_USER)).toEqual([HOST_TOKEN]);
		await register(t, BOB, HOST_TOKEN);
		expect(await tokensOf(t, HOST_USER)).toEqual([]);
		expect(await tokensOf(t, BOB)).toEqual([HOST_TOKEN]);
	});

	it("refuses a guest, a token that is not Expo's and a call meant for another account", async () => {
		const t = setup();
		await expect(
			t.mutation(api.push.registerDevice, {
				token: HOST_TOKEN,
				platform: "ios",
				locale: "en",
				expectedUserId: HOST_USER,
			}),
		).rejects.toThrow();
		await expectCode(register(t, HOST_USER, "not-a-token"), "pushTokenInvalid");
		// Held through a reconnect while Bob signed in: it must not land on Bob.
		await expectCode(
			as(t, BOB).mutation(api.push.registerDevice, {
				token: HOST_TOKEN,
				platform: "ios",
				locale: "en",
				expectedUserId: HOST_USER,
			}),
			"accountChanged",
		);
		expect(await tokensOf(t, BOB)).toEqual([]);
	});

	it("releases a token on sign-out only with its release key, which a lost response does not change", async () => {
		const t = setup();
		const first = await register(t, HOST_USER, HOST_TOKEN);
		// Registered again (a language change, or a response the phone lost).
		expect(await register(t, HOST_USER, HOST_TOKEN, "nl")).toBe(first);
		await t.mutation(api.push.releaseDevice, {
			token: HOST_TOKEN,
			releaseKey: "rel_guess",
		});
		expect(await tokensOf(t, HOST_USER)).toEqual([HOST_TOKEN]);
		// Signed out already: no identity is needed.
		await t.mutation(api.push.releaseDevice, {
			token: HOST_TOKEN,
			releaseKey: first,
		});
		expect(await tokensOf(t, HOST_USER)).toEqual([]);
	});

	it("keeps the phone with the account that registered it since", async () => {
		const t = setup();
		const hostKey = await register(t, HOST_USER, HOST_TOKEN);
		expect(await register(t, BOB, HOST_TOKEN)).not.toBe(hostKey);
		await t.mutation(api.push.releaseDevice, {
			token: HOST_TOKEN,
			releaseKey: hostKey,
		});
		expect(await tokensOf(t, BOB)).toEqual([HOST_TOKEN]);
	});

	it("labels the row with the phone's Clerk session, and refuses one that is not a session id", async () => {
		const t = setup();
		const call = (sessionId?: string) =>
			as(t, HOST_USER).mutation(api.push.registerDevice, {
				token: HOST_TOKEN,
				platform: "ios",
				locale: "en",
				expectedUserId: HOST_USER,
				sessionId,
			});
		const sessionOf = () =>
			t.run(async (ctx) =>
				(await ctx.db.query("pushTokens").collect()).map(
					(row) => row.sessionId,
				),
			);
		const key = (await call("sess_abc123")).releaseKey;
		expect(await sessionOf()).toEqual(["sess_abc123"]);
		// Signed in again on the same phone: the new session, the same key.
		expect((await call("sess_def456")).releaseKey).toBe(key);
		expect(await sessionOf()).toEqual(["sess_def456"]);
		await expectCode(call("not a session"), "pushTokenInvalid");
		expect(await sessionOf()).toEqual(["sess_def456"]);
	});

	it("keeps an account's newest ten phones", async () => {
		const t = setup();
		for (let phone = 0; phone < 12; phone++) {
			advance(1);
			await register(t, HOST_USER, `ExponentPushToken[p${phone}]`);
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
		await register(t, BOB, BOB_TOKEN, "nl");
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
		await register(t, BOB, BOB_TOKEN);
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
		await register(t, BOB, BOB_TOKEN);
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
		await register(t, BOB, BOB_TOKEN);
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
		await register(t, BOB, BOB_TOKEN);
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
			supportsDoublingCube: true,
		});
		await wait(t, PUSH_AWAY_MS + 1_000);
		expect((await sentPushes(t)).map((push) => push.to)).toEqual([BOB_TOKEN]);
		// The web counts the same player: Bob must answer, White waits.
		expect((await as(t, BOB).query(api.friends.attention, {}))?.turns).toBe(1);
		expect(
			(await signedInHost(t).query(api.friends.attention, {}))?.turns,
		).toBe(0);
	});

	it("watches no turn for a player without a phone or with the switch off", async () => {
		const t = setup();
		const { sessionId, white } = await match(t);
		await passTurnToBob(t, sessionId, white);
		await wait(t, PUSH_AWAY_MS + 1_000);
		expect(await sentPushes(t)).toEqual([]);
		// Nothing was marked sent, and no later check was left behind.
		expect(
			await t.run(async (ctx) => ctx.db.query("pushSends").collect()),
		).toEqual([]);
		const pending = (await jobs(t, "checkTurn")).filter(
			(job) => !ran.has(job._id),
		);
		expect(pending).toEqual([]);
	});

	it("pushes nobody in a game against bots alone", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN);
		const { sessionId } = await signedInHost(t).mutation(
			api.cardGames.createTable,
			{
				...HOSTED,
				seatSecret: seatSecretOf("host"),
				joinMode: "room",
				gameId: "pesten",
				options: [],
				bots: 2,
				start: true,
			},
		);
		await t.mutation(internal.push.checkTurn, {
			sessionId,
			stamp: await t.run(async (ctx) => {
				const table = await ctx.db
					.query("cardGameStates")
					.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
					.unique();
				return table?.version ?? -1;
			}),
			since: Date.now(),
		});
		advance(PUSH_AWAY_MS * 3);
		await wait(t, 1_000);
		expect(await sentPushes(t)).toEqual([]);
		// Nor does the web tab count it.
		expect(
			(await signedInHost(t).query(api.friends.attention, {}))?.turns,
		).toBe(0);
	});
});

describe("room join pushes", () => {
	it("tells an away host who joined, at most once per room per ten minutes", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN);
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

	it("tells the host nothing of someone who only came to watch", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN);
		const { sessionId } = await signedInHost(t).mutation(
			api.backgammon.create,
			HOSTED,
		);
		// Bob takes the other side while the host is still there.
		await as(t, BOB).mutation(api.sessions.joinByToken, {
			shareToken: await shareTokenOf(t, sessionId),
			displayName: "Bob",
		});
		advance(PUSH_AWAY_MS + 1);
		// The match is full: Cat can only watch.
		await t.mutation(api.sessions.joinByToken, {
			shareToken: await shareTokenOf(t, sessionId),
			displayName: "Cat",
			guestId: guestIdOf("cat"),
		});
		expect(await sentPushes(t)).toEqual([]);
	});

	it("tells the host when a watcher at a table takes a seat", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN);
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
		const joinCode = (await t.run(async (ctx) => ctx.db.get(sessionId)))
			?.joinCode as string;
		advance(PUSH_AWAY_MS + 1);
		await as(t, BOB).mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: "Bob",
			asSpectator: true,
		});
		expect(await sentPushes(t)).toEqual([]);
		await as(t, BOB).mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: "Bob",
			seatSecret: seatSecretOf("bob"),
		});
		expect((await sentPushes(t)).map((push) => push.title)).toEqual([
			"Bob joined your room",
		]);
	});

	it("tells a host who just switched apps once they count as gone", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN);
		const { sessionId } = await signedInHost(t).mutation(
			api.backgammon.create,
			HOSTED,
		);
		// The host shared the link and left the app a few seconds ago.
		advance(5_000);
		await as(t, BOB).mutation(api.sessions.joinByToken, {
			shareToken: await shareTokenOf(t, sessionId),
			displayName: "Bob",
		});
		expect(await sentPushes(t)).toEqual([]);
		await wait(t, PUSH_ROOM_AWAY_MS - 5_000 + 1_000);
		expect(await sentPushes(t)).toEqual([
			expect.objectContaining({
				to: HOST_TOKEN,
				title: "Bob joined your room",
				data: { target: { kind: "game", gameType: "backgammon", sessionId } },
			}),
		]);
		// Well within the push window that `PUSH_AWAY_MS` would have waited for.
		expect(PUSH_ROOM_AWAY_MS).toBeLessThan(PUSH_AWAY_MS);
	});

	it("tells a host who stayed in the room nothing, even once they leave", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN);
		const { sessionId, participantId: host } = await signedInHost(t).mutation(
			api.backgammon.create,
			HOSTED,
		);
		await as(t, BOB).mutation(api.sessions.joinByToken, {
			shareToken: await shareTokenOf(t, sessionId),
			displayName: "Bob",
		});
		await wait(t, 10_000);
		// The host's room screen is still open after Bob came: they saw him.
		await heartbeat(t, HOST_USER, host);
		await wait(t, PUSH_AWAY_MS * 3);
		expect(await sentPushes(t)).toEqual([]);
	});

	it("tells the host nothing of a newcomer removed before the host was gone", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN);
		const { sessionId } = await signedInHost(t).mutation(
			api.backgammon.create,
			HOSTED,
		);
		const { participantId: bob } = await as(t, BOB).mutation(
			api.sessions.joinByToken,
			{
				shareToken: await shareTokenOf(t, sessionId),
				displayName: "Bob",
			},
		);
		await t.run(async (ctx) => ctx.db.patch(bob, { kickedAt: Date.now() }));
		await wait(t, PUSH_ROOM_AWAY_MS + 2_000);
		expect(await sentPushes(t)).toEqual([]);
	});
});

describe("room join pushes after a handoff", () => {
	it("tells nobody of a join from before the room changed hands", async () => {
		const t = setup();
		await register(t, HOST_USER, HOST_TOKEN);
		await register(t, BOB, BOB_TOKEN);
		const { sessionId } = await signedInHost(t).mutation(
			api.backgammon.create,
			HOSTED,
		);
		const { participantId: cat } = await t.mutation(api.sessions.joinByToken, {
			shareToken: await shareTokenOf(t, sessionId),
			displayName: "Cat",
			guestId: guestIdOf("cat"),
		});
		// Bob, an account away from the room, hosts it before the check runs.
		const bob = await t.run(async (ctx) => {
			const id = await ctx.db.insert("sessionParticipants", {
				sessionId,
				userId: BOB,
				displayName: "Bob",
				role: "player",
				connected: false,
				lastSeen: Date.now() - PUSH_AWAY_MS,
			});
			await ctx.db.patch(sessionId, { hostParticipantId: id });
			return id;
		});
		expect(bob).not.toBe(cat);
		await wait(t, PUSH_ROOM_AWAY_MS + 2_000);
		expect(await sentPushes(t)).toEqual([]);
	});
});

describe("friend request and invite pushes", () => {
	async function codeOf(t: T, subject: string, name: string) {
		const link = await as(t, subject).mutation(api.friends.ensureFriendLink, {
			displayName: name,
		});
		return link.code;
	}

	it("pushes a friend request once, and an invite to the room's code", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN);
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
				data: { target: { kind: "invite", code: joinCode, userId: BOB } },
			}),
		);
	});
});

describe("deleting and exporting", () => {
	it("deletes the account's phones, switches and send log, and exports the switches", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN, "nl");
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
		await register(t, BOB, BOB_TOKEN);
		await t.mutation(internal.account.purgeDeletedUser, { userId: BOB });
		expect(await tokensOf(t, BOB)).toEqual([]);
	});
});

describe("delivery", () => {
	/** A friend request from the host queued for Bob, not yet sent. */
	async function queueFriendRequest(t: T) {
		const { code } = await as(t, BOB).mutation(api.friends.ensureFriendLink, {
			displayName: "Bob",
		});
		await as(t, HOST_USER).mutation(api.friends.ensureFriendLink, {
			displayName: "Host",
		});
		await as(t, HOST_USER).mutation(api.friends.sendRequest, {
			code,
			displayName: "Host",
		});
		return await queued(t);
	}

	it("posts to Expo, forgets an install Expo says is gone, and reads the rest's receipts later", async () => {
		const t = setup();
		await register(t, BOB, HOST_TOKEN);
		await register(t, BOB, BOB_TOKEN);
		const deliveries = await queueFriendRequest(t);
		const posted = await deliver(t, deliveries, () =>
			Response.json({
				data: [
					{ status: "ok", id: "ticket-host" },
					{ status: "error", details: { error: "DeviceNotRegistered" } },
				],
			}),
		);
		expect(posted).toEqual([
			[
				expect.objectContaining({ to: HOST_TOKEN, title: "Friend request" }),
				expect.objectContaining({ to: BOB_TOKEN }),
			],
		]);
		expect(await tokensOf(t, BOB)).toEqual([HOST_TOKEN]);
		expect((await jobs(t, "checkReceipts")).map((job) => job.args[0])).toEqual([
			{ tickets: [{ id: "ticket-host", token: HOST_TOKEN }] },
		]);
	});

	it("posts a batch Expo did not take again later", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN);
		const deliveries = await queueFriendRequest(t);
		await deliver(t, deliveries, () => new Response("busy", { status: 503 }));
		expect(
			(await jobs(t, "sendPush")).map((job) => job.args[0]).at(-1),
		).toEqual({ deliveries, attempt: 1 });
	});

	it("sends nothing still waiting once the phone signed out", async () => {
		const t = setup();
		const releaseKey = await register(t, BOB, BOB_TOKEN);
		const deliveries = await queueFriendRequest(t);
		await t.mutation(api.push.releaseDevice, {
			token: BOB_TOKEN,
			releaseKey,
		});
		expect(await deliver(t, deliveries)).toEqual([]);
	});

	it("sends the old account's push nowhere once the phone changed hands", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN);
		const deliveries = await queueFriendRequest(t);
		await register(t, HOST_USER, BOB_TOKEN);
		expect(await deliver(t, deliveries)).toEqual([]);
	});

	it("sends nothing still waiting once the account was deleted", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN);
		const deliveries = await queueFriendRequest(t);
		await t.mutation(internal.account.purgeDeletedUser, { userId: BOB });
		expect(await deliver(t, deliveries)).toEqual([]);
	});

	it("sends nothing once the switch went off since", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN);
		const deliveries = await queueFriendRequest(t);
		await as(t, BOB).mutation(api.push.setSetting, {
			event: "friendRequest",
			on: false,
		});
		expect(await deliver(t, deliveries)).toEqual([]);
	});

	it("counts a turn's ten minutes from a retry's late delivery", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN);
		const { sessionId, white } = await match(t);
		await passTurnToBob(t, sessionId, white);
		await wait(t, PUSH_AWAY_MS + 1_000);
		const deliveries = await queued(t);
		const queuedAt = Date.now();
		advance(5 * 60_000);
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				Response.json({ data: [{ status: "ok", id: "ticket-late" }] }),
			),
		);
		try {
			await t.action(internal.push.sendPush, { deliveries, attempt: 2 });
		} finally {
			vi.unstubAllGlobals();
		}
		const sent = await t.run(async (ctx) =>
			ctx.db.query("pushSends").collect(),
		);
		expect(sent).toEqual([
			expect.objectContaining({ event: "turn", at: expect.any(Number) }),
		]);
		expect(sent[0].at).toBeGreaterThanOrEqual(queuedAt + 5 * 60_000);
	});

	it("drops a turn push the player answered before it went", async () => {
		const t = setup();
		await register(t, BOB, BOB_TOKEN);
		const { sessionId, white, black } = await match(t);
		await passTurnToBob(t, sessionId, white);
		await wait(t, PUSH_AWAY_MS + 1_000);
		const deliveries = await queued(t);
		expect(deliveries).toHaveLength(1);
		// Bob opens the game before Expo took the push.
		await heartbeat(t, BOB, black);
		expect(await deliver(t, deliveries)).toEqual([]);
	});
});
