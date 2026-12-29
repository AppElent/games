import { awayPlayers, SEAT_SILENT_AFTER_MS } from "@arcadeclub/core/presence";
import { MAX_ROOM_PARTICIPANTS } from "@arcadeclub/core/sessions";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { startSession } from "./lib/gameSession";
import {
	advance,
	afterCommits,
	arrange,
	deletedParticipantId,
	deletedSessionId,
	expectCode,
	fields,
	fixRandom,
	freezeClock,
	getDoc,
	guestIdOf,
	HOST_USER,
	HOSTED,
	hostSession,
	impostor,
	impostors,
	JOINER_NAME,
	joinWithCode,
	joinWithToken,
	type ParticipantId,
	type SessionId,
	setup,
	shareTokenOf,
	signedInHost,
	type T,
	T0,
} from "./test.helpers";

freezeClock();

/** Quiz sessions have no seats, so these rows show the session layer alone. */
const GAME = "live-quiz";

function guestSolo(t: T) {
	return t.mutation(api.sessions.create, {
		gameType: "sudoku",
		joinMode: "solo",
		authPolicy: "guestAllowed",
		title: "Solo",
		displayName: "Solver",
		guestId: guestIdOf("solver"),
	});
}

function room(t: T, authPolicy?: "guestAllowed" | "signedInRequired") {
	return hostSession(t, GAME, "room", authPolicy) as Promise<
		Awaited<ReturnType<typeof hostSession>> & { joinCode: string }
	>;
}

async function challenge(
	t: T,
	authPolicy?: "guestAllowed" | "signedInRequired",
) {
	const created = await hostSession(t, GAME, "challenge", authPolicy);
	return { ...created, shareToken: await shareTokenOf(t, created.sessionId) };
}

function asUser(t: T, subject = "user_joiner") {
	return t.withIdentity({ subject });
}

/** Adds guest rows until one slot is left below `MAX_ROOM_PARTICIPANTS`, the first one kicked. */
async function fillRoom(t: T, sessionId: SessionId) {
	await t.run(async (ctx) => {
		const rows = await ctx.db
			.query("sessionParticipants")
			.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
			.collect();
		for (let i = rows.length; i < MAX_ROOM_PARTICIPANTS - 1; i++) {
			await ctx.db.insert("sessionParticipants", {
				sessionId,
				guestId: guestIdOf(`filler-${i}`),
				displayName: `Filler ${i}`,
				role: "player",
				connected: true,
				lastSeen: T0,
				...(i === rows.length ? { kickedAt: T0 } : {}),
			});
		}
	});
}

async function allParticipants(t: T, sessionId: SessionId) {
	const result = await t.query(api.sessions.getBundle, { sessionId });
	return result?.participants ?? [];
}

function setStatus(
	t: T,
	sessionId: SessionId,
	status: "completed" | "cancelled",
) {
	return arrange(t, sessionId, { status });
}

/** What is sent, and what is stored, for text limited to `max` characters. */
function limited(max: number) {
	return [
		{ kind: "spaces around it", sent: "  Anna  ", stored: "Anna" },
		{ kind: "only spaces", sent: "   ", stored: "" },
		{
			kind: "the exact limit",
			sent: ` ${"x".repeat(max)} `,
			stored: "x".repeat(max),
		},
		{
			kind: "more than the limit",
			sent: "x".repeat(200),
			stored: "x".repeat(max),
		},
		{
			kind: "an emoji across the limit",
			sent: `${"x".repeat(max - 1)}😀`,
			stored: "x".repeat(max - 1),
		},
	];
}

describe("title and name limits", () => {
	it.each(limited(80))("stores a title with $kind", async (title) => {
		const t = setup();
		const host = { displayName: "Host", guestId: guestIdOf("host") };
		const created = await asUser(t).mutation(api.sessions.create, {
			...host,
			gameType: GAME,
			joinMode: "room",
			authPolicy: "guestAllowed",
			title: title.sent,
		});
		expect((await getDoc(t, created.sessionId))?.title).toBe(title.stored);
		// A game's own `create` hosts through the same helper.
		const game = await asUser(t).mutation(api.connectFour.create, {
			...host,
			title: title.sent,
		});
		expect((await getDoc(t, game.sessionId))?.title).toBe(title.stored);
	});

	it.each(limited(32))("stores a name with $kind", async (name) => {
		const t = setup();
		const created = await asUser(t).mutation(api.sessions.create, {
			gameType: GAME,
			joinMode: "room",
			authPolicy: "guestAllowed",
			title: "Room",
			displayName: name.sent,
		});
		const game = await asUser(t).mutation(api.connectFour.create, {
			title: "Game",
			displayName: name.sent,
		});
		const { joinCode } = await room(t);
		const byCode = await t.mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: name.sent,
			guestId: guestIdOf("code"),
		});
		const { shareToken } = await challenge(t);
		const byLink = await t.mutation(api.sessions.joinByToken, {
			shareToken,
			displayName: name.sent,
			guestId: guestIdOf("link"),
		});
		for (const { participantId } of [created, game, byCode, byLink]) {
			expect((await getDoc(t, participantId))?.displayName).toBe(name.stored);
		}
	});
});

describe("create", () => {
	it("stores a guest's solo session and host row, with no invite", async () => {
		const t = setup();
		const created = await guestSolo(t);
		expect(Object.keys(created).sort()).toEqual(["participantId", "sessionId"]);
		expect(fields(await getDoc(t, created.sessionId))).toEqual({
			gameType: "sudoku",
			status: "lobby",
			joinMode: "solo",
			authPolicy: "guestAllowed",
			title: "Solo",
			hostParticipantId: created.participantId,
		});
		expect(fields(await getDoc(t, created.participantId))).toEqual({
			sessionId: created.sessionId,
			guestId: guestIdOf("solver"),
			displayName: "Solver",
			role: "host",
			seat: "host",
			connected: true,
			lastSeen: T0,
		});
	});

	it("gives a room a join code, and drops the guest id of a signed-in host", async () => {
		const t = setup();
		const { sessionId, hostId, joinCode } = await room(t);
		expect(joinCode).toMatch(/^[A-Z2-9]{6}$/);
		expect(fields(await getDoc(t, sessionId))).toEqual({
			gameType: GAME,
			status: "lobby",
			joinMode: "room",
			authPolicy: "guestAllowed",
			title: "Game",
			hostUserId: HOST_USER,
			joinCode,
			hostParticipantId: hostId,
		});
		expect(fields(await getDoc(t, hostId))).toEqual({
			sessionId,
			userId: HOST_USER,
			displayName: "Host",
			role: "host",
			seat: "host",
			connected: true,
			lastSeen: T0,
		});
	});

	it("gives a challenge a share token and no join code", async () => {
		const t = setup();
		const { sessionId, joinCode, shareToken } = await challenge(t);
		expect(joinCode).toBeUndefined();
		expect(shareToken).toMatch(/^share_[0-9a-f]{32}$/);
		expect((await getDoc(t, sessionId))?.joinCode).toBeUndefined();
	});

	it("answers signInToHost to a guest hosting anything but an open solo game", async () => {
		const t = setup();
		for (const [joinMode, authPolicy] of [
			["room", "guestAllowed"],
			["challenge", "guestAllowed"],
			["solo", "signedInRequired"],
		] as const) {
			await expectCode(
				t.mutation(api.sessions.create, {
					gameType: GAME,
					joinMode,
					authPolicy,
					title: "x",
					displayName: "x",
				}),
				"signInToHost",
			);
		}
	});

	it("answers gameUnavailable for card games, which have their own create", async () => {
		const t = setup();
		await expectCode(
			asUser(t).mutation(api.sessions.create, {
				gameType: "card-games",
				joinMode: "room",
				authPolicy: "guestAllowed",
				title: "x",
				displayName: "x",
			}),
			"gameUnavailable",
		);
	});

	it("answers joinCodeFailed when every code it tries is taken", async () => {
		const t = setup();
		fixRandom(0);
		await room(t);
		await expectCode(room(t), "joinCodeFailed");
	});
});

