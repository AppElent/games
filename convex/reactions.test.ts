import { getHitsterCard } from "@arcadeclub/core/hitster-packs";
import { REACTION_COOLDOWN_MS } from "@arcadeclub/core/reactions";
import { SCREEN_HEARTBEAT_MS } from "@arcadeclub/core/sound";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import {
	advance,
	expectCode,
	freezeClock,
	guestIdOf,
	HOSTED,
	hostSession,
	impostor,
	joinWithCode,
	type ParticipantId,
	type SessionId,
	setup,
	signedInHost,
	type T,
} from "./test.helpers";

freezeClock();

/** A Music Timeline room started with one guest; the host plays the mystery song. */
async function musicRoom(t: T) {
	const host = signedInHost(t);
	const created = await host.mutation(api.hitster.create, {
		...HOSTED,
		mode: "original",
		packId: "normal",
		targetCards: 5,
		turnTimerSeconds: 30,
		playbackMode: "hostDevice",
	});
	const joinCode = created.joinCode as string;
	const guest = (await joinWithCode(t, joinCode, guestIdOf("noor")))
		.participantId;
	await t.mutation(api.hitster.start, {
		sessionId: created.sessionId,
		participantId: created.participantId,
	});
	const state = await t.run((ctx) =>
		ctx.db
			.query("hitsterGameStates")
			.withIndex("by_session", (q) => q.eq("sessionId", created.sessionId))
			.unique(),
	);
	if (!state?.currentCardId) throw new Error("no mystery card");
	return {
		// The card the deal really drew, so no public timeline holds it too.
		cardId: state.currentCardId,
		sessionId: created.sessionId,
		hostId: created.participantId,
		guest,
		joinCode,
	};
}

/** Beat the Clock: Comets host + noor, Rockets daan + mila, ready for the host's turn. */
async function clockRoom(t: T) {
	const host = signedInHost(t);
	const created = await host.mutation(api.beatTheClock.create, {
		...HOSTED,
		packId: "everyday",
		locale: "en",
		turnSeconds: 30,
		target: 20,
		teamCount: 2,
	});
	const joinCode = created.joinCode as string;
	const join = async (name: string) =>
		(await joinWithCode(t, joinCode, guestIdOf(name))).participantId;
	const hostId = created.participantId;
	const noor = await join("noor");
	const daan = await join("daan");
	const mila = await join("mila");
	const s = (participantId: ParticipantId) => ({
		sessionId: created.sessionId,
		participantId,
	});
	for (const [id, team] of [
		[hostId, 0],
		[noor, 0],
		[daan, 1],
		[mila, 1],
	] as const) {
		await t.mutation(api.beatTheClock.pickTeam, { ...s(id), team });
	}
	await t.mutation(api.beatTheClock.start, s(hostId));
	return {
		sessionId: created.sessionId,
		joinCode,
		hostId,
		noor,
		daan,
		mila,
		s,
	};
}

function react(
	t: T,
	sessionId: SessionId,
	participantId: ParticipantId,
	emoji: "👏" | "😂" | "😮" | "🔥" | "🎉" = "🔥",
) {
	return t.mutation(api.reactions.send, { sessionId, participantId, emoji });
}

