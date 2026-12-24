import { describe, expect, it } from "vitest";
import {
	buildInviteUrl,
	createGuestIdentity,
	createSeatSecret,
	FORMATTED_JOIN_CODE_MAX_LENGTH,
	formatJoinCode,
	getGuestDisplayName,
	isJoinCodeLike,
	isRemovedParticipant,
	isSeatSecret,
	isUnguessableGuestId,
	MAX_PLAYER_NAME_LENGTH,
	MAX_TITLE_LENGTH,
	normalizeJoinCode,
	parseInvite,
	removedBefore,
	resolveGuestIdentity,
	seatPlayed,
	seatSecretAfterJoin,
	trimToLength,
} from "../sessions";

const UUID = () => "0f8fad5b-d9cb-469f-a165-70867728950e";
const OTHER_UUID = () => "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("session helpers", () => {
	it("normalizes room codes to uppercase alphanumeric text", () => {
		expect(normalizeJoinCode(" ab-12 ")).toBe("AB12");
		expect(normalizeJoinCode("quiz 88")).toBe("QUIZ88");
	});

	it("formats long room codes for display", () => {
		expect(formatJoinCode("ABCD12")).toBe("ABC D12");
		expect(formatJoinCode("AB12")).toBe("AB12");
	});

	it("detects plausible join codes", () => {
		expect(isJoinCodeLike("ABC123")).toBe(true);
		expect(isJoinCodeLike("A")).toBe(false);
		expect(isJoinCodeLike("too-long-code")).toBe(false);
	});

	it("fits the longest accepted code, formatted, in the formatted maximum", () => {
		const longest = formatJoinCode("ABCDEFGH");
		expect(isJoinCodeLike(longest)).toBe(true);
		expect(longest).toHaveLength(FORMATTED_JOIN_CODE_MAX_LENGTH);
		expect(isJoinCodeLike("ABCDEFGHI")).toBe(false);
	});

	it("creates stable guest display names from ids", () => {
		expect(getGuestDisplayName("guest_0001", "Player {number}")).toBe(
			"Player 001",
		);
		expect(getGuestDisplayName("guest_9876", "Player {number}")).toBe(
			"Player 876",
		);
		expect(getGuestDisplayName("guest_9876", "Speler {number}")).toBe(
			"Speler 876",
		);
	});

	it("gives a new guest a name from the template it is passed", () => {
		const guest = createGuestIdentity("Speler {number}", UUID, 123);
		expect(guest.displayName).toBe(
			getGuestDisplayName(guest.id, "Speler {number}"),
		);
		expect(guest.createdAt).toBe(123);
	});

	it("gives a new guest a whole UUID, which cannot be guessed", () => {
		const guest = createGuestIdentity("Player {number}", UUID);
		expect(guest.id).toBe(`guest_${UUID()}`);
		expect(isUnguessableGuestId(guest.id)).toBe(true);
		expect(isUnguessableGuestId("guest_1a2b3c4d")).toBe(false);
		expect(isUnguessableGuestId("guest_123456")).toBe(false);
	});

	it("makes a seat secret of two UUIDs, the shape every client has sent", () => {
		const secret = createSeatSecret(UUID);
		expect(secret).toBe(`${UUID()}${UUID()}`);
		expect(isSeatSecret(secret)).toBe(true);
		expect(isSeatSecret(`${UUID()}${OTHER_UUID()}`.toUpperCase())).toBe(true);
	});

	it("refuses a seat secret of any other shape, whatever its length", () => {
		for (const secret of [
			"",
			"secret-a-0123456789",
			UUID(),
			`${UUID()}${UUID()}${UUID()}`,
			`${UUID()} ${UUID()}`,
			`${UUID()}${UUID()}\n`,
			"x".repeat(72),
			`${UUID()}${UUID()}`.replaceAll("-", ""),
		]) {
			expect(isSeatSecret(secret)).toBe(false);
		}
	});

	it("keeps a stored guest whose id cannot be guessed", () => {
		const stored = createGuestIdentity("Player {number}", UUID, 5);
		expect(resolveGuestIdentity(stored, "Player {number}", OTHER_UUID)).toBe(
			stored,
		);
	});

	it("replaces a missing guest, or one with a short id, keeping its name", () => {
		const created = resolveGuestIdentity(null, "Player {number}", OTHER_UUID);
		expect(created.id).toBe(`guest_${OTHER_UUID()}`);
		const short = {
			id: "guest_123456",
			displayName: "Player 456",
			createdAt: 1,
		};
		const replaced = resolveGuestIdentity(short, "Player {number}", OTHER_UUID);
		expect(replaced.id).toBe(`guest_${OTHER_UUID()}`);
		expect(replaced.displayName).toBe("Player 456");
	});

	it("builds invite urls for room codes and same-site links", () => {
		expect(buildInviteUrl("https://games.test", { code: "ABC123" })).toBe(
			"https://games.test/join?code=ABC123",
		);
		expect(buildInviteUrl("", { code: "ABC123" })).toBe("/join?code=ABC123");
		expect(buildInviteUrl("https://games.test", { token: "a/b" })).toBe(
			"https://games.test/join?token=a%2Fb",
		);
	});

	it("builds share urls without duplicate slashes", () => {
		expect(buildInviteUrl("https://games.test/", { token: "share_abc" })).toBe(
			"https://games.test/join?token=share_abc",
		);
	});

	it("reads invites from QR codes and links", () => {
		expect(parseInvite("https://games.example/join?token=ab%2Fc")).toEqual({
			token: "ab/c",
		});
		expect(parseInvite("arcadeclub-dev://join?code=abc-123")).toEqual({
			code: "ABC123",
		});
		expect(
			parseInvite("https://games.example/join/?code=ABC123&token=t1#x"),
		).toEqual({ token: "t1" });
		expect(parseInvite(" abc 123 ")).toEqual({ code: "ABC123" });
	});

	it("rejects QR codes that are not invites", () => {
		expect(parseInvite("https://example.com/?code=ABC123")).toBeNull();
		expect(parseInvite("https://games.example/join?code=X")).toBeNull();
		expect(parseInvite("https://games.example/join")).toBeNull();
		expect(parseInvite("WIFI:S:home;T:WPA;P:secret;;")).toBeNull();
		expect(parseInvite("hello world, long text")).toBeNull();
	});
});