describe("inviteGameType", () => {
	it("names the game behind a token or a loosely typed code", async () => {
		const t = setup();
		const byToken = await challenge(t);
		await expect(
			t.query(api.sessions.inviteGameType, {
				shareToken: byToken.shareToken,
			}),
		).resolves.toBe(GAME);
		const byCode = await room(t);
		const typed = `${byCode.joinCode.slice(0, 3).toLowerCase()}-${byCode.joinCode.slice(3).toLowerCase()} `;
		await expect(
			t.query(api.sessions.inviteGameType, { joinCode: typed }),
		).resolves.toBe(GAME);
		expect(await allParticipants(t, byCode.sessionId)).toHaveLength(1);
	});

	it("is null for no invite, an unknown invite, or a closed session", async () => {
		const t = setup();
		await expect(t.query(api.sessions.inviteGameType, {})).resolves.toBeNull();
		await expect(
			t.query(api.sessions.inviteGameType, { shareToken: "nope" }),
		).resolves.toBeNull();
		await expect(
			t.query(api.sessions.inviteGameType, { joinCode: "NOPE22" }),
		).resolves.toBeNull();
		for (const status of ["completed", "cancelled"] as const) {
			const { sessionId, shareToken } = await challenge(t);
			await setStatus(t, sessionId, status);
			await expect(
				t.query(api.sessions.inviteGameType, { shareToken }),
			).resolves.toBeNull();
		}
	});
});

describe("joinByCode", () => {
	it("adds a player and reports no card seat", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		const joined = await joinWithCode(t, joinCode, guestIdOf("one"));
		expect(joined).toEqual({
			sessionId,
			participantId: joined.participantId,
			gameType: GAME,
			seatClaimed: false,
		});
		expect(fields(await getDoc(t, joined.participantId))).toEqual({
			sessionId,
			guestId: guestIdOf("one"),
			displayName: JOINER_NAME,
			role: "player",
			connected: true,
			lastSeen: T0,
		});
	});

	it("normalizes the typed code", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		const typed = ` ${joinCode.slice(0, 3).toLowerCase()}-${joinCode.slice(3)}`;
		const joined = await joinWithCode(t, typed, guestIdOf("one"));
		expect(joined.sessionId).toBe(sessionId);
	});

	it("adds a spectator as a watcher", async () => {
		const t = setup();
		const { joinCode } = await room(t);
		const joined = await joinWithCode(t, joinCode, guestIdOf("watch"), {
			asSpectator: true,
		});
		expect(joined.seatClaimed).toBe(false);
		const row = await getDoc(t, joined.participantId);
		expect(row?.role).toBe("watcher");
		expect(row?.seat).toBeUndefined();
	});

	it("stores a signed-in joiner by user id, without their guest id", async () => {
		const t = setup();
		const { joinCode } = await room(t);
		const joined = await asUser(t).mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: "Joiner",
			guestId: guestIdOf("ignored"),
		});
		const row = await getDoc(t, joined.participantId);
		expect(row?.userId).toBe("user_joiner");
		expect(row?.guestId).toBeUndefined();
	});

	it("reclaims a guest's row and refreshes presence, not the name", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		const first = await joinWithCode(t, joinCode, guestIdOf("one"));
		await arrange(t, first.participantId, { connected: false });
		advance(1000);
		const again = await t.mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: "New name",
			guestId: guestIdOf("one"),
		});
		expect(again.participantId).toBe(first.participantId);
		const row = await getDoc(t, first.participantId);
		expect(row?.connected).toBe(true);
		expect(row?.lastSeen).toBe(T0 + 1000);
		expect(row?.displayName).toBe(JOINER_NAME);
		expect(await allParticipants(t, sessionId)).toHaveLength(2);
	});

	it("reclaims a signed-in user's row by user id, whatever the guest id", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		const first = await asUser(t).mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: "Joiner",
			guestId: guestIdOf("a"),
		});
		const again = await asUser(t).mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: "Joiner",
			guestId: guestIdOf("b"),
		});
		expect(again.participantId).toBe(first.participantId);
		expect(await allParticipants(t, sessionId)).toHaveLength(2);
	});

	it("keeps a returning row's role, whichever way they ask to join", async () => {
		const t = setup();
		const { joinCode } = await room(t);
		const watcher = await joinWithCode(t, joinCode, guestIdOf("watch"), {
			asSpectator: true,
		});
		await joinWithCode(t, joinCode, guestIdOf("watch"));
		expect((await getDoc(t, watcher.participantId))?.role).toBe("watcher");
		const player = await joinWithCode(t, joinCode, guestIdOf("play"));
		await joinWithCode(t, joinCode, guestIdOf("play"), { asSpectator: true });
		expect((await getDoc(t, player.participantId))?.role).toBe("player");
	});

	it("pins that signing in leaves the guest's old row behind", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		const asGuest = await joinWithCode(t, joinCode, guestIdOf("one"));
		const signedIn = await asUser(t).mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: guestIdOf("one"),
			guestId: guestIdOf("one"),
		});
		expect(signedIn.participantId).not.toBe(asGuest.participantId);
		expect(await allParticipants(t, sessionId)).toHaveLength(3);
	});

	it("ignores a seat secret outside card games", async () => {
		const t = setup();
		const { joinCode } = await room(t);
		const joined = await t.mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: "x",
			guestId: guestIdOf("one"),
			seatSecret: "secret",
		});
		expect(joined.seatClaimed).toBe(false);
	});

	it("answers roomNotFound for an unknown or closed room", async () => {
		const t = setup();
		await expectCode(
			joinWithCode(t, "NOPE22", guestIdOf("one")),
			"roomNotFound",
		);
		for (const status of ["completed", "cancelled"] as const) {
			const { sessionId, joinCode } = await room(t);
			await setStatus(t, sessionId, status);
			await expectCode(
				joinWithCode(t, joinCode, guestIdOf("one")),
				"roomNotFound",
			);
		}
	});

	it("still lets anyone into a room that has started", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		await arrange(t, sessionId, { status: "active" });
		const joined = await joinWithCode(t, joinCode, guestIdOf("one"));
		expect(joined.sessionId).toBe(sessionId);
	});

	it("answers roomLocked to a newcomer, but lets a known row back in", async () => {
		const t = setup();
		const { host, sessionId, hostId, joinCode } = await room(t);
		const known = await joinWithCode(t, joinCode, guestIdOf("known"));
		await host.mutation(api.sessions.setLocked, {
			sessionId,
			hostParticipantId: hostId,
			locked: true,
		});
		await expectCode(joinWithCode(t, joinCode, guestIdOf("new")), "roomLocked");
		const again = await joinWithCode(t, joinCode, guestIdOf("known"));
		expect(again.participantId).toBe(known.participantId);
	});

	it("answers roomFull to a newcomer at the cap, but lets a known row back in", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		const known = await joinWithCode(t, joinCode, guestIdOf("known"));
		await fillRoom(t, sessionId);
		await joinWithCode(t, joinCode, guestIdOf("last"), { asSpectator: true });
		await expectCode(joinWithCode(t, joinCode, guestIdOf("new")), "roomFull");
		await expectCode(
			asUser(t).mutation(api.sessions.joinByCode, {
				joinCode,
				displayName: JOINER_NAME,
			}),
			"roomFull",
		);
		await expectCode(
			joinWithCode(t, joinCode, guestIdOf("watcher"), { asSpectator: true }),
			"roomFull",
		);
		expect(await allParticipants(t, sessionId)).toHaveLength(
			MAX_ROOM_PARTICIPANTS,
		);
		const again = await joinWithCode(t, joinCode, guestIdOf("known"));
		expect(again.participantId).toBe(known.participantId);
	});

	it("answers removedByHost to a kicked row, even with the lock open", async () => {
		const t = setup();
		const { host, sessionId, hostId, joinCode } = await room(t);
		const kicked = await joinWithCode(t, joinCode, guestIdOf("kicked"));
		await host.mutation(api.sessions.kickParticipant, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: kicked.participantId,
		});
		await expectCode(
			joinWithCode(t, joinCode, guestIdOf("kicked")),
			"removedByHost",
		);
	});

	it("answers signInToJoin to a guest of a members-only room", async () => {
		const t = setup();
		const { joinCode } = await room(t, "signedInRequired");
		await expectCode(
			joinWithCode(t, joinCode, guestIdOf("one")),
			"signInToJoin",
		);
		await expect(
			asUser(t).mutation(api.sessions.joinByCode, {
				joinCode,
				displayName: "Joiner",
			}),
		).resolves.toMatchObject({ gameType: GAME });
	});
});