describe("reactions.send", () => {
	it("shows a reaction to the room, newest first", async () => {
		const t = setup();
		const room = await musicRoom(t);
		expect(await react(t, room.sessionId, room.guest, "😂")).toBe("sent");
		const recent = await t.query(api.reactions.recent, {
			sessionId: room.sessionId,
		});
		expect(recent).toEqual([
			expect.objectContaining({ participantId: room.guest, emoji: "😂" }),
		]);
	});

	it("ignores a second reaction within the cooldown", async () => {
		const t = setup();
		const room = await musicRoom(t);
		expect(await react(t, room.sessionId, room.guest)).toBe("sent");
		advance(REACTION_COOLDOWN_MS - 100);
		expect(await react(t, room.sessionId, room.guest, "🎉")).toBe("cooldown");
		advance(200);
		expect(await react(t, room.sessionId, room.guest, "🎉")).toBe("sent");
		const recent = await t.query(api.reactions.recent, {
			sessionId: room.sessionId,
		});
		expect(recent.map((r) => r.emoji)).toEqual(["🎉", "🔥"]);
	});

	it("keeps the Music Timeline DJ quiet while the song is secret", async () => {
		const t = setup();
		const room = await musicRoom(t);
		expect(await react(t, room.sessionId, room.hostId)).toBe("secret");
		// The guest, who cannot see the song, may react.
		expect(await react(t, room.sessionId, room.guest)).toBe("sent");
	});

	it("keeps whoever sees Beat the Clock's words quiet while they are secret", async () => {
		const t = setup();
		const room = await clockRoom(t);
		// Before the clock runs nobody sees the words.
		expect(await react(t, room.sessionId, room.hostId)).toBe("sent");
		advance(REACTION_COOLDOWN_MS + 100);
		await t.mutation(api.beatTheClock.goTurn, room.s(room.hostId));
		// The describer and the referees see the words; the guessing teammate does not.
		expect(await react(t, room.sessionId, room.hostId)).toBe("secret");
		expect(await react(t, room.sessionId, room.daan)).toBe("secret");
		expect(await react(t, room.sessionId, room.noor)).toBe("sent");
		// A pause hides the words from everyone, but those who saw them still know.
		advance(REACTION_COOLDOWN_MS + 100);
		await t.mutation(api.beatTheClock.pause, room.s(room.hostId));
		expect(await react(t, room.sessionId, room.hostId)).toBe("secret");
		expect(await react(t, room.sessionId, room.daan)).toBe("secret");
		expect(await react(t, room.sessionId, room.noor)).toBe("sent");
		await t.mutation(api.beatTheClock.resume, room.s(room.hostId));
		expect(await react(t, room.sessionId, room.daan)).toBe("secret");
		// Once sent, the words are everyone's.
		await t.mutation(api.beatTheClock.send, room.s(room.hostId));
		expect(await react(t, room.sessionId, room.daan)).toBe("sent");
	});

	it("keeps a referee who leaves and rejoins mid-turn quiet", async () => {
		const t = setup();
		const room = await clockRoom(t);
		await t.mutation(api.beatTheClock.goTurn, room.s(room.hostId));
		await t.mutation(api.beatTheClock.pause, room.s(room.hostId));
		await t.mutation(api.beatTheClock.leave, room.s(room.daan));
		const back = await joinWithCode(t, room.joinCode, guestIdOf("daan"));
		expect(back.participantId).toBe(room.daan);
		expect(await react(t, room.sessionId, room.daan)).toBe("secret");
	});

	it("needs the caller's own seat", async () => {
		const t = setup();
		const room = await musicRoom(t);
		await expectCode(
			impostor(t).mutation(api.reactions.send, {
				sessionId: room.sessionId,
				participantId: room.guest,
				emoji: "🔥",
			}),
			"notInGame",
		);
	});

	it("is only for the party games", async () => {
		const t = setup();
		const { sessionId, hostId } = await hostSession(
			t,
			"backgammon",
			"room",
			"hostChoice",
		);
		await expectCode(react(t, sessionId, hostId), "gameUnavailable");
	});
});

describe("reactions.cleanUp", () => {
	it("deletes reactions older than an hour", async () => {
		const t = setup();
		const room = await musicRoom(t);
		await react(t, room.sessionId, room.guest);
		advance(60 * 60 * 1000 - 1000);
		await t.mutation(internal.reactions.cleanUp, {});
		expect(
			await t.query(api.reactions.recent, { sessionId: room.sessionId }),
		).toHaveLength(1);
		advance(2000);
		await t.mutation(internal.reactions.cleanUp, {});
		expect(
			await t.query(api.reactions.recent, { sessionId: room.sessionId }),
		).toHaveLength(0);
	});
});

