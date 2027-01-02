import { describe, expect, it } from "vitest";
import {
	editFriendCode,
	FRIEND_CODE_ALPHABET,
	formatFriendCode,
	friendCodeFromLink,
	friendLinkCode,
	friendLinkFromOf,
	friendLinkPath,
	friendRoomInvite,
	friendsTodayBoard,
	isFriendCode,
	isFriendLinkFrom,
	liveFriendRoom,
	makeFriendCode,
	namedFriendLinkOf,
	normalizeFriendCode,
	refusesFriendCodeEdit,
	turnPath,
} from "../friends";
import { SEAT_SILENT_AFTER_MS } from "../presence";

describe("friend codes", () => {
	it("reads a typed code however it was spaced or cased", () => {
		expect(normalizeFriendCode(" k7q-m2x ")).toBe("K7QM2X");
		expect(isFriendCode("k7q m2x")).toBe(true);
		expect(isFriendCode("K7QM2")).toBe(false);
		// 0, O, 1 and I are never in a code.
		expect(normalizeFriendCode("O0I1AB")).toBe("AB");
	});

	it("prints a code in two halves and links to it", () => {
		expect(formatFriendCode("K7QM2X")).toBe("K7Q M2X");
		expect(friendLinkPath("k7q m2x")).toBe("/friend?code=K7QM2X");
	});

	it("names the sharer in a link only with a player id's shape", () => {
		const from = "jd7a5k1m9x3c8v2b6n4q0w5e7r1t3y9u";
		expect(friendLinkPath("K7QM2X", from)).toBe(
			`/friend?code=K7QM2X&from=${from}`,
		);
		expect(friendLinkPath("K7QM2X", null)).toBe("/friend?code=K7QM2X");
		expect(friendLinkPath("K7QM2X", "x&code=AAAAAA")).toBe(
			"/friend?code=K7QM2X",
		);
		expect(isFriendLinkFrom(from)).toBe(true);
		expect(isFriendLinkFrom("short")).toBe(false);
		expect(isFriendLinkFrom("JD7A5K1M9X3C8V2B6N4Q")).toBe(false);
	});

	it("takes a link's code only when it is exactly a code", () => {
		expect(friendLinkCode("abc234")).toBe("ABC234");
		expect(friendLinkCode("ABC234EXTRA")).toBeNull();
		expect(friendLinkCode("ABC 234")).toBeNull();
		expect(friendLinkCode("ABC23")).toBeNull();
	});

	it("reads the sharer of a scanned link, only beside a code that reads", () => {
		const from = "jd7a5k1m9x3c8v2b6n4q0w5e7r1t3y9u";
		expect(
			friendLinkFromOf(`https://arcade.test/friend?code=ABC234&from=${from}`),
		).toBe(from);
		expect(
			friendLinkFromOf("https://arcade.test/friend?code=ABC234"),
		).toBeNull();
		expect(
			friendLinkFromOf("https://arcade.test/friend?code=ABC234&from=%2Fx"),
		).toBeNull();
		expect(
			friendLinkFromOf(`https://arcade.test/friend?code=ABC2&from=${from}`),
		).toBeNull();
		expect(
			friendLinkFromOf(`https://arcade.test/join?code=ABC234&from=${from}`),
		).toBeNull();
	});

	it("still reads the code from a link that names the sharer", () => {
		expect(
			friendCodeFromLink(
				"https://arcade-club.appelent.nl/friend?code=K7QM2X&from=jd7a5k1m9x3c8v2b6n4q0w5e7r1t3y9u",
			),
		).toBe("K7QM2X");
	});

	it("makes codes from the alphabet only", () => {
		expect(makeFriendCode(() => 0)).toBe(FRIEND_CODE_ALPHABET[0].repeat(6));
		expect(makeFriendCode(() => 0.9999)).toBe(
			FRIEND_CODE_ALPHABET.slice(-1).repeat(6),
		);
	});
});

describe("friendCodeFromLink", () => {
	it("reads the code from a friend link on any origin or the app scheme", () => {
		expect(
			friendCodeFromLink("https://arcade-club.appelent.nl/friend?code=K7QM2X"),
		).toBe("K7QM2X");
		expect(
			friendCodeFromLink(" http://localhost:3000/friend/?code=k7qm2x#x "),
		).toBe("K7QM2X");
		expect(friendCodeFromLink("arcadeclub://friend?code=K7QM2X")).toBe(
			"K7QM2X",
		);
	});

	it("refuses a room invite, a bare code and a link without a whole code", () => {
		expect(
			friendCodeFromLink("https://arcade-club.appelent.nl/join?code=K7QM2X"),
		).toBeNull();
		expect(friendCodeFromLink("K7QM2X")).toBeNull();
		expect(
			friendCodeFromLink("https://arcade-club.appelent.nl/friend?code=K7Q"),
		).toBeNull();
		expect(friendCodeFromLink("https://example.com/friend")).toBeNull();
	});

	it("refuses a code that is too long or has other characters, and other paths", () => {
		const link = (code: string) => `https://arcade.test/friend?code=${code}`;
		expect(friendCodeFromLink(link("K7QM2XEXTRA"))).toBeNull();
		expect(friendCodeFromLink(link("K7Q-M2X"))).toBeNull();
		expect(friendCodeFromLink(link("K7QM20"))).toBeNull();
		expect(friendCodeFromLink(link("K7QM2X?EXTRA"))).toBeNull();
		expect(friendCodeFromLink(link("K7QM2X=EXTRA"))).toBeNull();
		// "ß" upper-cases to "SS": five characters must not become a code.
		expect(friendCodeFromLink(link("K7QM%C3%9F"))).toBeNull();
		expect(friendCodeFromLink(`${link("K7QM2X")}&from=qr`)).toBe("K7QM2X");
		expect(
			friendCodeFromLink("https://arcade.test/x/friend?code=K7QM2X"),
		).toBeNull();
		expect(
			friendCodeFromLink("https://arcade.test/befriend?code=K7QM2X"),
		).toBeNull();
		expect(
			friendCodeFromLink("ftp://arcade.test/friend?code=K7QM2X"),
		).toBeNull();
		expect(friendCodeFromLink("arcadeclub-dev://friend?code=K7QM2X")).toBe(
			"K7QM2X",
		);
	});
});

