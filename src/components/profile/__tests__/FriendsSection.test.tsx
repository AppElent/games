// @vitest-environment jsdom
import { messages } from "@arcadeclub/core/messages";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { FriendsSection } from "../FriendsSection";
import { InvitesBadge } from "../InvitesBadge";

const results = new Map<string, unknown>();
const mutations = new Map<string, ReturnType<typeof vi.fn>>();
const mutation = (name: string) => {
	if (!mutations.has(name))
		mutations.set(name, vi.fn().mockResolvedValue(null));
	return mutations.get(name) as ReturnType<typeof vi.fn>;
};
vi.mock("convex/react", () => ({
	useConvexAuth: () => ({ isAuthenticated: true }),
	useQuery: (ref: never) => results.get(getFunctionName(ref)),
	useMutation: (ref: never) => mutation(getFunctionName(ref)),
	useConvexConnectionState: () => ({ isWebSocketConnected: true }),
}));
vi.mock("@clerk/react", () => ({
	useUser: () => ({ user: { id: "user_ada", firstName: "Ada" } }),
}));

const NOW = Date.now();
const none = {
	code: "K7QM2X",
	shareDailyTimes: true,
	incoming: [],
	outgoing: [],
};

/**
 * Answers `friends.list` and `friends.live` the way the server splits them:
 * a fixture friend's `room` and `yourTurn` come from `live`, by player id.
 */
function show<
	O extends {
		friends: readonly {
			playerId: string;
			room?: unknown;
			yourTurn?: unknown;
		}[];
	},
>(overview: O, invites: unknown[] = []) {
	results.set("friends:list", {
		...overview,
		friends: overview.friends.map(
			({ room: _room, yourTurn: _turn, ...friend }) => friend,
		),
	});
	results.set(
		"friends:live",
		overview.friends.flatMap(({ playerId, room, yourTurn }) =>
			room || yourTurn
				? [{ playerId, room: room ?? null, yourTurn: yourTurn ?? null }]
				: [],
		),
	);
	results.set("friends:invites", invites);
	render(
		<LocaleProvider initialLocale="en">
			<FriendsSection />
		</LocaleProvider>,
	);
}