describe("joinByToken", () => {
	it("adds a player with no seat outside the duels", async () => {
		const t = setup();
		const { sessionId, shareToken } = await challenge(t);
		const joined = await joinWithToken(t, shareToken, guestIdOf("one"));
		expect(joined).toEqual({
			sessionId,
			participantId: joined.participantId,
			gameType: GAME,
			seatClaimed: false,
		});
		expect(fields(await getDoc(t, joined.participantId))).toEqual({
			sessionId,
			guestId: guestIdOf("one"),
			displayName: JOINER_NAME,
			role: "player",
			connected: true,
			lastSeen: T0,
		});
	});

	it("adds a spectator as a watcher", async () => {
		const t = setup();
		const { shareToken } = await challenge(t);
		const joined = await joinWithToken(t, shareToken, guestIdOf("watch"), {
			asSpectator: true,
		});
		expect((await getDoc(t, joined.participantId))?.role).toBe("watcher");
	});

	it("reclaims a row and refreshes presence", async () => {
		const t = setup();
		const { sessionId, shareToken } = await challenge(t);
		const first = await joinWithToken(t, shareToken, guestIdOf("one"));
		await arrange(t, first.participantId, { connected: false });
		advance(1000);
		const again = await joinWithToken(t, shareToken, guestIdOf("one"));
		expect(again.participantId).toBe(first.participantId);
		const row = await getDoc(t, first.participantId);
		expect(row?.connected).toBe(true);
		expect(row?.lastSeen).toBe(T0 + 1000);
		expect(await allParticipants(t, sessionId)).toHaveLength(2);
	});

	it("answers gameUnavailable for an unknown or closed token", async () => {
		const t = setup();
		await expectCode(
			joinWithToken(t, "nope", guestIdOf("one")),
			"gameUnavailable",
		);
		for (const status of ["completed", "cancelled"] as const) {
			const { sessionId, shareToken } = await challenge(t);
			await setStatus(t, sessionId, status);
			await expectCode(
				joinWithToken(t, shareToken, guestIdOf("one")),
				"gameUnavailable",
			);
		}
	});

	it("answers roomLocked, removedByHost, and signInToJoin like the code route", async () => {
		const t = setup();
		const { host, sessionId, hostId, shareToken } = await challenge(t);
		const kicked = await joinWithToken(t, shareToken, guestIdOf("kicked"));
		await host.mutation(api.sessions.kickParticipant, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: kicked.participantId,
		});
		await expectCode(
			joinWithToken(t, shareToken, guestIdOf("kicked")),
			"removedByHost",
		);
		await host.mutation(api.sessions.setLocked, {
			sessionId,
			hostParticipantId: hostId,
			locked: true,
		});
		await expectCode(
			joinWithToken(t, shareToken, guestIdOf("new")),
			"roomLocked",
		);

		const membersOnly = await challenge(t, "signedInRequired");
		await expectCode(
			joinWithToken(t, membersOnly.shareToken, guestIdOf("one")),
			"signInToJoin",
		);
	});
	it("answers roomFull at the cap like the code route", async () => {
		const t = setup();
		const { sessionId, shareToken } = await challenge(t);
		const known = await joinWithToken(t, shareToken, guestIdOf("known"));
		await fillRoom(t, sessionId);
		await joinWithToken(t, shareToken, guestIdOf("last"), {
			asSpectator: true,
		});
		await expectCode(
			joinWithToken(t, shareToken, guestIdOf("new")),
			"roomFull",
		);
		expect(await allParticipants(t, sessionId)).toHaveLength(
			MAX_ROOM_PARTICIPANTS,
		);
		const again = await joinWithToken(t, shareToken, guestIdOf("known"));
		expect(again.participantId).toBe(known.participantId);
	});
});

describe("getBundle", () => {
	it("is null for a missing session", async () => {
		const t = setup();
		await expect(
			t.query(api.sessions.getBundle, {
				sessionId: await deletedSessionId(t),
			}),
		).resolves.toBeNull();
	});

	it("keeps account ids and guest ids out", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		await joinWithCode(t, joinCode, guestIdOf("one"));
		const result = await t.query(api.sessions.getBundle, { sessionId });
		expect(Object.keys(result ?? {}).sort()).toEqual([
			"participants",
			"session",
		]);
		expect(result?.session._id).toBe(sessionId);
		expect(result?.participants).toHaveLength(2);
		expect(result?.session).not.toHaveProperty("hostUserId");
		expect(JSON.stringify(result)).not.toContain(HOST_USER);
		for (const row of result?.participants ?? []) {
			expect(row).not.toHaveProperty("guestId");
			expect(row).not.toHaveProperty("userId");
		}
	});
});

