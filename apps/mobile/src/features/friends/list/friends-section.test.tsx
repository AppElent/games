import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { getFunctionName } from "convex/server";
import { Share } from "react-native";
import { renderScreen } from "../../../../test/render-screen";
import { useQuery } from "../../../convex/query-cache";
import { FriendsSection } from "./friends-section";

const copy = messages.en.profile.friends;
const mockRouter = { push: jest.fn() };
const mockMutations: Record<string, jest.Mock> = {};

jest.mock("expo-router", () => ({
	useRouter: () => mockRouter,
	useIsFocused: () => true,
}));
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ isSignedIn: true, userId: "user_me" }),
	useUser: () => ({ user: { firstName: "Eric" } }),
}));
jest.mock("convex/react", () => {
	const { getFunctionName } = jest.requireActual("convex/server");
	return {
		...jest.requireActual("convex/react"),
		useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
		useConvexConnectionState: () => ({ isWebSocketConnected: true }),
		useMutation: (fn: never) => {
			const name = getFunctionName(fn);
			mockMutations[name] ??= jest.fn(() => Promise.resolve(null));
			return mockMutations[name];
		},
	};
});

const person = (playerId: string, name: string) => ({
	playerId,
	name,
	avatar: null,
	hue: null,
});

const EMPTY = {
	code: "K7QM2X",
	playerId: "jd7a5k1m9x3c8v2b6n4q0w5e7r1t3y9u",
	shareDailyTimes: true,
	friends: [],
	incoming: [],
	outgoing: [],
};

/**
 * Answers `friends.list` and `friends.live` the way the server splits them:
 * a fixture friend's `room` and `yourTurn` come from `live`, by player id.
 */
function answer<
	O extends {
		friends: readonly {
			playerId: string;
			room?: unknown;
			yourTurn?: unknown;
		}[];
	},
>(overview: O, invites: unknown[] = []) {
	const friends = overview.friends.map(
		({ room: _room, yourTurn: _turn, ...friend }) => friend,
	);
	const live = overview.friends.flatMap(({ playerId, room, yourTurn }) =>
		room || yourTurn
			? [{ playerId, room: room ?? null, yourTurn: yourTurn ?? null }]
			: [],
	);
	jest.mocked(useQuery).mockImplementation(((fn: never, args: unknown) => {
		if (args === "skip") return undefined;
		const name = getFunctionName(fn);
		if (name === "friends:list") return { ...overview, friends };
		if (name === "friends:live") return live;
		if (name === "friends:invites") return invites;
		return undefined;
	}) as never);
}

