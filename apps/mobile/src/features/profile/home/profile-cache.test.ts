import { STORAGE_KEYS, writeText } from "../../../storage/local-store";
import {
	type CachedProfile,
	forgetCachedProfile,
	profileScope,
	readCachedProfile,
	writeCachedProfile,
} from "./profile-cache";

const PROFILE = {
	choice: { avatar: "fox", hue: "pink" },
	overview: {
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
		const profile = { choice: { avatar: null, hue: null }, overview: null };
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
	])("reads %s as empty", (_, raw) => {
		writeText(STORAGE_KEYS.profile, raw);
		expect(readCachedProfile(ADA)).toBeNull();
	});
});