describe("turnPath", () => {
	it("opens table games at their table and duels at their session", () => {
		expect(turnPath({ gameType: "card-games", sessionId: "s1" })).toBe(
			"/cards/table/s1",
		);
		expect(turnPath({ gameType: "dice-games", sessionId: "s1" })).toBe(
			"/dice/table/s1",
		);
		expect(turnPath({ gameType: "backgammon", sessionId: "s1" })).toBe(
			"/backgammon/s1",
		);
		expect(turnPath({ gameType: "connect-four", sessionId: "s1" })).toBe(
			"/connect-four/s1",
		);
	});
});

describe("liveFriendRoom", () => {
	const room = { gameType: "quiz", lastSeen: 1_000 };
	it("keeps a room whose screen is still there", () => {
		expect(liveFriendRoom(room, 1_000 + SEAT_SILENT_AFTER_MS)).toBe(room);
	});
	it("drops a room gone quiet, and no room stays none", () => {
		expect(liveFriendRoom(room, 1_001 + SEAT_SILENT_AFTER_MS)).toBeNull();
		expect(liveFriendRoom(null, 0)).toBeNull();
	});
});

describe("friendRoomInvite", () => {
	it("joins a room by code, a two-seat game by its share link, else not at all", () => {
		expect(friendRoomInvite({ joinCode: "ABCD", shareToken: null })).toEqual({
			code: "ABCD",
		});
		expect(friendRoomInvite({ joinCode: null, shareToken: "tok" })).toEqual({
			token: "tok",
		});
		expect(friendRoomInvite({ joinCode: null, shareToken: null })).toBeNull();
		expect(friendRoomInvite(null)).toBeNull();
	});
});

describe("friendsTodayBoard", () => {
	it("puts you among friends by time, ahead of a tie", () => {
		const board = friendsTodayBoard(
			[
				{ name: "Ann", seconds: 100 },
				{ name: "Bo", seconds: 200 },
			],
			200,
		);
		expect(board.map((row) => (row.you ? "you" : row.name))).toEqual([
			"Ann",
			"you",
			"Bo",
		]);
		expect(friendsTodayBoard([], 50)).toEqual([{ you: true, seconds: 50 }]);
	});
});

describe("editFriendCode", () => {
	it("takes a pasted code with spaces and lower case", () => {
		expect(editFriendCode("", " k7q m2x ")).toBe("K7QM2X");
	});

	it("keeps a whole code when a seventh character is typed into it", () => {
		expect(editFriendCode("WX2YZ3", "AWX2 YZ3")).toBe("WX2YZ3");
		expect(editFriendCode("WX2YZ3", "WX2 YZ3A")).toBe("WX2YZ3");
	});

	it("follows edits that keep it a code or shorter", () => {
		expect(editFriendCode("WX2YZ3", "WX2 YZ")).toBe("WX2YZ");
		expect(editFriendCode("WX2YZ", "AWX2YZ")).toBe("AWX2YZ");
	});

	it("takes the code from a pasted friend link", () => {
		expect(
			editFriendCode(
				"",
				" https://arcade-club.appelent.nl/friend?code=k7qm2x ",
			),
		).toBe("K7QM2X");
		expect(editFriendCode("WX2", "arcadeclub://friend?code=K7QM2X")).toBe(
			"K7QM2X",
		);
	});

	it("says which edits it refuses", () => {
		expect(refusesFriendCodeEdit("WX2 YZ3A")).toBe(true);
		expect(refusesFriendCodeEdit("https://arcade.test/join?code=WX2YZ3")).toBe(
			true,
		);
		expect(
			refusesFriendCodeEdit(" https://arcade.test/friend?code=wx2yz3 "),
		).toBe(false);
		expect(refusesFriendCodeEdit("WX2 YZ")).toBe(false);
	});

	it("refuses a join link or other long text as before", () => {
		expect(
			editFriendCode("WX2", "https://arcade-club.appelent.nl/join?code=K7QM2X"),
		).toBe("WX2");
		expect(
			editFriendCode("WX2", "https://arcade-club.appelent.nl/friend?code=K7Q"),
		).toBe("WX2");
	});
});

describe("namedFriendLinkOf", () => {
	const from = "k57b2n8m4q6w1e3r5t7y9u0i2o4p6a8s";
	it("reads a link that names its sharer", () => {
		expect(
			namedFriendLinkOf(
				` https://arcade.test/friend?code=abc234&from=${from} `,
			),
		).toEqual({ code: "ABC234", from });
	});
	it("is null for a code-only link, a bad from, or a code", () => {
		expect(
			namedFriendLinkOf("https://arcade.test/friend?code=ABC234"),
		).toBeNull();
		expect(
			namedFriendLinkOf("https://arcade.test/friend?code=ABC234&from=%2Fx"),
		).toBeNull();
		expect(namedFriendLinkOf("ABC234")).toBeNull();
	});
	it("reads encoded keys as the routes do, so they can't skip the preview", () => {
		expect(
			namedFriendLinkOf(
				`https://arcade.test/friend?c%6Fde=ABC234&fr%6Fm=${from}`,
			),
		).toEqual({ code: "ABC234", from });
	});
});
