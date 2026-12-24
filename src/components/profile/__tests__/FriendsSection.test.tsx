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

const results = new Map<string, unknown>();
const mutations = new Map<string, ReturnType<typeof vi.fn>>();
const mutation = (name: string) => {
	if (!mutations.has(name))
		mutations.set(name, vi.fn().mockResolvedValue(null));
	return mutations.get(name) as ReturnType<typeof vi.fn>;
};
vi.mock("convex/react", () => ({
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

function show(overview: unknown, invites: unknown[] = []) {
	results.set("friends:overview", overview);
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

	it("shows a friend's open room with Join, and nothing once their screen went quiet", () => {
		show({
			...none,
			friends: [
				{
					playerId: "p_bo",
					name: "Bo",
					avatar: null,
					hue: null,
					room: { gameType: "beat-the-clock", joinCode: "ABCD", lastSeen: NOW },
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
		expect(screen.getByText("Playing Beat the Clock")).toBeTruthy();
		const joins = screen.getAllByRole("link", { name: "Join" });
		expect(joins).toHaveLength(1);
		expect(joins[0]?.getAttribute("href")).toBe("/join?code=ABCD");
		expect(screen.getByText("No open room")).toBeTruthy();
	});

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
				gameType: "live-quiz",
				joinCode: "QRST",
				createdAt: NOW,
			},
		]);
		expect(screen.getByText(/Bo invites you to/)).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Join" }).getAttribute("href"),
		).toBe("/join?code=QRST");
	});

	it("brings a dismissed invite back with an error when the dismiss fails", async () => {
		mutation("friends:dismissInvite").mockRejectedValue(new Error("offline"));
		show({ ...none, friends: [] }, [
			{
				inviteId: "i1",
				from: { name: "Bo", avatar: null, hue: null },
				gameType: "live-quiz",
				joinCode: "QRST",
				createdAt: NOW,
			},
		]);
		fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
		expect(
			await screen.findByText(messages.en.profile.friends.failed),
		).toBeTruthy();
		await waitFor(() =>
			expect(screen.getByText(/Bo invites you to/)).toBeTruthy(),
		);
	});
});