describe("sessions.screenByCode", () => {
	it("finds a party room by its code, in any case and spacing", async () => {
		const t = setup();
		const room = await musicRoom(t);
		const code = room.joinCode.toLowerCase();
		const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
		expect(
			await impostor(t).query(api.sessions.screenByCode, { joinCode: spaced }),
		).toEqual({ sessionId: room.sessionId, gameType: "hitster" });
	});

	it("is null for an unknown code, another game or a cancelled room", async () => {
		const t = setup();
		expect(
			await t.query(api.sessions.screenByCode, { joinCode: "ZZZZZZ" }),
		).toBeNull();
		expect(
			await t.query(api.sessions.screenByCode, { joinCode: "" }),
		).toBeNull();
		const duel = await hostSession(t, "backgammon", "room", "hostChoice");
		expect(
			await t.query(api.sessions.screenByCode, {
				joinCode: duel.joinCode as string,
			}),
		).toBeNull();
		const host = signedInHost(t);
		const clock = await host.mutation(api.beatTheClock.create, {
			...HOSTED,
			packId: "everyday",
			locale: "en",
			turnSeconds: 30,
			target: 20,
			teamCount: 2,
		});
		await host.mutation(api.sessions.cancel, {
			sessionId: clock.sessionId,
			hostParticipantId: clock.participantId,
		});
		expect(
			await t.query(api.sessions.screenByCode, {
				joinCode: clock.joinCode as string,
			}),
		).toBeNull();
	});
});

describe("sessions.screenSeen", () => {
	it("tells the room's phones a TV screen is open, writing at most twice a heartbeat", async () => {
		const t = setup();
		const room = await musicRoom(t);
		const screen = impostor(t);
		await screen.mutation(api.sessions.screenSeen, {
			sessionId: room.sessionId,
		});
		const first = (
			await t.query(api.hitster.getBundle, { sessionId: room.sessionId })
		)?.session.screenSeenAt;
		expect(first).toBeGreaterThanOrEqual(Date.now());
		advance(SCREEN_HEARTBEAT_MS / 4);
		await screen.mutation(api.sessions.screenSeen, {
			sessionId: room.sessionId,
		});
		expect(
			(await t.query(api.hitster.getBundle, { sessionId: room.sessionId }))
				?.session.screenSeenAt,
		).toBe(first);
		advance(SCREEN_HEARTBEAT_MS);
		await screen.mutation(api.sessions.screenSeen, {
			sessionId: room.sessionId,
		});
		expect(
			(await t.query(api.hitster.getBundle, { sessionId: room.sessionId }))
				?.session.screenSeenAt,
		).toBeGreaterThan((first as number) + SCREEN_HEARTBEAT_MS);
	});

	it("ignores a room that is not a party game", async () => {
		const t = setup();
		const duel = await hostSession(t, "backgammon", "room", "hostChoice");
		await t.mutation(api.sessions.screenSeen, { sessionId: duel.sessionId });
		const doc = await t.run((ctx) => ctx.db.get(duel.sessionId));
		expect(doc?.screenSeenAt).toBeUndefined();
	});
});

describe("reactions.clock", () => {
	it("tells anyone the server's time, no seat needed", async () => {
		const t = setup();
		const before = Date.now();
		const now = await t.mutation(api.reactions.clock, {});
		expect(now).toBeGreaterThanOrEqual(before);
	});
});

describe("the TV screen's view", () => {
	it("never carries the Music Timeline song before the reveal", async () => {
		const t = setup();
		const room = await musicRoom(t);
		const card = getHitsterCard("normal", room.cardId);
		if (!card) throw new Error("no card");
		const tv = await impostor(t).query(api.hitster.getBundle, {
			sessionId: room.sessionId,
		});
		const json = JSON.stringify(tv);
		expect(tv?.state?.currentCardId).toBeUndefined();
		expect(tv?.hostPlayback).toBeNull();
		expect(json).not.toContain(`"${room.cardId}"`);
		expect(json).not.toContain(card.title);
		expect(json).not.toContain('deck"');
		expect(json).not.toContain("userId");
		expect(json).not.toContain("UserId");
	});

	it("never carries Beat the Clock's words while they are secret", async () => {
		const t = setup();
		const room = await clockRoom(t);
		await t.mutation(api.beatTheClock.goTurn, room.s(room.hostId));
		const tv = await impostor(t).query(api.beatTheClock.getBundle, {
			sessionId: room.sessionId,
		});
		expect(tv?.words).toBeNull();
		expect(tv?.state.turn?.words).toBeUndefined();
		const describer = await t.query(
			api.beatTheClock.getBundle,
			room.s(room.hostId),
		);
		for (const word of describer?.words ?? []) {
			expect(JSON.stringify(tv)).not.toContain(JSON.stringify(word));
		}
	});
});