describe("a guest id that could be guessed", () => {
	const MALFORMED = [
		undefined,
		"",
		"guest_",
		"guest_123456",
		"guest_1a2b3c4d",
		"not-a-guest-id",
		` ${guestIdOf("one")}`,
		guestIdOf("one").replace("guest_", ""),
	];

	it("answers guestIdInvalid to a signed-out joiner, by code or link, and stores no row", async () => {
		const t = setup();
		const byCode = await room(t);
		const byLink = await challenge(t);
		for (const guestId of MALFORMED) {
			for (const asSpectator of [false, true]) {
				const joiner = { displayName: "Guest", guestId, asSpectator };
				await expectCode(
					t.mutation(api.sessions.joinByCode, {
						joinCode: byCode.joinCode,
						...joiner,
					}),
					"guestIdInvalid",
				);
				await expectCode(
					t.mutation(api.sessions.joinByToken, {
						shareToken: byLink.shareToken,
						...joiner,
					}),
					"guestIdInvalid",
				);
			}
		}
		expect(await allParticipants(t, byCode.sessionId)).toHaveLength(1);
		expect(await allParticipants(t, byLink.sessionId)).toHaveLength(1);
	});

	it("leaves a signed-in joiner alone, whatever guest id they send", async () => {
		const t = setup();
		const { joinCode } = await room(t);
		const { shareToken } = await challenge(t);
		for (const guestId of MALFORMED) {
			const joiner = { displayName: "Joiner", guestId };
			const byCode = await asUser(t).mutation(api.sessions.joinByCode, {
				joinCode,
				...joiner,
			});
			const byLink = await asUser(t).mutation(api.sessions.joinByToken, {
				shareToken,
				...joiner,
			});
			for (const { participantId } of [byCode, byLink]) {
				const row = await getDoc(t, participantId);
				expect(row?.userId).toBe("user_joiner");
				expect(row?.guestId).toBeUndefined();
			}
		}
	});

	it("never proves a row an older server stored with one", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		for (const guestId of ["", "guest_123456"]) {
			const seat = await t.run((ctx) =>
				ctx.db.insert("sessionParticipants", {
					sessionId,
					guestId,
					displayName: "Guest",
					role: "player",
					connected: true,
					lastSeen: T0,
				}),
			);
			const other = impostor(t);
			expect(
				await other.query(api.sessions.ownSeat, {
					sessionId,
					participantId: seat,
					guestId,
				}),
			).toBeNull();
			await expectCode(
				other.mutation(api.sessions.heartbeat, {
					participantId: seat,
					guestId,
				}),
				"participantNotFound",
			);
			await expectCode(joinWithCode(t, joinCode, guestId), "guestIdInvalid");
		}
	});
});

describe("a guest and an account on one browser", () => {
	const BROWSER = guestIdOf("shared");

	/** Everything a signed-out client on that browser can do with its guest id. */
	async function asTheGuest(
		t: T,
		joinCode: string,
		sessionId: SessionId,
		account: ParticipantId,
	) {
		const rejoined = await joinWithCode(t, joinCode, BROWSER);
		const seat = await impostor(t).query(api.sessions.ownSeat, {
			sessionId,
			participantId: account,
			guestId: BROWSER,
		});
		const heartbeat = impostor(t).mutation(api.sessions.heartbeat, {
			participantId: account,
			guestId: BROWSER,
		});
		return { rejoined: rejoined.participantId, seat, heartbeat };
	}

	it("never takes the account's seat for the guest's", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		const guest = await joinWithCode(t, joinCode, BROWSER);
		const account = await asUser(t).mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: "Joiner",
			guestId: BROWSER,
		});
		expect(account.participantId).not.toBe(guest.participantId);
		expect((await getDoc(t, account.participantId))?.guestId).toBeUndefined();

		const { rejoined, seat, heartbeat } = await asTheGuest(
			t,
			joinCode,
			sessionId,
			account.participantId,
		);
		expect(rejoined).toBe(guest.participantId);
		expect(seat).toBeNull();
		await expectCode(heartbeat, "participantNotFound");
	});

	it("never matches an account's row that still carries the browser's guest id", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		// No write path stores both today; a row from an older one, or a future
		// write that forgets to drop the guest id, must still not match.
		const account = await t.run((ctx) =>
			ctx.db.insert("sessionParticipants", {
				sessionId,
				userId: "user_joiner",
				guestId: BROWSER,
				displayName: "Joiner",
				role: "player",
				connected: true,
				lastSeen: T0,
			}),
		);

		const { rejoined, seat, heartbeat } = await asTheGuest(
			t,
			joinCode,
			sessionId,
			account,
		);
		expect(rejoined).not.toBe(account);
		expect((await getDoc(t, rejoined))?.userId).toBeUndefined();
		expect(seat).toBeNull();
		await expectCode(heartbeat, "participantNotFound");
		expect(
			(
				await asUser(t).mutation(api.sessions.joinByCode, {
					joinCode,
					displayName: "Joiner",
					guestId: BROWSER,
				})
			).participantId,
		).toBe(account);
	});
});

describe("heartbeat", () => {
	it("marks a row connected, with no identity", async () => {
		const t = setup();
		const { hostId } = await room(t);
		await arrange(t, hostId, { connected: false });
		advance(1000);
		const { serverNow } = await t.mutation(api.sessions.heartbeat, {
			participantId: hostId,
		});
		const row = await getDoc(t, hostId);
		expect(row?.connected).toBe(true);
		expect(row?.lastSeen).toBe(T0 + 1000);
		// The caller judges silence by this, not by its own clock.
		expect(serverNow).toBe(T0 + 1000);
	});

	it("brings an away player back to the same seat", async () => {
		const t = setup();
		const { sessionId, hostId, joinCode } = await room(t);
		const guest = await joinWithCode(t, joinCode, guestIdOf("one"));
		const away = async () => {
			const bundle = await t.query(api.sessions.getBundle, { sessionId });
			return awayPlayers(bundle?.participants ?? [], hostId, Date.now()).map(
				(row) => row._id,
			);
		};
		advance(SEAT_SILENT_AFTER_MS);
		expect(await away()).toEqual([]);
		advance(1);
		expect(await away()).toEqual([guest.participantId]);

		const again = await joinWithCode(t, joinCode, guestIdOf("one"));
		expect(again.participantId).toBe(guest.participantId);
		expect(await away()).toEqual([]);

		advance(SEAT_SILENT_AFTER_MS + 1);
		await t.mutation(api.sessions.heartbeat, {
			participantId: guest.participantId,
			guestId: guestIdOf("one"),
		});
		expect(await away()).toEqual([]);
		const bundle = await t.query(api.sessions.getBundle, { sessionId });
		expect(bundle?.participants).toHaveLength(2);
	});

	it("pins that a kicked row can mark itself connected again", async () => {
		const t = setup();
		const { host, sessionId, hostId, joinCode } = await room(t);
		const { participantId } = await joinWithCode(t, joinCode, guestIdOf("one"));
		await host.mutation(api.sessions.kickParticipant, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: participantId,
		});
		await t.mutation(api.sessions.heartbeat, { participantId });
		const row = await getDoc(t, participantId);
		expect(row?.connected).toBe(true);
		expect(row?.kickedAt).toBe(afterCommits(T0));
	});

	it("answers participantNotFound for a missing row", async () => {
		const t = setup();
		const { sessionId } = await room(t);
		await expectCode(
			t.mutation(api.sessions.heartbeat, {
				participantId: await deletedParticipantId(t, sessionId),
			}),
			"participantNotFound",
		);
	});
});