describe("FriendsSection", () => {
	afterEach(() => {
		cleanup();
		results.clear();
		mutations.clear();
	});

	it("updates the navigation badge and removes it when nothing is pending", () => {
		const badge = () => (
			<LocaleProvider initialLocale="en">
				<InvitesBadge />
			</LocaleProvider>
		);
		const { rerender, container } = render(badge());
		expect(container.textContent).toBe("");
		for (const count of [2, 1, 0]) {
			results.set("friends:pendingCount", count);
			rerender(badge());
			expect(container.textContent).toBe(
				count ? `${count}Invites and friend requests: ${count}` : "",
			);
		}
	});

	it("explains friends and offers the link when there are none", () => {
		show({ ...none, friends: [] });
		expect(screen.getByText("Play with friends faster")).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "Share my friend link" }),
		).toBeTruthy();
	});

	it("accepts a request with the account's name", () => {
		show({
			...none,
			friends: [],
			incoming: [{ playerId: "p_bo", name: "Bo", avatar: null, hue: null }],
		});
		expect(screen.getByText("Wants to be friends")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Accept" }));
		expect(mutation("friends:respond")).toHaveBeenCalledWith({
			playerId: "p_bo",
			accept: true,
			displayName: "Ada",
		});
	});

	it("says when a game you share with a friend waits on you, and opens it from there", () => {
		show({
			...none,
			friends: [
				{
					playerId: "p_bo",
					name: "Bo",
					avatar: null,
					hue: null,
					// Bo also hosts another lobby: its Join stays.
					room: {
						gameType: "quiz",
						variant: null,
						joinCode: "ABCD",
						lastSeen: NOW,
					},
					yourTurn: {
						sessionId: "s_1",
						gameType: "card-games",
						variant: "pesten",
					},
				},
				{
					playerId: "p_cy",
					name: "Cy",
					avatar: null,
					hue: null,
					room: {
						gameType: "card-games",
						variant: "pesten",
						joinCode: null,
						lastSeen: NOW,
					},
					yourTurn: null,
				},
				{
					playerId: "p_di",
					name: "Di",
					avatar: null,
					hue: null,
					room: null,
					yourTurn: {
						sessionId: "s_2",
						gameType: "backgammon",
						variant: null,
					},
				},
			],
		});
		expect(
			screen
				.getByRole("link", { name: "Your turn in Pesten" })
				.getAttribute("href"),
		).toBe("/cards/table/s_1");
		expect(
			screen
				.getByRole("link", { name: "Your turn in Backgammon" })
				.getAttribute("href"),
		).toBe("/backgammon/s_2");
		expect(screen.getByRole("link", { name: "Open join screen" })).toBeTruthy();
		expect(screen.getByText("Playing Pesten")).toBeTruthy();
		expect(screen.getAllByRole("link")).toHaveLength(3);
	});

	it.each([
		["card-games", "pesten", "Pesten"],
		["beat-the-clock", null, "Beat the Clock"],
		["dice-games", null, messages.en.catalog["dice-games"].title],
	])(
		"names a live %s room and hides silent ones",
		(gameType, variant, name) => {
			show({
				...none,
				friends: [
					{
						playerId: "p_bo",
						name: "Bo",
						avatar: null,
						hue: null,
						room: {
							gameType,
							variant,
							joinCode: "ABCD",
							lastSeen: NOW,
						},
					},
					{
						playerId: "p_cy",
						name: "Cy",
						avatar: null,
						hue: null,
						room: {
							gameType: "live-quiz",
							joinCode: "WXYZ",
							lastSeen: NOW - 120_000,
						},
					},
				],
			});
			expect(screen.getByRole("heading", { name: "Friends · 2" })).toBeTruthy();
			expect(screen.getByText(`Playing ${name}`)).toBeTruthy();
			const joins = screen.getAllByRole("link", { name: "Open join screen" });
			expect(joins).toHaveLength(1);
			expect(joins[0]?.getAttribute("href")).toBe("/join?code=ABCD");
			expect(screen.getByText("No open room")).toBeTruthy();
		},
	);

	it("blocks only after the confirm inside the menu", () => {
		show({
			...none,
			friends: [
				{ playerId: "p_bo", name: "Bo", avatar: null, hue: null, room: null },
			],
		});
		fireEvent.click(screen.getByRole("button", { name: "More for Bo" }));
		fireEvent.click(screen.getByRole("button", { name: "Block" }));
		expect(mutation("friends:block")).not.toHaveBeenCalled();
		expect(screen.getByText(/Block Bo\?/)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Block" }));
		expect(mutation("friends:block")).toHaveBeenCalledWith({
			playerId: "p_bo",
		});
	});

	it("turns sharing daily times off", () => {
		show({ ...none, friends: [] });
		const toggle = screen.getByRole("switch", { name: "Share my daily times" });
		expect(toggle.getAttribute("aria-checked")).toBe("true");
		fireEvent.click(toggle);
		expect(mutation("friends:setShareDailyTimes")).toHaveBeenCalledWith({
			share: false,
		});
	});

	it("lists an invite with Join to its room", () => {
		show({ ...none, friends: [] }, [
			{
				inviteId: "i1",
				from: { name: "Bo", avatar: null, hue: null },
				gameType: "dice-games",
				variant: "yatzy",
				joinCode: "QRST",
				createdAt: NOW,
			},
		]);
		expect(screen.getByText(/Bo invites you to Yatzy/)).toBeTruthy();
		expect(
			screen
				.getByRole("link", { name: "Open join screen" })
				.getAttribute("href"),
		).toBe("/join?code=QRST");
	});

	it("brings a dismissed invite back with an error when the dismiss fails", async () => {
		mutation("friends:dismissInvite").mockRejectedValue(new Error("offline"));
		show({ ...none, friends: [] }, [
			{
				inviteId: "i1",
				from: { name: "Bo", avatar: null, hue: null },
				gameType: "dice-games",
				variant: "yatzy",
				joinCode: "QRST",
				createdAt: NOW,
			},
		]);
		fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
		expect(
			await screen.findByText(messages.en.profile.friends.failed),
		).toBeTruthy();
		await waitFor(() =>
			expect(screen.getByText(/Bo invites you to Yatzy/)).toBeTruthy(),
		);
	});
});
