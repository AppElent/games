import { createHmac, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { TableNames } from "./_generated/dataModel";
import { signingKey, verifyDelivery } from "./lib/clerkWebhook";
import { ENDED_SESSION_WINDOW_MS } from "./push";
import schema from "./schema";
import {
	advance,
	freezeClock,
	guestIdOf,
	HOST_USER,
	hostSession,
	joinWithCode,
	setup,
	type T,
	T0,
} from "./test.helpers";

freezeClock();

/**
 * A Svix signing secret: `whsec`, an underscore, then the base64 key. Built at
 * runtime so no secret-shaped literal is committed for scanners to flag.
 */
function svixSecret(key: string) {
	return ["whsec", key].join("_");
}

const SECRET_BYTES = randomBytes(32);
const SECRET = svixSecret(SECRET_BYTES.toString("base64"));
const OTHER_USER = "user_other";

/** Headers Svix would send for `body`, signed with `key` at `seconds`. */
function signed(
	body: string,
	{
		key = SECRET_BYTES,
		id = `msg_${randomBytes(8).toString("hex")}`,
		seconds = Math.floor(Date.now() / 1000),
	} = {},
) {
	const signature = createHmac("sha256", key)
		.update(`${id}.${seconds}.${body}`)
		.digest("base64");
	return {
		"content-type": "application/json",
		"svix-id": id,
		"svix-timestamp": String(seconds),
		"svix-signature": `v1,${signature}`,
	};
}

function userDeleted(userId: string) {
	return JSON.stringify({
		type: "user.deleted",
		object: "event",
		data: { id: userId, deleted: true, object: "user" },
	});
}

function post(t: T, body: string, headers: Record<string, string>) {
	return t.fetch("/clerk/webhook", { method: "POST", body, headers });
}

/** Every row of every table, in insertion order. */
async function snapshot(t: T) {
	return await t.run(async (ctx) => {
		const rows: Record<string, unknown[]> = {};
		for (const table of Object.keys(schema.tables) as TableNames[]) {
			// Join codes are random per run; blank them so two runs compare.
			rows[table] = (await ctx.db.query(table).collect()).map((row) =>
				"joinCode" in row ? { ...row, joinCode: "" } : row,
			);
		}
		return rows;
	});
}

/**
 * The host's own content, a solo game and a finished game with a guest;
 * plus another account's draft.
 */
async function seed(t: T) {
	vi.setSystemTime(T0);
	await t
		.withIdentity({ subject: HOST_USER })
		.mutation(api.workbench.createDraft, {
			kind: "quiz-set",
			title: "Mine",
			payload: "{}",
		});
	await t
		.withIdentity({ subject: OTHER_USER })
		.mutation(api.workbench.createDraft, {
			kind: "quiz-set",
			title: "Theirs",
			payload: "{}",
		});
	await hostSession(t, "live-quiz", "solo");
	const room = await hostSession(t, "live-quiz", "room");
	await joinWithCode(t, room.joinCode as string, guestIdOf("guest_a"));
	advance(60 * 60_000);
}

async function deleteInApp(t: T) {
	const user = t.withIdentity({ subject: HOST_USER });
	let done = false;
	while (!done) {
		({ done } = await user.mutation(api.account.deleteMyData, {
			expectedSubject: HOST_USER,
		}));
	}
}

describe("POST /clerk/webhook", () => {
	beforeEach(() => {
		process.env.CLERK_WEBHOOK_SECRET = SECRET;
	});
	afterEach(() => {
		delete process.env.CLERK_WEBHOOK_SECRET;
	});

	it("purges a deleted Clerk user exactly as deleting Arcade Club's data in the app does", async () => {
		const inApp = setup();
		await seed(inApp);
		await deleteInApp(inApp);

		const webhook = setup();
		await seed(webhook);
		const body = userDeleted(HOST_USER);
		const response = await post(webhook, body, signed(body));
		expect(response.status).toBe(200);
		await webhook.finishAllScheduledFunctions(vi.runAllTimers);

		expect(await snapshot(webhook)).toEqual(await snapshot(inApp));
		const drafts = (await snapshot(webhook)).contentDrafts as {
			ownerUserId: string;
		}[];
		expect(drafts.map((row) => row.ownerUserId)).toEqual([OTHER_USER]);
	});

	it("purges a large account across scheduled batches", async () => {
		const t = setup();
		await t.run(async (ctx) => {
			for (let index = 0; index < 520; index += 1) {
				await ctx.db.insert("contentDrafts", {
					ownerUserId: HOST_USER,
					gameType: "live-quiz",
					kind: "quiz-set",
					title: `Draft ${index}`,
					payload: "{}",
					status: "draft",
					validationErrors: [],
				});
			}
		});
		const body = userDeleted(HOST_USER);
		expect((await post(t, body, signed(body))).status).toBe(200);
		expect((await snapshot(t)).contentDrafts.length).toBeGreaterThan(0);
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect((await snapshot(t)).contentDrafts).toEqual([]);
	});

	it("is a no-op on a second delivery and for a user with no data", async () => {
		const t = setup();
		await seed(t);
		const body = userDeleted(HOST_USER);
		const headers = signed(body);
		expect((await post(t, body, headers)).status).toBe(200);
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		const after = await snapshot(t);

		expect((await post(t, body, headers)).status).toBe(200);
		const stranger = userDeleted("user_never_played");
		expect((await post(t, stranger, signed(stranger))).status).toBe(200);
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect(await snapshot(t)).toEqual(after);
	});

	it("acknowledges other event types and changes nothing", async () => {
		const t = setup();
		await seed(t);
		const before = await snapshot(t);
		const body = JSON.stringify({
			type: "user.updated",
			data: { id: HOST_USER },
		});
		expect((await post(t, body, signed(body))).status).toBe(200);
		expect(await snapshot(t)).toEqual(before);
	});

	it.each([
		["missing signature headers", () => ({}), 400],
		[
			"a signature from another secret",
			(body: string) => signed(body, { key: randomBytes(32) }),
			401,
		],
		["a tampered body", () => signed(userDeleted(OTHER_USER)), 401],
		[
			"a replayed delivery older than five minutes",
			(body: string) =>
				signed(body, { seconds: Math.floor(Date.now() / 1000) - 6 * 60 }),
			401,
		],
		[
			"an unsupported signature version",
			(body: string) => ({
				...signed(body),
				"svix-signature": signed(body)["svix-signature"].replace("v1,", "v2,"),
			}),
			401,
		],
	])("rejects %s with no side effects", async (_, headers, status) => {
		const t = setup();
		await seed(t);
		const before = await snapshot(t);
		const body = userDeleted(HOST_USER);
		const response = await post(t, body, headers(body));
		expect(response.status).toBe(status);
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect(await snapshot(t)).toEqual(before);
	});

	it("rejects every delivery while the secret is not configured", async () => {
		delete process.env.CLERK_WEBHOOK_SECRET;
		const t = setup();
		await seed(t);
		const before = await snapshot(t);
		const body = userDeleted(HOST_USER);
		expect((await post(t, body, signed(body))).status).toBe(500);
		expect(await snapshot(t)).toEqual(before);
	});

	it("rejects a signed user.deleted without a user id", async () => {
		const t = setup();
		const body = JSON.stringify({ type: "user.deleted", data: {} });
		expect((await post(t, body, signed(body))).status).toBe(400);
	});
});

describe("POST /clerk/webhook: a Clerk session that ended (APP-2328)", () => {
	const BOB = "user_bob";

	beforeEach(() => {
		process.env.CLERK_WEBHOOK_SECRET = SECRET;
		swept = new Set();
	});
	afterEach(() => {
		delete process.env.CLERK_WEBHOOK_SECRET;
	});

	function sessionEvent(type: string, userId: string, sessionId: string) {
		return JSON.stringify({
			type,
			object: "event",
			data: { id: sessionId, user_id: userId, object: "session" },
		});
	}

	async function register(
		t: T,
		userId: string,
		token: string,
		sessionId?: string,
	) {
		await t
			.withIdentity({ subject: userId })
			.mutation(api.push.registerDevice, {
				token,
				platform: "ios",
				locale: "en",
				expectedUserId: userId,
				sessionId,
			});
	}

	async function phones(t: T) {
		return await t.run(async (ctx) =>
			(await ctx.db.query("pushTokens").collect())
				.map((row) => `${row.userId} ${row.token}`)
				.sort(),
		);
	}

	/** Every row but the ended-session markers (APP-2347), which every end writes. */
	async function withoutMarkers(t: T) {
		const { pushEndedSessions: _markers, ...rest } = await snapshot(t);
		return rest;
	}

	async function markers(t: T) {
		return await t.run(async (ctx) =>
			(await ctx.db.query("pushEndedSessions").collect())
				.map((row) => `${row.userId} ${row.sessionId}`)
				.sort(),
		);
	}

	/** The sweep jobs already run, per test. */
	let swept = new Set<string>();

	/** Runs the sweeps due by now, each once, as the scheduler would. */
	async function sweep(t: T) {
		const due = (await t.run((ctx) =>
			ctx.db.system.query("_scheduled_functions").collect(),
		)) as unknown as {
			_id: string;
			name: string;
			args: unknown[];
			scheduledTime: number;
		}[];
		for (const job of due) {
			if (
				job.name.includes("sweepEndedSession") &&
				!swept.has(job._id) &&
				job.scheduledTime <= Date.now()
			) {
				swept.add(job._id);
				await t.mutation(internal.push.sweepEndedSession, job.args[0] as never);
			}
		}
	}

	/** The host on two phones, Bob on one, all with sessions. */
	async function seedPhones(t: T) {
		await register(t, HOST_USER, "ExponentPushToken[host-a]", "sess_hostA");
		await register(t, HOST_USER, "ExponentPushToken[host-b]", "sess_hostB");
		await register(t, BOB, "ExponentPushToken[bob]", "sess_bob");
	}

	it.each(["session.ended", "session.removed", "session.revoked"])(
		"%s forgets exactly the phones registered under that session",
		async (type) => {
			const t = setup();
			await seedPhones(t);
			const body = sessionEvent(type, HOST_USER, "sess_hostA");
			expect((await post(t, body, signed(body))).status).toBe(200);
			expect(await phones(t)).toEqual(
				[
					`${HOST_USER} ExponentPushToken[host-b]`,
					`${BOB} ExponentPushToken[bob]`,
				].sort(),
			);
		},
	);

	it("changes nothing for a session with no phones, a repeat delivery or another account's session id", async () => {
		const t = setup();
		await seedPhones(t);
		const before = await withoutMarkers(t);
		for (const body of [
			sessionEvent("session.ended", HOST_USER, "sess_web"),
			// Bob's session id under the host's account never touches Bob.
			sessionEvent("session.revoked", HOST_USER, "sess_bob"),
			sessionEvent("session.ended", "user_never_played", "sess_x"),
		]) {
			expect((await post(t, body, signed(body))).status).toBe(200);
		}
		expect(await withoutMarkers(t)).toEqual(before);

		const ended = sessionEvent("session.ended", BOB, "sess_bob");
		const headers = signed(ended);
		expect((await post(t, ended, headers)).status).toBe(200);
		const after = await withoutMarkers(t);
		expect((await post(t, ended, headers)).status).toBe(200);
		expect(await withoutMarkers(t)).toEqual(after);
		expect(await markers(t)).toEqual(
			[
				`${HOST_USER} sess_web`,
				`${HOST_USER} sess_bob`,
				`user_never_played sess_x`,
				`${BOB} sess_bob`,
			].sort(),
		);
		expect(await phones(t)).toEqual([
			`${HOST_USER} ExponentPushToken[host-a]`,
			`${HOST_USER} ExponentPushToken[host-b]`,
		]);
	});

	it("forgets a phone registered without a session (a build before APP-2328) on any session end of its account", async () => {
		const t = setup();
		await seedPhones(t);
		await register(t, HOST_USER, "ExponentPushToken[host-old]");
		await register(t, BOB, "ExponentPushToken[bob-old]");
		const body = sessionEvent("session.ended", HOST_USER, "sess_web");
		expect((await post(t, body, signed(body))).status).toBe(200);
		expect(await phones(t)).toEqual(
			[
				`${HOST_USER} ExponentPushToken[host-a]`,
				`${HOST_USER} ExponentPushToken[host-b]`,
				`${BOB} ExponentPushToken[bob-old]`,
				`${BOB} ExponentPushToken[bob]`,
			].sort(),
		);
	});

	it("forgets a phone whose release key never reached it, once its session ends", async () => {
		const t = setup();
		// The registration landed but the phone lost the answer, then signed
		// out: it holds no release key, so only the session end can drop it.
		await register(t, HOST_USER, "ExponentPushToken[host-a]", "sess_hostA");
		const body = sessionEvent("session.ended", HOST_USER, "sess_hostA");
		expect((await post(t, body, signed(body))).status).toBe(200);
		expect(await phones(t)).toEqual([]);
	});

	it("forgets a phone that registered again from a build that sends no session", async () => {
		const t = setup();
		await register(t, HOST_USER, "ExponentPushToken[host-a]", "sess_hostA");
		// The same phone, back on a build from before APP-2328.
		await register(t, HOST_USER, "ExponentPushToken[host-a]");
		const body = sessionEvent("session.ended", HOST_USER, "sess_web");
		expect((await post(t, body, signed(body))).status).toBe(200);
		expect(await phones(t)).toEqual([]);
	});

	it("keeps a phone that moved to a new session since", async () => {
		const t = setup();
		await register(t, HOST_USER, "ExponentPushToken[host-a]", "sess_old");
		await register(t, HOST_USER, "ExponentPushToken[host-a]", "sess_new");
		const body = sessionEvent("session.ended", HOST_USER, "sess_old");
		expect((await post(t, body, signed(body))).status).toBe(200);
		expect(await phones(t)).toEqual([`${HOST_USER} ExponentPushToken[host-a]`]);
	});

	it("stores nothing for a registration that lands after its session ended, until the window closes (APP-2347)", async () => {
		const t = setup();
		await seedPhones(t);
		const body = sessionEvent("session.ended", HOST_USER, "sess_hostA");
		expect((await post(t, body, signed(body))).status).toBe(200);

		// The phone still holds a live token and registers again.
		advance(30_000);
		await register(t, HOST_USER, "ExponentPushToken[host-a]", "sess_hostA");
		await register(t, HOST_USER, "ExponentPushToken[host-new]", "sess_hostA");
		// The account's other sessions and other accounts still register.
		await register(t, HOST_USER, "ExponentPushToken[host-c]", "sess_hostC");
		await register(t, BOB, "ExponentPushToken[bob-2]", "sess_bob");
		expect(await phones(t)).toEqual(
			[
				`${HOST_USER} ExponentPushToken[host-b]`,
				`${HOST_USER} ExponentPushToken[host-c]`,
				`${BOB} ExponentPushToken[bob-2]`,
				`${BOB} ExponentPushToken[bob]`,
			].sort(),
		);

		// The window closes: the marker goes and the session id opens again.
		advance(ENDED_SESSION_WINDOW_MS);
		await sweep(t);
		expect(await markers(t)).toEqual([]);
		await register(t, HOST_USER, "ExponentPushToken[host-a]", "sess_hostA");
		expect(await phones(t)).toContain(`${HOST_USER} ExponentPushToken[host-a]`);
	});

	it("keeps the session closed for a full window after a repeat end event", async () => {
		const t = setup();
		const first = sessionEvent("session.ended", HOST_USER, "sess_hostA");
		expect((await post(t, first, signed(first))).status).toBe(200);
		advance(ENDED_SESSION_WINDOW_MS - 60_000);
		const repeat = sessionEvent("session.revoked", HOST_USER, "sess_hostA");
		expect((await post(t, repeat, signed(repeat))).status).toBe(200);

		// The first sweep falls due but leaves the extended marker.
		advance(60_000);
		await sweep(t);
		await register(t, HOST_USER, "ExponentPushToken[host-a]", "sess_hostA");
		expect(await phones(t)).toEqual([]);

		advance(ENDED_SESSION_WINDOW_MS);
		await sweep(t);
		expect(await markers(t)).toEqual([]);
	});

	it.each([
		[
			"a bad signature",
			(body: string) => signed(body, { key: randomBytes(32) }),
			401,
		],
		["missing signature headers", () => ({}), 400],
	])("rejects %s with no side effects", async (_, headers, status) => {
		const t = setup();
		await seedPhones(t);
		const before = await snapshot(t);
		const body = sessionEvent("session.revoked", HOST_USER, "sess_hostA");
		expect((await post(t, body, headers(body))).status).toBe(status);
		expect(await snapshot(t)).toEqual(before);
	});

	it.each([
		["no session id", { user_id: HOST_USER }],
		["no user id", { id: "sess_hostA" }],
	])("rejects a signed session event with %s", async (_, data) => {
		const t = setup();
		await seedPhones(t);
		const before = await snapshot(t);
		const body = JSON.stringify({ type: "session.ended", data });
		expect((await post(t, body, signed(body))).status).toBe(400);
		expect(await snapshot(t)).toEqual(before);
	});
});

describe("verifyDelivery", () => {
	// Svix's published example: https://docs.svix.com/receiving/verifying-payloads/how-manual
	const vector = {
		secret: svixSecret("MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"),
		id: "msg_p5jXN8AQM9LWM0D4loKWxJek",
		timestamp: "1614265330",
		body: '{"test": 2432232314}',
		signature: "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
	};

	function headers(signature: string) {
		return new Headers({
			"svix-id": vector.id,
			"svix-timestamp": vector.timestamp,
			"svix-signature": signature,
		});
	}

	it("accepts Svix's example among several signatures", async () => {
		const key = await signingKey(vector.secret);
		const verdict = await verifyDelivery(
			headers(`v1,bm90IGl0 ${vector.signature}`),
			vector.body,
			key,
			Number(vector.timestamp) * 1000,
		);
		expect(verdict).toEqual({ ok: true, payload: { test: 2432232314 } });
	});

	it("rejects the example once the body changes", async () => {
		const key = await signingKey(vector.secret);
		const verdict = await verifyDelivery(
			headers(vector.signature),
			'{"test": 1}',
			key,
			Number(vector.timestamp) * 1000,
		);
		expect(verdict).toMatchObject({ ok: false, status: 401 });
	});

	it("refuses a secret that is not a signing secret", async () => {
		await expect(signingKey(svixSecret(""))).rejects.toThrow(
			"CLERK_WEBHOOK_SECRET",
		);
	});
});