describe("ownSeat", () => {
	/**
	 * What a client asks: signed in as `subject` (or not), sending the seat this
	 * tab or phone holds and its guest id.
	 */
	function ownSeat(
		t: T,
		subject: string | undefined,
		sessionId: SessionId,
		participantId?: string,
		guestId = guestIdOf("device"),
	) {
		const caller = subject
			? impostor(t).withIdentity({ subject })
			: impostor(t);
		return caller.query(api.sessions.ownSeat, {
			sessionId,
			participantId,
			guestId,
		});
	}

	function joinSignedIn(t: T, joinCode: string) {
		return asUser(t).mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: "Joiner",
			guestId: guestIdOf("device"),
		});
	}

	it("keeps the seat a client holds while it is the caller's", async () => {
		const t = setup();
		const { sessionId, hostId, joinCode } = await room(t);
		const { participantId: guest } = await joinWithCode(
			t,
			joinCode,
			guestIdOf("one"),
		);
		expect(await ownSeat(t, HOST_USER, sessionId, hostId)).toBe(hostId);
		expect(
			await ownSeat(t, undefined, sessionId, guest, guestIdOf("one")),
		).toBe(guest);
	});

	it("gives a host who signed out and back in their seat, with none held", async () => {
		const t = setup();
		const { sessionId, hostId } = await room(t);
		expect(await ownSeat(t, HOST_USER, sessionId)).toBe(hostId);
	});

	it("gives the account its own seat over another account's left in the tab", async () => {
		const t = setup();
		const { sessionId, hostId, joinCode } = await room(t);
		const { participantId: joiner } = await joinSignedIn(t, joinCode);
		expect(await ownSeat(t, HOST_USER, sessionId, joiner)).toBe(hostId);
		expect(await ownSeat(t, "user_joiner", sessionId, hostId)).toBe(joiner);
	});

	it("is null for a guest or a stranger, whatever seat they hold", async () => {
		const t = setup();
		const { sessionId, hostId, joinCode } = await room(t);
		const { participantId: guest } = await joinWithCode(
			t,
			joinCode,
			guestIdOf("one"),
		);
		for (const held of [undefined, hostId, guest]) {
			expect(await ownSeat(t, undefined, sessionId, held)).toBeNull();
			expect(await ownSeat(t, "user_stranger", sessionId, held)).toBeNull();
		}
	});

	it("is null while signed out, even holding the account's seat", async () => {
		const t = setup();
		const { sessionId, hostId } = await room(t);
		expect(await ownSeat(t, undefined, sessionId, hostId)).toBeNull();
	});

	it("gives a kicked account nothing back", async () => {
		const t = setup();
		const { host, sessionId, hostId, joinCode } = await room(t);
		const { participantId: joiner } = await joinSignedIn(t, joinCode);
		await host.mutation(api.sessions.kickParticipant, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: joiner,
		});
		expect(await ownSeat(t, "user_joiner", sessionId, joiner)).toBeNull();
		expect(await ownSeat(t, "user_joiner", sessionId)).toBeNull();
	});

	it("ignores a held seat from another session or one that is not an id", async () => {
		const t = setup();
		const { sessionId, hostId } = await room(t);
		const other = await room(t);
		expect(await ownSeat(t, HOST_USER, sessionId, other.hostId)).toBe(hostId);
		expect(await ownSeat(t, HOST_USER, sessionId, "not-an-id")).toBe(hostId);
		expect(await ownSeat(t, undefined, sessionId, "not-an-id")).toBeNull();
	});
});

describe("a phone that predates the doubling cube", () => {
	const CUBE = { supportsDoublingCube: true };

	/** A backgammon game the host's account made on web, with or without the cube. */
	async function backgammon(t: T, doublingCube: boolean) {
		const { sessionId, participantId: hostId } = await signedInHost(t).mutation(
			api.backgammon.create,
			{ ...HOSTED, doublingCube },
		);
		return { sessionId, hostId, token: await shareTokenOf(t, sessionId) };
	}

	function joinAsAccount(
		t: T,
		shareToken: string,
		options: { asSpectator?: boolean; supportsDoublingCube?: boolean } = {},
		subject = "user_joiner",
	) {
		return asUser(t, subject).mutation(api.sessions.joinByToken, {
			shareToken,
			displayName: JOINER_NAME,
			guestId: guestIdOf("device"),
			...options,
		});
	}

	function ownSeat(
		t: T,
		subject: string,
		sessionId: SessionId,
		options: { participantId?: string; supportsDoublingCube?: boolean } = {},
	) {
		return asUser(t, subject).query(api.sessions.ownSeat, {
			sessionId,
			guestId: guestIdOf("device"),
			...options,
		});
	}

	it("gives a player's account seat in a cube game only to a client that can play it", async () => {
		const t = setup();
		const { sessionId, hostId, token } = await backgammon(t, true);
		const { participantId: joiner } = await joinAsAccount(t, token, CUBE);
		for (const [subject, seat] of [
			[HOST_USER, hostId],
			["user_joiner", joiner],
		] as const) {
			expect(await ownSeat(t, subject, sessionId)).toBeNull();
			expect(
				await ownSeat(t, subject, sessionId, { participantId: seat }),
			).toBeNull();
			expect(await ownSeat(t, subject, sessionId, CUBE)).toBe(seat);
			expect(
				await ownSeat(t, subject, sessionId, { ...CUBE, participantId: seat }),
			).toBe(seat);
		}
	});

	it("still gives a watcher of a cube game their row", async () => {
		const t = setup();
		const { sessionId, token } = await backgammon(t, true);
		const { participantId: watcher } = await joinAsAccount(t, token, {
			asSpectator: true,
		});
		expect(await ownSeat(t, "user_joiner", sessionId)).toBe(watcher);
	});

	it("gives the seat back with or without the flag in backgammon without the cube and in other games", async () => {
		const t = setup();
		const plain = await backgammon(t, false);
		const quiz = await room(t);
		for (const { sessionId, hostId } of [plain, quiz]) {
			expect(await ownSeat(t, HOST_USER, sessionId)).toBe(hostId);
			expect(await ownSeat(t, HOST_USER, sessionId, CUBE)).toBe(hostId);
		}
	});

	it("refuses a rejoin to a seat the account holds in a cube game without the flag", async () => {
		const t = setup();
		const { sessionId, hostId, token } = await backgammon(t, true);
		const { participantId: joiner } = await joinAsAccount(t, token, CUBE);
		await expectCode(joinAsAccount(t, token), "updateToPlayCube");
		await expectCode(
			joinAsAccount(t, token, {}, HOST_USER),
			"updateToPlayCube",
		);
		expect((await joinAsAccount(t, token, CUBE)).participantId).toBe(joiner);
		expect((await joinAsAccount(t, token, CUBE, HOST_USER)).participantId).toBe(
			hostId,
		);
		const game = await t.query(api.backgammon.getBundle, { sessionId });
		expect(game?.state?.whiteParticipantId).toBe(hostId);
		expect(game?.state?.blackParticipantId).toBe(joiner);
	});

	it("refuses a seat the account holds in a cube game to a spectator join without the flag", async () => {
		const t = setup();
		const { hostId, token } = await backgammon(t, true);
		const { participantId: joiner } = await joinAsAccount(t, token, CUBE);
		for (const subject of [HOST_USER, "user_joiner"]) {
			await expectCode(
				joinAsAccount(t, token, { asSpectator: true }, subject),
				"updateToPlayCube",
			);
		}
		expect(
			(await joinAsAccount(t, token, { ...CUBE, asSpectator: true }))
				.participantId,
		).toBe(joiner);
		expect(
			(await joinAsAccount(t, token, { ...CUBE, asSpectator: true }, HOST_USER))
				.participantId,
		).toBe(hostId);
		// A watcher coming back to watch is let in, flag or not.
		const { participantId: watcher } = await joinAsAccount(
			t,
			token,
			{ asSpectator: true },
			"user_watcher",
		);
		expect(
			(await joinAsAccount(t, token, { asSpectator: true }, "user_watcher"))
				.participantId,
		).toBe(watcher);
	});

	it("rejoins a seat without the flag in backgammon without the cube", async () => {
		const t = setup();
		const { hostId, token } = await backgammon(t, false);
		const { participantId: joiner } = await joinAsAccount(t, token);
		expect((await joinAsAccount(t, token)).participantId).toBe(joiner);
		expect((await joinAsAccount(t, token, {}, HOST_USER)).participantId).toBe(
			hostId,
		);
	});
});

