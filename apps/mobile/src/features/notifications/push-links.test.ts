import { isAboutOpenScreen } from "./push-device";
import { pushHref } from "./push-tap-links";

const game = (gameType: string, sessionId = "k57abc") => ({
	target: { kind: "game", gameType, sessionId },
});

describe("pushHref", () => {
	it("opens each game's own room screen", () => {
		expect(
			pushHref({ kind: "game", gameType: "backgammon", sessionId: "k57abc" }),
		).toEqual({
			pathname: "/backgammon/online/[sessionId]",
			params: { sessionId: "k57abc" },
		});
		expect(
			pushHref({ kind: "game", gameType: "hitster", sessionId: "k57abc" }),
		).toEqual({
			pathname: "/hitster/[sessionId]",
			params: { sessionId: "k57abc" },
		});
	});

	it("joins an invite's room straight away, and opens Profile for a friend request", () => {
		expect(
			pushHref({ kind: "invite", code: "ABC234", userId: "user_bob" }),
		).toEqual({
			pathname: "/join",
			params: { code: "ABC234", invitee: "user_bob" },
		});
		// A push sent before invites named their account only fills the code in.
		expect(pushHref({ kind: "invite", code: "ABC234" })).toEqual({
			pathname: "/join",
			params: { code: "ABC234" },
		});
		expect(pushHref({ kind: "friends" })).toBe("/profile");
	});
});

describe("isAboutOpenScreen", () => {
	it("is true only for the room on screen", () => {
		expect(isAboutOpenScreen(game("card-games"), "/cards/table/k57abc")).toBe(
			true,
		);
		expect(isAboutOpenScreen(game("card-games"), "/cards/table/other")).toBe(
			false,
		);
		expect(isAboutOpenScreen(game("dice-games"), "/cards/table/k57abc")).toBe(
			false,
		);
		expect(isAboutOpenScreen({ target: { kind: "friends" } }, "/profile")).toBe(
			false,
		);
	});

	it("trusts nothing a push carries beyond the known shapes", () => {
		expect(isAboutOpenScreen(game("chess"), "/chess/k57abc")).toBe(false);
		expect(
			isAboutOpenScreen(game("backgammon", "../x"), "/backgammon/online/../x"),
		).toBe(false);
		expect(isAboutOpenScreen("nonsense", "/")).toBe(false);
	});
});
