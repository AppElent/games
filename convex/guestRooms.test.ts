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
import type { ConvexError, Value } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { GUEST_ROWS_MAX, UNTRACKED_SEATS_BEFORE } from "./lib/guestRooms";
import {
	advance,
	expectCode,
	fixRandom,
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
				opened: true,
			});
		}
	});
}

function expire(t: T) {
	return t.mutation(internal.guestRooms.expire, {});
}

function clockState(t: T, sessionId: SessionId) {
	return t.run((ctx) =>
		ctx.db
			.query("beatTheClockStates")
			.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
			.unique(),
	);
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

	it("refuses a guest the legacy create of anything but a solo game", async () => {
		const t = setup();
		const legacy = (
			gameType: "hitster" | "beat-the-clock" | "sudoku",
			joinMode: "room" | "solo",
		) =>
			t.mutation(api.sessions.create, {
				gameType,
				joinMode,
				authPolicy: "guestAllowed",
				title: "Game",
				displayName: "Guest",
				guestId: GUEST,
			});
		await expectCode(legacy("hitster", "room"), "signInToHost");
		await expectCode(legacy("hitster", "solo"), "signInToHost");
		await expectCode(legacy("beat-the-clock", "room"), "signInToHost");
		await legacy("sudoku", "solo");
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
	it("plays a full round with four players, two per team", async () => {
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

		// The other team's turn completes the round: four players, two phones
		// per team, never two phones alone (CLOCK_MIN_TEAM is 2).
		const describer = state?.turn?.describerId as ParticipantId;
		expect([daan, mila]).toContain(describer);
		await t.mutation(api.beatTheClock.goTurn, s(describer));
		await t.mutation(api.beatTheClock.tick, {
			...s(describer),
			index: 0,
			guessed: true,
		});
		await t.mutation(api.beatTheClock.send, s(describer));
		await t.mutation(api.beatTheClock.confirmCheck, s(room.participantId));
		// The host's team is next, and its other player describes now.
		await t.mutation(api.beatTheClock.next, s(noor));
		const round = await t.run((ctx) =>
			ctx.db
				.query("beatTheClockStates")
				.withIndex("by_session", (q) => q.eq("sessionId", room.sessionId))
				.unique(),
		);
		expect(round?.scores).toEqual([2, 1]);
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

	it("hands hosting to the account's own seat when it already plays here", async () => {
		const t = setup();
		const { room, account, daan } = await accountJoinsClock(t);
		const before = await clockState(t, room.sessionId);

		await claim(t);

		const session = await getDoc(t, room.sessionId);
		expect(session?.hostParticipantId).toBe(account);
		expect(session?.hostUserId).toBe(HOST_USER);
		expect(session?.status).toBe("active");
		expect((await getDoc(t, account))?.role).toBe("host");
		const former = await getDoc(t, room.participantId);
		expect(former?.role).toBe("player");
		// Its seat still plays for its team, as this guest's: nothing counts twice.
		expect(former?.guestId).toBe(GUEST);
		expect(former?.userId).toBeUndefined();
		expect(await clockState(t, room.sessionId)).toEqual(before);
		const players = await t.run((ctx) =>
			ctx.db
				.query("sessionParticipants")
				.withIndex("by_session", (q) => q.eq("sessionId", room.sessionId))
				.collect(),
		);
		expect(players).toHaveLength(4);

		// The device that hosted, now signed in, keeps its seat and plays on…
		const device = signedInHost(t);
		const seat = {
			sessionId: room.sessionId,
			participantId: room.participantId,
			guestId: GUEST,
		};
		expect(await device.query(api.sessions.ownSeat, seat)).toBe(
			room.participantId,
		);
		expect((await clockState(t, room.sessionId))?.turn?.describerId).toBe(
			room.participantId,
		);
		await device.mutation(api.beatTheClock.goTurn, seat);
		expect((await clockState(t, room.sessionId))?.phase).not.toBe(
			before?.phase,
		);
		// …but hosts no more.
		await expectCode(
			device.mutation(api.sessions.kickParticipant, {
				sessionId: room.sessionId,
				hostParticipantId: room.participantId,
				guestId: GUEST,
				targetParticipantId: daan,
			}),
			"hostOnly",
		);

		// No longer a guest room: it neither blocks a new one nor idles out.
		await hostClock(t);
		advance(GUEST_ROOM_IDLE_MS + 1);
		await expire(t);
		expect((await getDoc(t, room.sessionId))?.status).toBe("active");
	});

	it("changes nothing when the guest is claimed again", async () => {
		const t = setup();
		const { room } = await accountJoinsClock(t);
		await claim(t);
		const rows = () =>
			t.run(async (ctx) => ({
				session: await ctx.db.get(room.sessionId),
				seats: await ctx.db
					.query("sessionParticipants")
					.withIndex("by_session", (q) => q.eq("sessionId", room.sessionId))
					.collect(),
				guestRooms: await ctx.db.query("guestRooms").collect(),
			}));
		const after = await rows();
		await claim(t);
		expect(await rows()).toEqual(after);
	});

	it("keeps the guest hosting when the host removed the account's seat", async () => {
		const t = setup();
		const { room, account } = await accountJoinsClock(t);
		await t.mutation(api.sessions.kickParticipant, {
			sessionId: room.sessionId,
			hostParticipantId: room.participantId,
			guestId: GUEST,
			targetParticipantId: account,
		});

		await claim(t);

		const session = await getDoc(t, room.sessionId);
		expect(session?.hostParticipantId).toBe(room.participantId);
		expect((await getDoc(t, room.participantId))?.role).toBe("host");
		expect((await getDoc(t, account))?.role).toBe("player");
		// Still a guest room: it still counts.
		await expectCode(hostClock(t), "guestRoomOpen");
	});

	it("hands hosting over when the room sits past the first page of seats", async () => {
		const t = setup();
		// A hundred older seats of this guest, a full page.
		const old = await signedInHost(t).mutation(api.beatTheClock.create, {
			...CLOCK,
		});
		await t.run(async (ctx) => {
			for (let index = 0; index < 100; index += 1) {
				await ctx.db.insert("sessionParticipants", {
					sessionId: old.sessionId,
					displayName: `Old ${index}`,
					role: "player",
					guestId: GUEST,
					connected: false,
					lastSeen: T0,
				});
			}
		});
		const { room, account } = await accountJoinsClock(t);

		const first = await claim(t);
		expect(first.done).toBe(false);
		expect((await getDoc(t, room.sessionId))?.hostParticipantId).toBe(
			room.participantId,
		);
		const second = await claim(t, first.cursor);
		expect(second.done).toBe(true);
		expect((await getDoc(t, room.sessionId))?.hostParticipantId).toBe(account);
	});
});

/**
 * A guest's Beat the Clock game, started: the guest and Noor on team 0, the
 * account (joined from another device before this one signed in) and Daan on
 * team 1. Team 0 goes first, with the guest's seat describing.
 */
async function accountJoinsClock(t: T) {
	const room = await hostClock(t);
	const s = (participantId: ParticipantId) => ({
		sessionId: room.sessionId,
		participantId,
	});
	const account = (
		await signedInHost(t).mutation(api.sessions.joinByCode, {
			joinCode: room.joinCode as string,
			displayName: "Sam",
			guestId: guestIdOf("laptop"),
		})
	).participantId;
	const noor = (
		await joinWithCode(t, room.joinCode as string, guestIdOf("noor"))
	).participantId;
	const daan = (
		await joinWithCode(t, room.joinCode as string, guestIdOf("daan"))
	).participantId;
	await t.mutation(api.beatTheClock.pickTeam, {
		...s(room.participantId),
		team: 0,
	});
	await t.mutation(api.beatTheClock.pickTeam, { ...s(noor), team: 0 });
	await signedInHost(t).mutation(api.beatTheClock.pickTeam, {
		...s(account),
		team: 1,
	});
	await t.mutation(api.beatTheClock.pickTeam, { ...s(daan), team: 1 });
	const random = fixRandom(0);
	await t.mutation(api.beatTheClock.start, {
		...s(room.participantId),
		guestId: GUEST,
	});
	random.mockRestore();
	return { room, account, noor, daan };
}

function claim(t: T, cursor: string | null = null) {
	return signedInHost(t).mutation(api.profile.claimGuest, {
		expectedSubject: HOST_USER,
		guestId: GUEST,
		cursor,
	});
}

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

	it("counts the heartbeat of whoever joined last, not only the host's", async () => {
		const t = setup();
		const room = await hostClock(t);
		const late = guestIdOf("late");
		advance(GUEST_ROOM_IDLE_MS - 60_000);
		const joined = await joinWithCode(t, room.joinCode as string, late);
		advance(GUEST_ROOM_IDLE_MS - 60_000);
		await t.mutation(api.sessions.heartbeat, {
			participantId: joined.participantId,
			guestId: late,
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

	it("keeps counting a deleted room toward the cap for its hour", async () => {
		const t = setup();
		const room = await hostClock(t);
		await t.run(async (ctx) => {
			for (const seat of await ctx.db
				.query("sessionParticipants")
				.withIndex("by_session", (q) => q.eq("sessionId", room.sessionId))
				.collect()) {
				await ctx.db.delete(seat._id);
			}
			await ctx.db.delete(room.sessionId);
		});
		await expire(t);
		expect(await guestRoomCount(t)).toBe(1);
		advance(GUEST_ROOM_CAP_WINDOW_MS + 1);
		await expire(t);
		expect(await guestRoomCount(t)).toBe(0);
	});

	it("sweeps every row, a page at a time", async () => {
		const t = setup();
		await fillCap(t, 25);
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
			ctx.db.insert("guestRooms", {
				guestId: GUEST,
				sessionId: missing,
				opened: true,
			}),
		);
		advance(GUEST_ROOM_CAP_WINDOW_MS + 1);
		await expire(t);
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		// The filler session is an account's, so none of its rows is a guest's.
		expect(await guestRoomCount(t)).toBe(0);
	});
});

describe("Play again", () => {
	/** Ends a guest's Beat the Clock game, as a won game leaves it. */
	async function finish(t: T, sessionId: SessionId) {
		await t.run(async (ctx) => {
			const state = await ctx.db
				.query("beatTheClockStates")
				.withIndex("by_session", (q) => q.eq("sessionId", sessionId))
				.unique();
			if (!state) throw new Error("no state");
			await ctx.db.patch(state._id, { phase: "finished" });
			await ctx.db.patch(sessionId, { status: "completed" });
		});
	}

	it("refuses to reopen a finished room while the guest hosts another", async () => {
		const t = setup();
		const first = await hostClock(t);
		await finish(t, first.sessionId);
		await hostClock(t);
		await expectCode(
			t.mutation(api.beatTheClock.playAgain, {
				sessionId: first.sessionId,
				participantId: first.participantId,
				newTeams: false,
			}),
			"guestRoomOpen",
		);
	});

	it("tracks a reopened room again, so it still idles out", async () => {
		const t = setup();
		const room = await hostClock(t);
		await finish(t, room.sessionId);
		advance(GUEST_ROOM_CAP_WINDOW_MS + 1);
		await expire(t);
		expect(await guestRoomCount(t)).toBe(0);
		await t.mutation(api.beatTheClock.playAgain, {
			sessionId: room.sessionId,
			participantId: room.participantId,
			newTeams: true,
		});
		expect(await guestRoomCount(t)).toBe(1);
		await expectCode(hostClock(t), "guestRoomOpen");
		advance(GUEST_ROOM_IDLE_MS + 1000);
		await expire(t);
		expect((await getDoc(t, room.sessionId))?.status).toBe("cancelled");
	});
});

describe("handing over hosting", () => {
	function handOver(
		t: T,
		sessionId: SessionId,
		from: ParticipantId,
		to: ParticipantId,
	) {
		return t.mutation(api.sessions.transferHost, {
			sessionId,
			hostParticipantId: from,
			targetParticipantId: to,
		});
	}

	it("moves the limits to the guest who takes over", async () => {
		const t = setup();
		const room = await hostClock(t);
		const other = guestIdOf("other");
		const joined = await joinWithCode(t, room.joinCode as string, other);
		await handOver(t, room.sessionId, room.participantId, joined.participantId);
		// The former host is free; the new one hosts their one room.
		await hostClock(t);
		await expectCode(hostClock(t, other), "guestRoomOpen");
	});

	it("refuses a guest who already hosts another room", async () => {
		const t = setup();
		const room = await hostClock(t);
		const other = guestIdOf("other");
		await hostClock(t, other);
		const joined = await joinWithCode(t, room.joinCode as string, other);
		await expectCode(
			handOver(t, room.sessionId, room.participantId, joined.participantId),
			"guestRoomOpen",
		);
	});

	it("makes an account's room a guest's room, which idles out", async () => {
		const t = setup();
		const room = await signedInHost(t).mutation(api.beatTheClock.create, {
			...CLOCK,
		});
		const joined = await joinWithCode(t, room.joinCode as string, GUEST);
		// An invite the account sent while it hosted.
		await t.run((ctx) =>
			ctx.db.insert("roomInvites", {
				sessionId: room.sessionId,
				fromUserId: HOST_USER,
				toUserId: "user_friend",
				createdAt: Date.now(),
			}),
		);
		await handOver(t, room.sessionId, room.participantId, joined.participantId);
		expect(await guestRoomCount(t)).toBe(1);
		await expectCode(hostClock(t), "guestRoomOpen");
		advance(GUEST_ROOM_IDLE_MS);
		await expire(t);
		expect((await getDoc(t, room.sessionId))?.status).toBe("cancelled");
		// Idling out ends the room, and its invites with it.
		expect(await t.run((ctx) => ctx.db.query("roomInvites").collect())).toEqual(
			[],
		);
	});

	it("never counts a handed-over or reopened room toward the cap", async () => {
		const t = setup();
		await fillCap(t, GUEST_ROOMS_PER_HOUR - 1);
		const room = await signedInHost(t).mutation(api.beatTheClock.create, {
			...CLOCK,
		});
		const joined = await joinWithCode(t, room.joinCode as string, GUEST);
		await handOver(t, room.sessionId, room.participantId, joined.participantId);
		expect((await t.query(api.guestRooms.hosting, {})).fullUntil).toBeNull();
		// Play again on a finished guest room, whose row the sweep forgot.
		await t.run(async (ctx) => {
			await ctx.db.patch(room.sessionId, { status: "completed" });
			const state = await ctx.db
				.query("beatTheClockStates")
				.withIndex("by_session", (q) => q.eq("sessionId", room.sessionId))
				.unique();
			if (state) await ctx.db.patch(state._id, { phase: "finished" });
			for (const row of await ctx.db.query("guestRooms").collect()) {
				if (row.sessionId === room.sessionId) await ctx.db.delete(row._id);
			}
		});
		await t.mutation(api.beatTheClock.playAgain, {
			sessionId: room.sessionId,
			participantId: joined.participantId,
			newTeams: true,
		});
		expect((await t.query(api.guestRooms.hosting, {})).fullUntil).toBeNull();
		await hostClock(t, guestIdOf("last"));
		expect(
			(await t.query(api.guestRooms.hosting, {})).fullUntil,
		).not.toBeNull();
	});
});

describe("guestRooms.openRoom", () => {
	it("finds the room the guest hosts, so a refused guest can go back", async () => {
		const t = setup();
		expect(await t.query(api.guestRooms.openRoom, { guestId: GUEST })).toBe(
			null,
		);
		const room = await hostClock(t);
		await expectCode(hostClock(t), "guestRoomOpen");
		expect(await t.query(api.guestRooms.openRoom, { guestId: GUEST })).toEqual({
			sessionId: room.sessionId,
			participantId: room.participantId,
			gameType: "beat-the-clock",
		});
	});

	it("tells nobody else, and forgets a closed room", async () => {
		const t = setup();
		const room = await hostClock(t);
		await joinWithCode(t, room.joinCode as string, guestIdOf("noor"));
		for (const guestId of [guestIdOf("noor"), "guest", ""]) {
			expect(await t.query(api.guestRooms.openRoom, { guestId })).toBe(null);
		}
		await t.mutation(api.sessions.cancel, {
			sessionId: room.sessionId,
			hostParticipantId: room.participantId,
			guestId: GUEST,
		});
		expect(await t.query(api.guestRooms.openRoom, { guestId: GUEST })).toBe(
			null,
		);
	});
});

describe("a room handed to a guest before guest hosting shipped", () => {
	async function handedRoom(t: T, guestId = GUEST) {
		const room = await signedInHost(t).mutation(api.hitster.create, {
			...TIMELINE,
		});
		const joined = await joinWithCode(t, room.joinCode as string, guestId);
		// Before APP-1285 a transfer left no guestRooms row behind.
		await t.run(async (ctx) => {
			await ctx.db.patch(room.sessionId, {
				hostParticipantId: joined.participantId,
			});
		});
		return room;
	}

	/** `count` seats of this guest in a finished room, made now. */
	async function oldSeats(t: T, count: number) {
		await t.run(async (ctx) => {
			const sessionId = await ctx.db.insert("gameSessions", {
				gameType: "beat-the-clock",
				status: "completed",
				joinMode: "room",
				authPolicy: "guestAllowed",
				title: "Old",
			});
			for (let index = 0; index < count; index += 1) {
				await ctx.db.insert("sessionParticipants", {
					sessionId,
					guestId: GUEST,
					displayName: "Sam",
					role: "player",
					connected: false,
					lastSeen: T0,
				});
			}
		});
	}

	async function migrate(t: T) {
		await t.mutation(internal.migrations.runAll, {});
		await t.finishAllScheduledFunctions(vi.runAllTimers);
	}

	it("counts behind many newer seats before the migration reaches it", async () => {
		const t = setup();
		const room = await handedRoom(t);
		// Seats joined after guest hosting shipped never hide an untracked room.
		advance(UNTRACKED_SEATS_BEFORE - Date.now() + 1);
		await oldSeats(t, 600);
		await expectCode(hostClock(t), "guestRoomOpen");
		expect(
			(await t.query(api.guestRooms.openRoom, { guestId: GUEST }))?.sessionId,
		).toBe(room.sessionId);
	});

	it("refuses, rather than guesses, a guest with more old seats than it reads", async () => {
		const t = setup();
		await oldSeats(t, 500);
		await expectCode(hostClock(t), "guestHostingFull");
		expect(await t.query(api.guestRooms.openRoom, { guestId: GUEST })).toBe(
			null,
		);
	});

	it("counts before the migration reaches it", async () => {
		const t = setup();
		const room = await handedRoom(t);
		expect(await guestRoomCount(t)).toBe(0);
		await expectCode(hostClock(t), "guestRoomOpen");
		expect(
			(await t.query(api.guestRooms.openRoom, { guestId: GUEST }))?.sessionId,
		).toBe(room.sessionId);
	});

	it("is tracked once by the migration, counts once and idles out", async () => {
		const t = setup();
		const room = await handedRoom(t);
		const account = await signedInHost(t).mutation(api.hitster.create, {
			...TIMELINE,
		});
		await migrate(t);
		expect(await t.query(internal.migrations.status, {})).toContainEqual(
			expect.objectContaining({
				name: "migrations:trackHandedGuestRooms",
				state: "success",
			}),
		);
		const rows = await t.run((ctx) => ctx.db.query("guestRooms").collect());
		expect(rows).toEqual([
			expect.objectContaining({
				guestId: GUEST,
				sessionId: room.sessionId,
				opened: false,
			}),
		]);
		await expectCode(hostClock(t), "guestRoomOpen");
		expect((await t.query(api.guestRooms.hosting, {})).fullUntil).toBeNull();

		// A second run changes nothing.
		await t.mutation(internal.migrations.trackHandedGuestRooms, {
			cursor: null,
		});
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		expect(await guestRoomCount(t)).toBe(1);

		advance(GUEST_ROOM_IDLE_MS + 1);
		await expire(t);
		const closed = await getDoc(t, room.sessionId);
		expect(closed?.status).toBe("cancelled");
		expect(closed?.completedReason).toBe("abandoned");
		expect((await getDoc(t, account.sessionId))?.status).toBe("lobby");
		await hostClock(t);
	});

	it("tracks rooms past the first batch, and leaves finished ones alone", async () => {
		const t = setup();
		await handedRoom(t, guestIdOf("first"));
		await t.run(async (ctx) => {
			for (let index = 0; index < 150; index += 1) {
				await ctx.db.insert("gameSessions", {
					gameType: "hitster",
					status: "completed",
					joinMode: "room",
					authPolicy: "hostChoice",
					title: "Done",
				});
			}
		});
		await handedRoom(t, guestIdOf("last"));
		await migrate(t);
		expect(await guestRoomCount(t)).toBe(2);
	});
});

describe("the one-room check", () => {
	it("finds the open room behind many newer seats", async () => {
		const t = setup();
		const room = await hostClock(t);
		await t.run(async (ctx) => {
			const sessionId = await ctx.db.insert("gameSessions", {
				gameType: "beat-the-clock",
				status: "completed",
				joinMode: "room",
				authPolicy: "guestAllowed",
				title: "Old",
			});
			for (let index = 0; index < 600; index += 1) {
				await ctx.db.insert("sessionParticipants", {
					sessionId,
					guestId: GUEST,
					displayName: "Sam",
					role: "player",
					connected: false,
					lastSeen: T0,
				});
			}
		});
		await expectCode(hostClock(t), "guestRoomOpen");
		expect(
			(await t.query(api.guestRooms.openRoom, { guestId: GUEST }))?.sessionId,
		).toBe(room.sessionId);
	});
});

describe("the guest's rows", () => {
	/** `count` rows of this guest for a finished room, as handovers leave them. */
	async function closedRows(t: T, count: number) {
		await t.run(async (ctx) => {
			const sessionId = await ctx.db.insert("gameSessions", {
				gameType: "beat-the-clock",
				status: "completed",
				joinMode: "room",
				authPolicy: "guestAllowed",
				title: "Old",
			});
			for (let index = 0; index < count; index += 1) {
				await ctx.db.insert("guestRooms", {
					guestId: GUEST,
					sessionId,
					opened: false,
				});
			}
		});
	}

	it("are all read, so the open room is found however many closed ones there are", async () => {
		const t = setup();
		await closedRows(t, GUEST_ROWS_MAX - 1);
		const room = await hostClock(t);
		expect(await guestRoomCount(t)).toBe(GUEST_ROWS_MAX);
		await expectCode(hostClock(t), "guestRoomOpen");
		expect(
			(await t.query(api.guestRooms.openRoom, { guestId: GUEST }))?.sessionId,
		).toBe(room.sessionId);
	});

	it("refuse every way to host when more rows than the bound hide the open room", async () => {
		const t = setup();
		// Rows written before the bound existed can exceed it.
		await hostClock(t);
		await closedRows(t, GUEST_ROWS_MAX + 1);
		const account = await signedInHost(t).mutation(api.hitster.create, {
			...TIMELINE,
		});
		const joined = await joinWithCode(t, account.joinCode as string, GUEST);
		// The guest hosted this room before: its row is still there.
		await t.run((ctx) =>
			ctx.db.insert("guestRooms", {
				guestId: GUEST,
				sessionId: account.sessionId,
				opened: false,
			}),
		);
		const refused = async (action: Promise<unknown>) =>
			expect(
				((await action.catch((error) => error)) as ConvexError<Value>).data,
			).toSatisfy(
				(data: { code: string }) =>
					data.code === "guestRoomOpen" || data.code === "guestHostingFull",
			);
		await refused(hostClock(t));
		await refused(
			signedInHost(t).mutation(api.sessions.transferHost, {
				sessionId: account.sessionId,
				hostParticipantId: account.participantId,
				targetParticipantId: joined.participantId,
			}),
		);
		expect((await getDoc(t, account.sessionId))?.hostParticipantId).toBe(
			account.participantId,
		);
	});

	it("stop at the bound: no more rooms for the guest until the sweep clears old rows", async () => {
		const t = setup();
		await closedRows(t, GUEST_ROWS_MAX);
		await expectCode(hostClock(t), "guestHostingFull");
		const account = await signedInHost(t).mutation(api.hitster.create, {
			...TIMELINE,
		});
		const joined = await joinWithCode(t, account.joinCode as string, GUEST);
		await expectCode(
			signedInHost(t).mutation(api.sessions.transferHost, {
				sessionId: account.sessionId,
				hostParticipantId: account.participantId,
				targetParticipantId: joined.participantId,
			}),
			"guestHostingFull",
		);
		expect(await guestRoomCount(t)).toBe(GUEST_ROWS_MAX);

		// The sweep deletes a closed room's rows after the cap window.
		advance(GUEST_ROOM_CAP_WINDOW_MS + 1);
		await expire(t);
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		await hostClock(t);
	});
});

describe("a closed guest room mid-game", () => {
	it("takes no more Music Timeline moves", async () => {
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
		const host = {
			sessionId: room.sessionId,
			participantId: room.participantId,
		};
		await t.mutation(api.hitster.start, host);
		advance(GUEST_ROOM_IDLE_MS + 1000);
		await expire(t);
		expect((await getDoc(t, room.sessionId))?.completedReason).toBe(
			"abandoned",
		);
		await expectCode(t.mutation(api.hitster.reveal, host), "gameCancelled");
		await expectCode(
			t.mutation(api.hitster.submitGuess, {
				sessionId: room.sessionId,
				participantId: joined.participantId,
				dropIndex: 0,
			}),
			"gameCancelled",
		);
		expect((await getDoc(t, room.sessionId))?.status).toBe("cancelled");
	});

	it("takes no more Beat the Clock moves", async () => {
		const t = setup();
		const room = await hostClock(t);
		advance(GUEST_ROOM_IDLE_MS);
		await expire(t);
		await expectCode(
			t.mutation(api.beatTheClock.pickTeam, {
				sessionId: room.sessionId,
				participantId: room.participantId,
				team: 0,
			}),
			"gameCancelled",
		);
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