describe("host controls", () => {
	async function roomWithGuest(t: T) {
		const created = await room(t);
		const { participantId } = await joinWithCode(
			t,
			created.joinCode,
			guestIdOf("one"),
		);
		return { ...created, guest: participantId };
	}

	function kick(
		t: T,
		sessionId: SessionId,
		hostParticipantId: ParticipantId,
		targetParticipantId: ParticipantId,
	) {
		return t.mutation(api.sessions.kickParticipant, {
			sessionId,
			hostParticipantId,
			targetParticipantId,
		});
	}

	it("kicks by stamping the row and disconnecting it", async () => {
		const t = setup();
		const { host, sessionId, hostId, guest } = await roomWithGuest(t);
		advance(1000);
		await host.mutation(api.sessions.kickParticipant, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: guest,
		});
		const row = await getDoc(t, guest);
		expect(row?.kickedAt).toBe(T0 + 1000);
		expect(row?.connected).toBe(false);
		expect(await allParticipants(t, sessionId)).toHaveLength(2);
	});

	it("answers gameNotFound for a missing session on every control", async () => {
		const t = setup();
		const { hostId, guest } = await roomWithGuest(t);
		const sessionId = await deletedSessionId(t);
		const hostParticipantId = hostId;
		await expectCode(kick(t, sessionId, hostId, guest), "gameNotFound");
		await expectCode(
			t.mutation(api.sessions.setLocked, {
				sessionId,
				hostParticipantId,
				locked: true,
			}),
			"gameNotFound",
		);
		await expectCode(
			t.mutation(api.sessions.rename, {
				sessionId,
				hostParticipantId,
				title: "x",
			}),
			"gameNotFound",
		);
		await expectCode(
			t.mutation(api.sessions.transferHost, {
				sessionId,
				hostParticipantId,
				targetParticipantId: guest,
			}),
			"gameNotFound",
		);
	});

	it("answers hostOnly to a non-host id, on every control", async () => {
		const t = setup();
		const { host, sessionId, guest } = await roomWithGuest(t);
		const args = { sessionId, hostParticipantId: guest };
		await expectCode(
			host.mutation(api.sessions.kickParticipant, {
				...args,
				targetParticipantId: guest,
			}),
			"hostOnly",
		);
		await expectCode(
			host.mutation(api.sessions.setLocked, { ...args, locked: true }),
			"hostOnly",
		);
		await expectCode(
			host.mutation(api.sessions.rename, { ...args, title: "x" }),
			"hostOnly",
		);
		await expectCode(
			host.mutation(api.sessions.transferHost, {
				...args,
				targetParticipantId: guest,
			}),
			"hostOnly",
		);
	});

	it("answers hostOnly when a signed-in host's id comes from anyone else", async () => {
		const t = setup();
		const { sessionId, hostId, guest } = await roomWithGuest(t);
		await expectCode(kick(impostor(t), sessionId, hostId, guest), "hostOnly");
		await expectCode(
			asUser(t).mutation(api.sessions.kickParticipant, {
				sessionId,
				hostParticipantId: hostId,
				targetParticipantId: guest,
			}),
			"hostOnly",
		);
		expect((await getDoc(t, guest))?.kickedAt).toBeUndefined();
	});

	it("lets a guest host prove itself with its guest id, and nobody else", async () => {
		const t = setup();
		const { sessionId, participantId } = await guestSolo(t);
		const args = { sessionId, hostParticipantId: participantId, locked: true };
		await expectCode(
			impostor(t).mutation(api.sessions.setLocked, args),
			"hostOnly",
		);
		await expectCode(
			impostor(t).mutation(api.sessions.setLocked, {
				...args,
				guestId: guestIdOf("other"),
			}),
			"hostOnly",
		);
		expect((await getDoc(t, sessionId))?.locked).toBeUndefined();
		await impostor(t).mutation(api.sessions.setLocked, {
			...args,
			guestId: guestIdOf("solver"),
		});
		expect((await getDoc(t, sessionId))?.locked).toBe(true);
	});

	it("answers hostCannotKickSelf", async () => {
		const t = setup();
		const { host, sessionId, hostId } = await room(t);
		await expectCode(
			host.mutation(api.sessions.kickParticipant, {
				sessionId,
				hostParticipantId: hostId,
				targetParticipantId: hostId,
			}),
			"hostCannotKickSelf",
		);
	});

	it("answers participantNotFound for a kick target that is gone or elsewhere", async () => {
		const t = setup();
		const { host, sessionId, hostId } = await room(t);
		const elsewhere = await room(t);
		for (const targetParticipantId of [
			elsewhere.hostId,
			await deletedParticipantId(t, sessionId),
		]) {
			await expectCode(
				host.mutation(api.sessions.kickParticipant, {
					sessionId,
					hostParticipantId: hostId,
					targetParticipantId,
				}),
				"participantNotFound",
			);
		}
	});

	it("sets and clears the lock", async () => {
		const t = setup();
		const { host, sessionId, hostId } = await room(t);
		const args = { sessionId, hostParticipantId: hostId };
		await host.mutation(api.sessions.setLocked, { ...args, locked: true });
		expect((await getDoc(t, sessionId))?.locked).toBe(true);
		await host.mutation(api.sessions.setLocked, { ...args, locked: false });
		expect((await getDoc(t, sessionId))?.locked).toBe(false);
	});

	it("renames with a trim, up to 80 characters", async () => {
		const t = setup();
		const { host, sessionId, hostId } = await room(t);
		const args = { sessionId, hostParticipantId: hostId };
		const longest = "x".repeat(80);
		await host.mutation(api.sessions.rename, {
			...args,
			title: `  ${longest}  `,
		});
		expect((await getDoc(t, sessionId))?.title).toBe(longest);
		for (const title of ["   ", "x".repeat(81)]) {
			await expectCode(
				host.mutation(api.sessions.rename, { ...args, title }),
				"titleLength",
			);
		}
		expect((await getDoc(t, sessionId))?.title).toBe(longest);
	});

	it("transfers to a guest, keeping the old host's user id on the session", async () => {
		const t = setup();
		const { host, sessionId, hostId, guest } = await roomWithGuest(t);
		await host.mutation(api.sessions.transferHost, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: guest,
		});
		const session = await getDoc(t, sessionId);
		expect(session?.hostParticipantId).toBe(guest);
		expect(session?.hostUserId).toBe(HOST_USER);
		expect((await getDoc(t, guest))?.role).toBe("host");
		const oldHost = await getDoc(t, hostId);
		expect(oldHost?.role).toBe("player");
		await expectCode(
			host.mutation(api.sessions.setLocked, {
				sessionId,
				hostParticipantId: hostId,
				locked: true,
			}),
			"hostOnly",
		);
	});

	it("moves the seat named host to the new host", async () => {
		const t = setup();
		const { host, sessionId, hostId, guest } = await roomWithGuest(t);
		await host.mutation(api.sessions.transferHost, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: guest,
		});
		expect((await getDoc(t, hostId))?.seat).toBeUndefined();
		expect((await getDoc(t, guest))?.seat).toBe("host");
	});

	it("refuses to hand hosting to the host themself", async () => {
		const t = setup();
		const { host, sessionId, hostId } = await roomWithGuest(t);
		await expectCode(
			host.mutation(api.sessions.transferHost, {
				sessionId,
				hostParticipantId: hostId,
				targetParticipantId: hostId,
			}),
			"participantNotFound",
		);
		const row = await getDoc(t, hostId);
		expect(row?.role).toBe("host");
		expect(row?.seat).toBe("host");
	});

	it("leaves a game seat in place when the host hands over", async () => {
		const t = setup();
		const { host, sessionId, hostId, guest } = await roomWithGuest(t);
		await t.run(async (ctx) => {
			await ctx.db.patch(guest, { seat: "red" });
		});
		await host.mutation(api.sessions.transferHost, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: guest,
		});
		expect((await getDoc(t, hostId))?.seat).toBeUndefined();
		expect((await getDoc(t, guest))?.seat).toBe("red");
	});

	it("moves the session's user id to a signed-in target", async () => {
		const t = setup();
		const { host, sessionId, hostId, joinCode } = await room(t);
		const joined = await asUser(t).mutation(api.sessions.joinByCode, {
			joinCode,
			displayName: "Joiner",
		});
		await host.mutation(api.sessions.transferHost, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: joined.participantId,
		});
		expect((await getDoc(t, sessionId))?.hostUserId).toBe("user_joiner");
		await asUser(t).mutation(api.sessions.setLocked, {
			sessionId,
			hostParticipantId: joined.participantId,
			locked: true,
		});
		expect((await getDoc(t, sessionId))?.locked).toBe(true);
	});

	it("answers participantNotFound for a transfer target that is kicked, gone, or elsewhere", async () => {
		const t = setup();
		const { host, sessionId, hostId, guest } = await roomWithGuest(t);
		await host.mutation(api.sessions.kickParticipant, {
			sessionId,
			hostParticipantId: hostId,
			targetParticipantId: guest,
		});
		const elsewhere = await room(t);
		for (const targetParticipantId of [
			guest,
			elsewhere.hostId,
			await deletedParticipantId(t, sessionId),
		]) {
			await expectCode(
				host.mutation(api.sessions.transferHost, {
					sessionId,
					hostParticipantId: hostId,
					targetParticipantId,
				}),
				"participantNotFound",
			);
		}
	});
});