describe("FriendsSection", () => {
	beforeEach(() => {
		for (const key of Object.keys(mockMutations)) delete mockMutations[key];
		mockRouter.push.mockClear();
	});

	it("asks to share the friend link while there is nobody yet", async () => {
		const share = jest
			.spyOn(Share, "share")
			.mockResolvedValue({ action: "sharedAction", activityType: undefined });
		answer(EMPTY);
		await renderScreen(<FriendsSection />);
		expect(screen.getByText(copy.title.toUpperCase())).toBeTruthy();
		expect(screen.getByText(copy.emptyTitle)).toBeTruthy();
		expect(screen.getByText(copy.emptyBody)).toBeTruthy();
		await fireEvent.press(screen.getByText(copy.shareLink));
		await waitFor(() => expect(share).toHaveBeenCalled());
		expect(share.mock.calls[0]?.[0]).toEqual({
			message: expect.stringContaining("K7Q M2X"),
		});
	});

	it("accepts a friend request", async () => {
		answer({ ...EMPTY, incoming: [person("p_mila", "Mila")] });
		await renderScreen(<FriendsSection />);
		expect(screen.getByText("Mila")).toBeTruthy();
		expect(screen.getByText(copy.wantsToBeFriends)).toBeTruthy();
		await fireEvent.press(screen.getByText(copy.accept));
		await waitFor(() =>
			expect(mockMutations["friends:respond"]).toHaveBeenCalledWith({
				playerId: "p_mila",
				accept: true,
				displayName: "Eric",
			}),
		);
	});

	it.each([
		{ variant: "pesten", name: "Pesten" },
		{ variant: null, name: messages.en.catalog["card-games"].title },
	])("opens a friend's $name room", async ({ variant, name }) => {
		answer({
			...EMPTY,
			friends: [
				{
					...person("p_noor", "Noor"),
					room: {
						gameType: "card-games",
						variant,
						joinCode: "ABC234",
						lastSeen: Date.now(),
					},
				},
				{ ...person("p_sam", "Sam"), room: null },
			],
		});
		await renderScreen(<FriendsSection />);
		expect(screen.getByText("FRIENDS · 2")).toBeTruthy();
		expect(screen.getByText(copy.playing.replace("{game}", name))).toBeTruthy();
		expect(screen.getByText(copy.noRoom)).toBeTruthy();
		// Only the friend in an open room can be joined.
		expect(screen.getAllByText(copy.join)).toHaveLength(1);
		await fireEvent.press(screen.getByText(copy.join));
		expect(mockRouter.push).toHaveBeenCalledWith({
			pathname: "/join",
			params: { code: "ABC234" },
		});
	});

	it("says when a shared game waits on you, and opens it from there", async () => {
		answer({
			...EMPTY,
			friends: [
				{
					...person("p_noor", "Noor"),
					// Noor also hosts another lobby: its Join stays.
					room: {
						gameType: "beat-the-clock",
						variant: null,
						joinCode: "ABCD",
						lastSeen: Date.now(),
					},
					yourTurn: {
						sessionId: "s_1",
						gameType: "dice-games",
						variant: "yatzy",
					},
				},
				{
					...person("p_sam", "Sam"),
					room: {
						gameType: "dice-games",
						variant: "yatzy",
						joinCode: null,
						lastSeen: Date.now(),
					},
				},
				{
					...person("p_tess", "Tess"),
					// Chess is web-only: the phone leaves its turn unsaid.
					yourTurn: { sessionId: "s_2", gameType: "chess", variant: null },
				},
			],
		});
		await renderScreen(<FriendsSection />);
		const status = copy.yourTurn.replace("{game}", "Yatzy");
		expect(screen.getAllByText(/Your turn|beurt/)).toHaveLength(1);
		expect(
			screen.getByText(copy.playing.replace("{game}", "Yatzy")),
		).toBeTruthy();
		expect(screen.getByTestId("friends-join-0")).toBeTruthy();
		expect(screen.queryByTestId("friends-friend-1-open")).toBeNull();
		expect(screen.queryByTestId("friends-friend-2-open")).toBeNull();
		const open = screen.getByTestId("friends-friend-0-open");
		expect(open.props.accessibilityLabel).toBe(`Noor, ${status}`);
		await fireEvent.press(open);
		expect(mockRouter.push).toHaveBeenCalledWith({
			pathname: "/dice/table/[sessionId]",
			params: { sessionId: "s_1" },
		});
	});

	it("joins a friend's two-seat game through its share link", async () => {
		answer({
			...EMPTY,
			friends: [
				{
					...person("p_noor", "Noor"),
					room: {
						gameType: "backgammon",
						variant: null,
						joinCode: null,
						shareToken: "tok",
						lastSeen: Date.now(),
					},
				},
			],
		});
		await renderScreen(<FriendsSection />);
		await fireEvent.press(screen.getByText(copy.join));
		expect(mockRouter.push).toHaveBeenCalledWith({
			pathname: "/join",
			params: { token: "tok" },
		});
	});

	it("hides a room whose player went silent", async () => {
		answer({
			...EMPTY,
			friends: [
				{
					...person("p_noor", "Noor"),
					room: { gameType: "hitster", joinCode: "ABC234", lastSeen: 0 },
				},
			],
		});
		await renderScreen(<FriendsSection />);
		expect(screen.getByText(copy.noRoom)).toBeTruthy();
		expect(screen.queryByText(copy.join)).toBeNull();
	});

	it("lists invites with Join", async () => {
		answer(
			{ ...EMPTY, friends: [{ ...person("p_noor", "Noor"), room: null }] },
			[
				{
					inviteId: "i1",
					from: { name: "Noor", avatar: null, hue: null },
					gameType: "dice-games",
					variant: "yatzy",
					joinCode: "XYZ789",
					createdAt: 1,
				},
			],
		);
		await renderScreen(<FriendsSection />);
		expect(screen.getByText("Noor invites you to Yatzy")).toBeTruthy();
		await fireEvent.press(screen.getByTestId("friends-invite-join-0"));
		expect(mockRouter.push).toHaveBeenCalledWith({
			pathname: "/join",
			params: { code: "XYZ789" },
		});
	});
});