describe("trimToLength", () => {
	it("trims, and keeps text up to the limit whole", () => {
		expect(trimToLength("  Anna  ", 8)).toBe("Anna");
		expect(trimToLength(`  ${"x".repeat(8)}  `, 8)).toBe("x".repeat(8));
		expect(trimToLength("   ", 8)).toBe("");
	});

	it("cuts longer text at the limit, leaving no space at the end", () => {
		expect(trimToLength("x".repeat(9), 8)).toBe("x".repeat(8));
		expect(trimToLength("Anna-Li van Dam", 8)).toBe("Anna-Li");
	});

	it("keeps or drops a flag whole after a joiner that joins nothing", () => {
		const start = `${"x".repeat(28)}a\u200d`;
		const name = `${start}🇳🇱`;
		expect(trimToLength(name, MAX_PLAYER_NAME_LENGTH)).toBe(start);
		expect(trimToLength(`${name}x`, name.length)).toBe(name);
	});

	it.each([
		["a surrogate pair", "😀"],
		["a skin tone", "👍🏽"],
		["a flag", "🇳🇱"],
		["a family", "👨‍👩‍👧‍👦"],
		["a keycap", "1️⃣"],
		["a subdivision flag", "🏴󠁧󠁢󠁥󠁮󠁧󠁿"],
		["an accent", "e\u0301"],
		["a Hindi vowel sign", "\u0915\u093f"],
		["a Hindi conjunct", "\u0915\u094d\u0937\u093f"],
		["a Hindi conjunct with a joiner", "\u0915\u094d\u200d\u0937"],
		["a Burmese stack", "\u1000\u1039\u1000"],
		["a Sinhala joined letter", "\u0dc1\u0dca\u200d\u0dbb\u0dd3"],
		["a Khmer stack", "\u179f\u17d2\u179a\u17b8"],
		["a half-width Japanese letter", "\uff76\uff9e"],
	])("keeps or drops %s whole at every limit", (_kind, symbol) => {
		const text = `abc${symbol}${symbol}def`;
		const whole = [
			"a",
			"ab",
			"abc",
			`abc${symbol}`,
			`abc${symbol}${symbol}`,
			`abc${symbol}${symbol}d`,
			`abc${symbol}${symbol}de`,
			text,
		];
		for (let limit = 1; limit <= text.length; limit += 1) {
			const longest = whole.filter((prefix) => prefix.length <= limit).at(-1);
			expect(trimToLength(text, limit)).toBe(longest);
		}
	});

	// Each letter carries marks, escaped where an editor could compose them.
	const SCRIPTS = [
		["Hindi", "\u0915\u093f"],
		["a Hindi conjunct", "\u0915\u094d\u0937"],
		["Bengali", "\u09ac\u09be\u0982"],
		["Bengali ra with ya", "\u09b0\u200d\u09cd\u09af"],
		["Tamil", "\u0ba8\u0bbf"],
		["Thai", "\u0e17\u0e35\u0e48"],
		["Thai am", "\u0e19\u0e49\u0e33"],
		["Lao am", "\u0e99\u0ec9\u0eb3"],
		["Burmese", "\u1019\u103c\u102d\u102f"],
		["Arabic", "\u0645\u064f\u0651"],
		["Hebrew", "\u05e9\u05c1\u05b8"],
		["decomposed Korean", "\u1112\u1161\u11ab"],
		["Korean with two finals", "\u1100\u1161\u11af\u11a8"],
		["Korean with two leading consonants", "\u1107\u1109\u1161"],
	] as const;

	it.each(
		[MAX_PLAYER_NAME_LENGTH, MAX_TITLE_LENGTH].flatMap((limit) =>
			SCRIPTS.map(([script, letter]) => ({ limit, script, letter })),
		),
	)("cuts $script at $limit where Intl.Segmenter does", ({ limit, letter }) => {
		const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
		for (let before = limit - letter.length; before <= limit; before += 1) {
			const text = "a".repeat(before) + letter.repeat(3);
			const next = segmenter.segment(text).containing(limit);
			expect(trimToLength(text, limit)).toBe(text.slice(0, next?.index));
		}
		// The letter itself is one character, so the loop above cuts around it.
		expect([...segmenter.segment(letter)]).toHaveLength(1);
	});

	it("keeps an emoji whole after text that ends in a joiner", () => {
		const start = `${"x".repeat(13)}\u0915\u094d\u200d\u0937\u093f\u200d`;
		const kiss = "👩🏿\u200d❤\ufe0f\u200d💋\u200d👨🏽";
		expect(trimToLength(start + kiss, MAX_PLAYER_NAME_LENGTH)).toBe(start);
	});

	it.each([
		["Latin letter", "A"],
		["Hindi vowel", "\u0905"],
		["Chinese letter", "\u6f22"],
	])("keeps a Hindi letter that fits before a %s", (_kind, next) => {
		const fits = `${"x".repeat(30)}\u0915\u094d`;
		expect(trimToLength(fits + next, MAX_PLAYER_NAME_LENGTH)).toBe(fits);
	});

	it.each([
		["accents", "\u0301"],
		["joined emoji", "\u200d😀"],
		["viramas and letters", "\u094d\u0915"],
	])(
		"keeps part of a name that is one letter under endless %s",
		(_kind, part) => {
			const name = trimToLength(`a${part.repeat(200)}`, MAX_PLAYER_NAME_LENGTH);
			expect(name[0]).toBe("a");
			expect(name.length).toBeLessThanOrEqual(MAX_PLAYER_NAME_LENGTH);
		},
	);
});