describe("cancel", () => {
	function cancel(
		caller: Pick<T, "mutation">,
		sessionId: SessionId,
		hostParticipantId: ParticipantId,
		guestId?: string,
	) {
		return caller.mutation(api.sessions.cancel, {
			sessionId,
			hostParticipantId,
			guestId,
		});
	}

	it("lets the host call off a lobby", async () => {
		const t = setup();
		const { host, sessionId, hostId } = await room(t);
		advance(1000);
		await cancel(host, sessionId, hostId);
		expect(fields(await getDoc(t, sessionId))).toMatchObject({
			status: "cancelled",
			endedAt: T0 + 1000,
			completedReason: "cancelled",
		});
	});

	it("closes the room to its code and its share link", async () => {
		const t = setup();
		const byCode = await room(t);
		const byLink = await challenge(t);
		await cancel(byCode.host, byCode.sessionId, byCode.hostId);
		await cancel(byLink.host, byLink.sessionId, byLink.hostId);
		await expectCode(
			joinWithCode(t, byCode.joinCode, guestIdOf("late")),
			"roomNotFound",
		);
		await expectCode(
			joinWithToken(t, byLink.shareToken, guestIdOf("late")),
			"gameUnavailable",
		);
		expect(
			await t.query(api.sessions.inviteGameType, {
				joinCode: byCode.joinCode,
			}),
		).toBeNull();
	});

	it("refuses a player who is not the host", async () => {
		const t = setup();
		const { sessionId, joinCode } = await room(t);
		const guestId = guestIdOf("one");
		const { participantId } = await joinWithCode(t, joinCode, guestId);
		await expectCode(cancel(t, sessionId, participantId, guestId), "hostOnly");
		expect((await getDoc(t, sessionId))?.status).toBe("lobby");
	});

	it("refuses someone naming the host's seat", async () => {
		const t = setup();
		const { sessionId, hostId } = await room(t);
		await expectCode(cancel(asUser(t), sessionId, hostId), "hostOnly");
		await expectCode(
			cancel(t, sessionId, hostId, guestIdOf("stranger")),
			"hostOnly",
		);
		expect((await getDoc(t, sessionId))?.status).toBe("lobby");
	});

	it.each(["active", "completed"] as const)(
		"refuses a game that is %s",
		async (status) => {
			const t = setup();
			const { host, sessionId, hostId } = await room(t);
			await arrange(t, sessionId, { status });
			await expectCode(cancel(host, sessionId, hostId), "gameAlreadyStarted");
			expect((await getDoc(t, sessionId))?.status).toBe(status);
		},
	);

	it("changes nothing when cancelled twice", async () => {
		const t = setup();
		const { host, sessionId, hostId } = await room(t);
		await cancel(host, sessionId, hostId);
		advance(1000);
		await cancel(host, sessionId, hostId);
		expect((await getDoc(t, sessionId))?.endedAt).toBe(T0);
	});

	it("shows an open waiting room the cancellation", async () => {
		const t = setup();
		const { host, sessionId, hostId, joinCode } = await room(t);
		await joinWithCode(t, joinCode, guestIdOf("waiting"));
		await cancel(host, sessionId, hostId);
		const bundle = await t.query(api.quiz.getBundle, { sessionId });
		expect(bundle?.session.status).toBe("cancelled");
	});

	it("never lets a cancelled game start", async () => {
		const t = setup();
		const { host, sessionId, hostId } = await room(t);
		await cancel(host, sessionId, hostId);
		await expectCode(
			t.run(async (ctx) => {
				const session = await ctx.db.get(sessionId);
				if (session) await startSession(ctx, session, T0);
			}),
			"gameCancelled",
		);
		expect((await getDoc(t, sessionId))?.status).toBe("cancelled");
	});
});

