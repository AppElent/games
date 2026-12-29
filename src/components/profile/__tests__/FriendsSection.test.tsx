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
const loadMore = vi.fn();
const mutations = new Map<string, ReturnType<typeof vi.fn>>();
const mutation = (name: string) => {
	if (!mutations.has(name))
		mutations.set(name, vi.fn().mockResolvedValue(null));
	return mutations.get(name) as ReturnType<typeof vi.fn>;
};
vi.mock("convex/react", () => ({
	useConvexAuth: () => ({ isAuthenticated: true }),
	useQuery: (ref: never) => results.get(getFunctionName(ref)),
	usePaginatedQuery: (ref: never) => {
		const name = getFunctionName(ref);
		return results.has(name)
			? {
					results: results.get(name),
					status: results.get(`${name}:status`) ?? "Exhausted",
					loadMore,
				}
			: { results: [], status: "LoadingFirstPage", loadMore };
	},
	useMutation: (ref: never) => mutation(getFunctionName(ref)),
	useConvexConnectionState: () => ({ isWebSocketConnected: true }),
}));
vi.mock("@clerk/react", () => ({
	useUser: () => ({ user: { id: "user_ada", firstName: "Ada" } }),
}));

const NOW = Date.now();
const none = {
	code: "K7QM2X",
	playerId: "jd7a5k1m9x3c8v2b6n4q0w5e7r1t3y9u",
	shareDailyTimes: true,
	incoming: [],
	outgoing: [],
};

function section() {
	return (
		<LocaleProvider initialLocale="en">
			<FriendsSection />
		</LocaleProvider>
	);
}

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
	return render(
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

	it("hides the blocked list while nobody is blocked", () => {
		results.set("friends:blocked", []);
		show({ ...none, friends: [] });
		expect(
			screen.queryByRole("button", { name: /Blocked players/ }),
		).toBeNull();
	});

	it("lists blocked players and unblocks one, ending on the empty state", async () => {
		const blocked = [
			{ blockId: "b1", name: "Cat", avatar: null, hue: null },
			{ blockId: "b2", name: "Bob", avatar: null, hue: null },
		];
		results.set("friends:blocked", blocked);
		const { rerender } = show({ ...none, friends: [] });
		fireEvent.click(
			screen.getByRole("button", { name: "Show blocked players" }),
		);
		const rows = screen.getAllByRole("listitem");
		expect(rows.map((row) => row.textContent)).toEqual([
			expect.stringContaining("Cat"),
			expect.stringContaining("Bob"),
		]);

		fireEvent.click(screen.getByRole("button", { name: "Unblock Cat" }));
		await waitFor(() =>
			expect(mutation("friends:unblock")).toHaveBeenCalledWith({
				blockId: "b1",
			}),
		);

		results.set("friends:blocked", []);
		rerender(section());
		expect(screen.getByText("You haven't blocked anyone.")).toBeTruthy();
		fireEvent.click(
			screen.getByRole("button", { name: "Hide blocked players" }),
		);
		expect(
			screen.queryByRole("button", { name: /blocked players/i }),
		).toBeNull();
	});

	it("loads the next page on Show more", () => {
		results.set("friends:blocked", [
			{ blockId: "b1", name: "Cat", avatar: null, hue: null },
		]);
		results.set("friends:blocked:status", "CanLoadMore");
		show({ ...none, friends: [] });
		fireEvent.click(
			screen.getByRole("button", { name: "Show blocked players" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Show more" }));
		expect(loadMore).toHaveBeenCalledWith(50);
	});

	it("says nobody is blocked only once paging is finished", () => {
		results.set("friends:blocked", []);
		results.set("friends:blocked:status", "CanLoadMore");
		const { rerender } = show({ ...none, friends: [] });
		fireEvent.click(
			screen.getByRole("button", { name: "Show blocked players" }),
		);
		expect(screen.queryByText("You haven't blocked anyone.")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Show more" }));
		expect(loadMore).toHaveBeenCalledWith(50);

		results.set("friends:blocked:status", "LoadingMore");
		rerender(section());
		expect(screen.queryByText("You haven't blocked anyone.")).toBeNull();
		expect(
			(screen.getByRole("button", { name: "Loading…" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);

		results.set("friends:blocked:status", "Exhausted");
		rerender(section());
		expect(screen.getByText("You haven't blocked anyone.")).toBeTruthy();
	});

	it("shows why an unblock failed", async () => {
		results.set("friends:blocked", [
			{ blockId: "b1", name: "Cat", avatar: null, hue: null },
		]);
		mutation("friends:unblock").mockRejectedValueOnce(new Error("offline"));
		show({ ...none, friends: [] });
		fireEvent.click(
			screen.getByRole("button", { name: "Show blocked players" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Unblock Cat" }));
		expect(
			await screen.findByText(
				"That didn't work. Check your connection and try again.",
			),
		).toBeTruthy();
	});
});