describe("seatSecretAfterJoin", () => {
	const joined = { participantId: "seat-1", seatClaimed: false };
	const held = { participantId: "seat-1", seatSecret: "held" };

	it("keeps the secret a returning seat already holds", () => {
		expect(seatSecretAfterJoin(held, joined, "new")).toBe("held");
	});

	it("uses the new secret when the join claimed the seat", () => {
		expect(
			seatSecretAfterJoin(held, { ...joined, seatClaimed: true }, "new"),
		).toBe("new");
	});

	it("uses the new secret for a seat this device has never held", () => {
		expect(seatSecretAfterJoin(undefined, joined, "new")).toBe("new");
		expect(
			seatSecretAfterJoin(
				{ participantId: "other-seat", seatSecret: "held" },
				joined,
				"new",
			),
		).toBe("new");
	});
});

describe("isRemovedParticipant", () => {
	const rows = [{ _id: "in" }, { _id: "gone", kickedAt: 1 }];

	it("is true only for a participant the host removed", () => {
		expect(isRemovedParticipant(rows, "gone")).toBe(true);
		expect(isRemovedParticipant(rows, "in")).toBe(false);
		expect(isRemovedParticipant(rows, "stranger")).toBe(false);
		expect(isRemovedParticipant(rows, undefined)).toBe(false);
	});
});

describe("seatPlayed", () => {
	it("leaves out watchers", () => {
		expect(seatPlayed("chess", { role: "player" })).toBe(true);
		expect(seatPlayed("chess", { role: "watcher" })).toBe(false);
		expect(seatPlayed("hitster", { role: "host" })).toBe(true);
	});

	it("counts only Signal Words players on a team", () => {
		expect(seatPlayed("signal-words", { role: "player", seat: "red" })).toBe(
			true,
		);
		expect(
			seatPlayed("signal-words", { role: "host", seat: "blue-clue" }),
		).toBe(true);
		expect(seatPlayed("signal-words", { role: "player" })).toBe(false);
		// Picked a team after joining to watch, before watchers were promoted.
		expect(seatPlayed("signal-words", { role: "watcher", seat: "red" })).toBe(
			true,
		);
	});
});

describe("removedBefore", () => {
	it("takes a seat off a game only when removed before its end", () => {
		expect(removedBefore({}, 10)).toBe(false);
		expect(removedBefore({ kickedAt: 5 }, 10)).toBe(true);
		expect(removedBefore({ kickedAt: 5 }, undefined)).toBe(true);
		expect(removedBefore({ kickedAt: 11 }, 10)).toBe(false);
	});
});