describe("listParticipation", () => {
	it("answers a guest with an empty list", async () => {
		const t = setup();
		await hostSession(t, GAME, "solo");
		expect(await t.query(api.sessions.listParticipation, {})).toEqual([]);
	});

	it("lists hosted and joined sessions newest first, with the caller's own row", async () => {
		const t = setup();
		const hosted = await hostSession(t, GAME, "solo");
		const joinedRoom = await room(t);
		const joined = await t
			.withIdentity({ subject: HOST_USER })
			.mutation(api.sessions.joinByCode, {
				joinCode: joinedRoom.joinCode,
				displayName: "Host",
			});
		expect(joined.participantId).toBe(joinedRoom.hostId);
		const created = await asUser(t, "user_other").mutation(
			api.sessions.create,
			{
				gameType: GAME,
				joinMode: "room",
				authPolicy: "guestAllowed",
				title: "Theirs",
				displayName: "Other",
			},
		);
		const theirs = await t
			.withIdentity({ subject: HOST_USER })
			.mutation(api.sessions.joinByCode, {
				joinCode: created.joinCode as string,
				displayName: "Host",
			});
		const rows = await t
			.withIdentity({ subject: HOST_USER })
			.query(api.sessions.listParticipation, {});
		expect(rows.map((row) => row.session._id)).toEqual([
			created.sessionId,
			joinedRoom.sessionId,
			hosted.sessionId,
		]);
		expect(rows.map((row) => row.participant._id)).toEqual([
			theirs.participantId,
			joinedRoom.hostId,
			hosted.hostId,
		]);
		expect(rows.map((row) => row.participant.role)).toEqual([
			"player",
			"host",
			"host",
		]);
		expect(Object.keys(rows[0]).sort()).toEqual(["participant", "session"]);
	});

	it("skips a row whose session is gone", async () => {
		const t = setup();
		const { sessionId } = await hostSession(t, GAME, "solo");
		await t.run((ctx) => ctx.db.delete(sessionId));
		await expect(
			t
				.withIdentity({ subject: HOST_USER })
				.query(api.sessions.listParticipation, {}),
		).resolves.toEqual([]);
	});

	it("reads only the latest 100 rows", async () => {
		const t = setup();
		const oldest = await hostSession(t, GAME, "solo");
		for (let index = 0; index < 100; index += 1) {
			await hostSession(t, GAME, "solo");
		}
		const rows = await t
			.withIdentity({ subject: HOST_USER })
			.query(api.sessions.listParticipation, {});
		expect(rows).toHaveLength(100);
		expect(rows.map((row) => row.session._id)).not.toContain(oldest.sessionId);
	});
});

describe("finishedCoachGames", () => {
	/** A finished session of `gameType`; a card or dice one plays `tableGameId`. */
	async function finished(
		t: T,
		gameType: "backgammon" | "card-games" | "dice-games" | "chess",
		tableGameId?: string,
	) {
		const hosted = await hostSession(t, gameType, "solo");
		if (tableGameId) {
			await t.run((ctx) =>
				ctx.db.insert("cardGameStates", {
					sessionId: hosted.sessionId,
					gameId: tableGameId,
					options: [],
					seats: [],
					status: "finished",
					version: 0,
					createdAt: T0,
					updatedAt: T0,
				}),
			);
		}
		await setStatus(t, hosted.sessionId, "completed");
		return hosted;
	}

	it("has none for a guest", async () => {
		const t = setup();
		await expect(t.query(api.sessions.finishedCoachGames, {})).resolves.toEqual(
			[],
		);
	});

	it("has none for a new player, and leaves out games still being played", async () => {
		const t = setup();
		const playing = await hostSession(t, "card-games", "solo");
		await t.run((ctx) =>
			ctx.db.insert("cardGameStates", {
				sessionId: playing.sessionId,
				gameId: "pesten",
				options: [],
				seats: [],
				status: "playing",
				version: 0,
				createdAt: T0,
				updatedAt: T0,
			}),
		);
		await finished(t, "chess");
		await finished(t, "card-games", "klaverjassen");
		await finished(t, "dice-games", "mexen");
		await expect(
			asUser(t, HOST_USER).query(api.sessions.finishedCoachGames, {}),
		).resolves.toEqual([]);
	});

	it("names each coached game the account has finished", async () => {
		const t = setup();
		await finished(t, "card-games", "pesten");
		await finished(t, "dice-games", "yatzy");
		await finished(t, "backgammon");
		await expect(
			asUser(t, HOST_USER)
				.query(api.sessions.finishedCoachGames, {})
				.then((games) => games.sort()),
		).resolves.toEqual(["backgammon", "pesten", "yatzy"]);
		await expect(
			asUser(t).query(api.sessions.finishedCoachGames, {}),
		).resolves.toEqual([]);
	});

	it("leaves out a game the account only watched", async () => {
		const t = setup();
		const { hostId } = await finished(t, "dice-games", "yatzy");
		await arrange(t, hostId, { role: "watcher" });
		await expect(
			asUser(t, HOST_USER).query(api.sessions.finishedCoachGames, {}),
		).resolves.toEqual([]);
	});
});

describe("ownership", () => {
	it("answers participantNotFound to a heartbeat for someone else", async () => {
		const t = setup();
		const { joinCode } = await room(t);
		const { participantId } = await joinWithCode(t, joinCode, guestIdOf("one"));
		await arrange(t, participantId, { connected: false, lastSeen: 0 });
		for (const caller of impostors(t, { userIds: [HOST_USER] })) {
			await expectCode(
				caller.mutation(api.sessions.heartbeat, { participantId }),
				"participantNotFound",
			);
		}
		expect(fields(await getDoc(t, participantId))).toMatchObject({
			connected: false,
			lastSeen: 0,
		});
		await t.mutation(api.sessions.heartbeat, { participantId });
		expect((await getDoc(t, participantId))?.connected).toBe(true);
	});
});
