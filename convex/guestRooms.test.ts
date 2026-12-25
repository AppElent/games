/**
 * A guest hosts a Beat the Clock or Music Timeline room within the guest
 * limits (APP-1285, designs/guest-hosting/APP-1285-data-model.md).
 */
import { GAME_SESSION_POLICY, guestsCanHost } from "@arcadeclub/core/games";
import {
	GUEST_ROOM_CAP_WINDOW_MS,
	GUEST_ROOM_IDLE_MS,
	GUEST_ROOMS_PER_HOUR,
	guestHostingState,
} from "@arcadeclub/core/guest-hosting";
import { describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import {
	advance,
	expectCode,
	freezeClock,
	getDoc,
	guestIdOf,
	HOST_USER,
	joinWithCode,
	type ParticipantId,
	type SessionId,
	setup,
	signedInHost,
	type T,
	T0,
} from "./test.helpers";

freezeClock();

const GUEST = guestIdOf("guest-host");

const CLOCK = {
	title: "Party",
	displayName: "Sam",
	packId: "everyday",
	locale: "en",
	turnSeconds: 30,
	target: 20,
	teamCount: 2,
};

const TIMELINE = {
	title: "Party",
	displayName: "Sam",
	mode: "original",
	packId: "normal",
	targetCards: 5,
	turnTimerSeconds: 30,
	playbackMode: "hostDevice",
} as const;

function hostClock(t: T, guestId = GUEST) {
	return t.mutation(api.beatTheClock.create, { ...CLOCK, guestId });
}

async function guestRoomCount(t: T) {
	return (await t.run((ctx) => ctx.db.query("guestRooms").collect())).length;
}

/** `count` guest rooms opened now by other guests, so the cap fills up. */
async function fillCap(t: T, count: number) {
	const filler = await signedInHost(t).mutation(api.beatTheClock.create, {
		...CLOCK,
	});
	await t.run(async (ctx) => {
		for (let index = 0; index < count; index += 1) {
			await ctx.db.insert("guestRooms", {
				guestId: guestIdOf(`f${index}`),
				sessionId: filler.sessionId,
			});
		}
	});
}

function expire(t: T) {
	return t.mutation(internal.guestRooms.expire, {});
}

describe("which games a guest may host", () => {
	it("is Beat the Clock and Music Timeline only", () => {
		const games = Object.keys(GAME_SESSION_POLICY).filter((game) =>
			guestsCanHost(game as keyof typeof GAME_SESSION_POLICY),
		);
		expect(games.sort()).toEqual(["beat-the-clock", "hitster"]);
	});

	it.each(
		Object.entries(GAME_SESSION_POLICY).filter(
			([game, policy]) =>
				policy.joinMode !== "solo" &&
				!guestsCanHost(game as keyof typeof GAME_SESSION_POLICY),
		),
	)("refuses a guest host for %s", async (gameType, policy) => {
		const t = setup();
		await expectCode(
			t.mutation(api.sessions.create, {
				gameType: gameType as keyof typeof GAME_SESSION_POLICY,
				joinMode: policy.joinMode,
				authPolicy: policy.authPolicy,
				title: "Game",
				displayName: "Guest",
				guestId: GUEST,
			}),
			// A card or dice table is refused before hosting is considered.
			"seatSecret" in policy ? "gameUnavailable" : "signInToHost",
		);
		expect(await guestRoomCount(t)).toBe(0);
	});

	it("refuses a guest host of a guest game outside a room", async () => {
		const t = setup();
		await expectCode(
			t.mutation(api.sessions.create, {
				gameType: "beat-the-clock",
				joinMode: "challenge",
				authPolicy: "guestAllowed",
				title: "Game",
				displayName: "Guest",
				guestId: GUEST,
			}),
			"signInToHost",
		);
	});
});

describe("a guest hosts Beat the Clock", () => {
	it("plays a full turn with the players' phones", async () => {
		const t = setup();
		const room = await hostClock(t);
		const session = await getDoc(t, room.sessionId);
		expect(session?.hostUserId).toBeUndefined();
		expect(await guestRoomCount(t)).toBe(1);

		const join = async (label: string) =>
			(await joinWithCode(t, room.joinCode as string, guestIdOf(label)))
				.participantId;
		const noor = await join("noor");
		const daan = await join("daan");
		const mila = await join("mila");
		const s = (participantId: ParticipantId) => ({
			sessionId: room.sessionId,
			participantId,
		});
		await t.mutation(api.beatTheClock.pickTeam, {
			...s(room.participantId),
			team: 0,
		});
		await t.mutation(api.beatTheClock.pickTeam, { ...s(noor), team: 0 });
		await t.mutation(api.beatTheClock.pickTeam, { ...s(daan), team: 1 });
		await t.mutation(api.beatTheClock.pickTeam, { ...s(mila), team: 1 });
		await t.mutation(api.beatTheClock.start, s(room.participantId));
		await t.mutation(api.beatTheClock.goTurn, s(room.participantId));
		for (const index of [0, 1]) {
			await t.mutation(api.beatTheClock.tick, {
				...s(room.participantId),
				index,
				guessed: true,
			});
		}
		await t.mutation(api.beatTheClock.send, s(room.participantId));
		await t.mutation(api.beatTheClock.confirmCheck, s(daan));
		await t.mutation(api.beatTheClock.next, s(daan));
		const state = await t.run((ctx) =>
			ctx.db
				.query("beatTheClockStates")
				.withIndex("by_session", (q) => q.eq("sessionId", room.sessionId))
				.unique(),
		);
		expect(state?.scores).toEqual([2, 0]);
		expect(state?.phase).toBe("ready");
	});
});

describe("a guest hosts Music Timeline", () => {
	it("opens a room another phone joins and starts", async () => {
		const t = setup();
		const room = await t.mutation(api.hitster.create, {
			...TIMELINE,
			guestId: GUEST,
		});
		const joined = await joinWithCode(
			t,
			room.joinCode as string,
			guestIdOf("two"),
		);
		expect(joined.sessionId).toBe(room.sessionId);
		await t.mutation(api.hitster.start, {
			sessionId: room.sessionId,
			participantId: room.participantId,
		});
		const session = await getDoc(t, room.sessionId);
		expect(session?.status).toBe("active");
		expect(await guestRoomCount(t)).toBe(1);
	});
});

describe("signing in mid-session", () => {
	it("keeps the room and every player, and the account hosts", async () => {
		const t = setup();
		const room = await hostClock(t);
		const joined = await joinWithCode(
			t,
			room.joinCode as string,
			guestIdOf("noor"),
		);
		await t
			.withIdentity({ subject: HOST_USER })
			.mutation(api.profile.claimGuest, {
				expectedSubject: HOST_USER,
				guestId: GUEST,
				cursor: null,
			});
		const session = await getDoc(t, room.sessionId);
		expect(session?.hostUserId).toBe(HOST_USER);
		expect(session?.status).toBe("lobby");
		expect(session?.hostParticipantId).toBe(room.participantId);
		const host = await getDoc(t, room.participantId);
		expect(host?.userId).toBe(HOST_USER);
		expect(host?.guestId).toBeUndefined();
		expect((await getDoc(t, joined.participantId))?.guestId).toBe(
			guestIdOf("noor"),
		);
		// No longer a guest room: the same device may host as a guest again.
		await hostClock(t);
	});
});

describe("one open room per guest", () => {
	it("refuses a second room while the first is open", async () => {
		const t = setup();
		await hostClock(t);
		await expectCode(hostClock(t), "guestRoomOpen");
		await expectCode(
			t.mutation(api.hitster.create, { ...TIMELINE, guestId: GUEST }),
			"guestRoomOpen",
		);
		expect(await guestRoomCount(t)).toBe(1);
		// Another guest still hosts.
		await hostClock(t, guestIdOf("other"));
	});

	it("lets the guest host again once the room is cancelled", async () => {
		const t = setup();
		const room = await hostClock(t);
		await t.mutation(api.sessions.cancel, {
			sessionId: room.sessionId,
			hostParticipantId: room.participantId,
			guestId: GUEST,
		});
		await hostClock(t);
	});
});

describe("an idle guest room", () => {
	it("closes after six hours without any sign of play", async () => {
		const t = setup();
		const room = await hostClock(t);
		advance(GUEST_ROOM_IDLE_MS - 1);
		await expire(t);
		expect((await getDoc(t, room.sessionId))?.status).toBe("lobby");
		advance(1);
		await expire(t);
		const session = await getDoc(t, room.sessionId);
		expect(session?.status).toBe("cancelled");
		expect(session?.completedReason).toBe("abandoned");
		expect(session?.endedAt).toBe(T0 + GUEST_ROOM_IDLE_MS);
		await expectCode(
			joinWithCode(t, room.joinCode as string, guestIdOf("late")),
			"roomNotFound",
		);
		// Closed, it no longer blocks the guest.
		await hostClock(t);
	});

	it("stays open while a screen keeps sending heartbeats", async () => {
		const t = setup();
		const room = await hostClock(t);
		advance(GUEST_ROOM_IDLE_MS - 60_000);
		await t.mutation(api.sessions.heartbeat, {
			participantId: room.participantId,
			guestId: GUEST,
		});
		advance(60_000);
		await expire(t);
		expect((await getDoc(t, room.sessionId))?.status).toBe("lobby");
	});

	it("leaves an account's room alone", async () => {
		const t = setup();
		const room = await signedInHost(t).mutation(api.beatTheClock.create, {
			...CLOCK,
		});
		advance(GUEST_ROOM_IDLE_MS * 2);
		await expire(t);
		expect((await getDoc(t, room.sessionId))?.status).toBe("lobby");
	});

	it("forgets a closed room once the cap stops counting it", async () => {
		const t = setup();
		const room = await hostClock(t);
		await t.mutation(api.sessions.cancel, {
			sessionId: room.sessionId,
			hostParticipantId: room.participantId,
			guestId: GUEST,
		});
		await expire(t);
		expect(await guestRoomCount(t)).toBe(1);
		advance(GUEST_ROOM_CAP_WINDOW_MS + 1);
		await expire(t);
		expect(await guestRoomCount(t)).toBe(0);
	});

	it("sweeps every row, a page at a time", async () => {
		const t = setup();
		await fillCap(t, 150);
		const missing = (await t.run(async (ctx) => {
			const id = await ctx.db.insert("gameSessions", {
				gameType: "beat-the-clock",
				status: "lobby",
				joinMode: "room",
				authPolicy: "guestAllowed",
				title: "Gone",
			});
			await ctx.db.delete(id);
			return id;
		})) as SessionId;
		await t.run((ctx) =>
			ctx.db.insert("guestRooms", { guestId: GUEST, sessionId: missing }),
		);
		advance(GUEST_ROOM_CAP_WINDOW_MS + 1);
		await expire(t);
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		// The filler session is an account's, so none of its rows is a guest's.
		expect(await guestRoomCount(t)).toBe(0);
	});
});

describe("the hourly cap on new guest rooms", () => {
	it("refuses a new guest room at the cap, and an account still hosts", async () => {
		const t = setup();
		await fillCap(t, GUEST_ROOMS_PER_HOUR - 1);
		expect((await t.query(api.guestRooms.hosting, {})).fullUntil).toBeNull();
		await hostClock(t, guestIdOf("last"));
		const full = await t.query(api.guestRooms.hosting, {});
		expect(full.fullUntil).not.toBeNull();
		expect(guestHostingState(true, full, Date.now())).toBe("full");
		await expectCode(hostClock(t), "guestHostingFull");
		await signedInHost(t).mutation(api.beatTheClock.create, { ...CLOCK });
	});

	it("opens again as the oldest room leaves the hour", async () => {
		const t = setup();
		await fillCap(t, GUEST_ROOMS_PER_HOUR);
		const { fullUntil } = await t.query(api.guestRooms.hosting, {});
		expect(fullUntil).not.toBeNull();
		advance((fullUntil as number) - Date.now());
		expect(guestHostingState(true, { fullUntil }, Date.now())).toBe("open");
		expect((await t.query(api.guestRooms.hosting, {})).fullUntil).toBeNull();
		await hostClock(t);
	});
});

describe("guestRooms.hosting", () => {
	it("never returns a guest id", async () => {
		const t = setup();
		await hostClock(t);
		expect(
			JSON.stringify(await t.query(api.guestRooms.hosting, {})),
		).not.toContain("guest_");
	});

	it("tells a client the state to show", () => {
		expect(guestHostingState(false, { fullUntil: null }, T0)).toBe(
			"unavailable",
		);
		expect(guestHostingState(true, undefined, T0)).toBe("loading");
		expect(guestHostingState(true, { fullUntil: null }, T0)).toBe("open");
		expect(guestHostingState(true, { fullUntil: T0 + 1 }, T0)).toBe("full");
	});
});
