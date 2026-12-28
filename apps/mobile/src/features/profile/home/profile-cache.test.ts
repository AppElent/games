import { STORAGE_KEYS, writeText } from "../../../storage/local-store";
import {
	answerFor,
	type CachedProfile,
	forgetAccountProfile,
	forgetCachedProfile,
	forgetOtherAccounts,
	keepable,
	profileScope,
	readCachedProfile,
	writeCachedProfile,
} from "./profile-cache";

const PROFILE = {
	choice: { avatar: "fox", hue: "pink", userId: "user_ada" },
	overview: {
		userId: "user_ada",
		since: 1,
		stats: {
			gamesPlayed: 3,
			wins: 1,
			playedMost: "hitster",
			games: [{ gameType: "hitster", played: 3, won: 1 }],
			bestSudoku: { easy: 300 },
			bestYatzy: null,
			bestStreak: 2,
		},
		recent: [
			{
				sessionId: "s1",
				gameType: "hitster",
				variant: null,
				endedAt: 2,
				placement: { position: 1, count: 3 },
				result: "won",
				seconds: null,
				players: [{ name: null, botIndex: 0, avatar: null, hue: "green" }],
				otherPlayers: 2,
			},
		],
	},
} as CachedProfile;

const ADA = profileScope("user_ada", "guest_x");

describe("profile cache", () => {
	beforeEach(() => forgetCachedProfile());

	it("reads back what it wrote", () => {
		writeCachedProfile(ADA, PROFILE);
		expect(readCachedProfile(ADA)).toEqual(PROFILE);
	});

	it("keeps a guest's avatar without an overview", () => {
		const guest = profileScope(null, "guest_x");
		const profile = {
			choice: { avatar: null, hue: null, userId: null },
			overview: null,
		};
		writeCachedProfile(guest, profile);
		expect(readCachedProfile(guest)).toEqual(profile);
	});

	it("gives another identity nothing", () => {
		writeCachedProfile(ADA, PROFILE);
		expect(readCachedProfile(profileScope("user_bo", "guest_x"))).toBeNull();
		expect(readCachedProfile(profileScope(null, "guest_x"))).toBeNull();
	});

	it("is gone after forgetting", () => {
		writeCachedProfile(ADA, PROFILE);
		forgetCachedProfile();
		expect(readCachedProfile(ADA)).toBeNull();
	});

	it.each([
		["text that is not JSON", "{not json"],
		["a value without a scope", JSON.stringify(PROFILE)],
		[
			"an unknown avatar",
			JSON.stringify({
				scope: ADA,
				...PROFILE,
				choice: { avatar: "x", hue: null },
			}),
		],
		[
			"an unknown game",
			JSON.stringify({
				scope: ADA,
				...PROFILE,
				overview: {
					...PROFILE.overview,
					stats: { ...PROFILE.overview?.stats, playedMost: "pong" },
				},
			}),
		],
		[
			"a broken recent game",
			JSON.stringify({
				scope: ADA,
				...PROFILE,
				overview: { ...PROFILE.overview, recent: [{ sessionId: "s1" }] },
			}),
		],
		[
			"nothing to show",
			JSON.stringify({ scope: ADA, choice: null, overview: null }),
		],
		[
			"another account's avatar",
			JSON.stringify({
				...PROFILE,
				scope: ADA,
				choice: { ...PROFILE.choice, userId: "user_bo" },
			}),
		],
		[
			"another account's overview",
			JSON.stringify({
				...PROFILE,
				scope: ADA,
				overview: { ...PROFILE.overview, userId: "user_bo" },
			}),
		],
	])("reads %s as empty", (_, raw) => {
		writeText(STORAGE_KEYS.profile, raw);
		expect(readCachedProfile(ADA)).toBeNull();
	});

	it("reads a guest copy holding an account's avatar or overview as empty", () => {
		const guest = profileScope(null, "guest_x");
		writeCachedProfile(guest, { choice: PROFILE.choice, overview: null });
		expect(readCachedProfile(guest)).toBeNull();
		writeCachedProfile(guest, { choice: null, overview: PROFILE.overview });
		expect(readCachedProfile(guest)).toBeNull();
	});

	it("forgets a deleted account's copy only", () => {
		writeCachedProfile(ADA, PROFILE);
		forgetAccountProfile("user_bo");
		expect(readCachedProfile(ADA)).toEqual(PROFILE);
		forgetAccountProfile("user_ada");
		expect(readCachedProfile(ADA)).toBeNull();
	});

	it("forgets another account's copy, never its own or a guest's", () => {
		writeCachedProfile(ADA, PROFILE);
		forgetOtherAccounts("user_ada");
		expect(readCachedProfile(ADA)).toEqual(PROFILE);
		forgetOtherAccounts(null);
		expect(readCachedProfile(ADA)).toBeNull();

		const guest = profileScope(null, "guest_x");
		const kept = {
			choice: { avatar: "owl", hue: "green", userId: null },
			overview: null,
		} as CachedProfile;
		writeCachedProfile(guest, kept);
		forgetOtherAccounts("user_bo");
		expect(readCachedProfile(guest)).toEqual(kept);
	});

	it("takes a live answer only for the identity it was given for", () => {
		const ada = { userId: "user_ada" };
		expect(answerFor(ada, "user_ada")).toBe(ada);
		expect(answerFor(ada, "user_bo")).toBeUndefined();
		expect(answerFor(ada, null)).toBeUndefined();
		expect(answerFor({ userId: null }, null)).toEqual({ userId: null });
		expect(answerFor(undefined, null)).toBeUndefined();
	});

	it("shows but never keeps an answer from a server without userId", () => {
		const old: { avatar: string; userId?: string } = { avatar: "fox" };
		expect(answerFor(old, "user_ada")).toBe(old);
		expect(keepable(old)).toBeUndefined();
		const stamped = { userId: null };
		expect(keepable(stamped)).toBe(stamped);
	});
});
