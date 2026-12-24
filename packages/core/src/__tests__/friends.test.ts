import { describe, expect, it } from "vitest";
import {
	FRIEND_CODE_ALPHABET,
	formatFriendCode,
	friendLinkPath,
	isFriendCode,
	makeFriendCode,
	normalizeFriendCode,
} from "../friends";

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

	it("makes codes from the alphabet only", () => {
		expect(makeFriendCode(() => 0)).toBe(FRIEND_CODE_ALPHABET[0].repeat(6));
		expect(makeFriendCode(() => 0.9999)).toBe(
			FRIEND_CODE_ALPHABET.slice(-1).repeat(6),
		);
	});
});
