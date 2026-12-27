import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen } from "@testing-library/react-native";
import { getFunctionName } from "convex/server";
import { renderScreen } from "../../../../test/render-screen";
import { useQuery } from "../../../convex/query-cache";
import { ProfileOverview } from "./profile-overview";

const me = messages.en.profile.me;
let mockSignedIn = true;
const mockRouter = { push: jest.fn() };
const mockSave = jest.fn(() => Promise.resolve(null));

jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({
		isSignedIn: mockSignedIn,
		userId: mockSignedIn ? "user_ada" : null,
	}),
}));
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvexConnectionState: () => ({ isWebSocketConnected: true }),
	useMutation: () => mockSave,
}));
jest.mock("../../sessions/use-backend-auth-ready", () => ({
	// Like the real hook: Convex holds a token only for a signed-in player.
	useBackendAuthReady: () => ({ ready: mockSignedIn }),
}));

const OVERVIEW = {
	since: Date.UTC(2026, 2, 3),
	stats: {
		gamesPlayed: 128,
		wins: 47,
		playedMost: "hitster",
		games: [{ gameType: "hitster", played: 60, won: 20 }],
		bestSudoku: { medium: 588 },
		bestYatzy: 245,
		bestStreak: 12,
	},
	recent: [
		{
			sessionId: "s1",
			gameType: "sudoku",
			variant: null,
			endedAt: Date.UTC(2026, 11, 20),
			result: "solved",
			seconds: 588,
			players: [],
			otherPlayers: 0,
		},
		{
			sessionId: "s2",
			gameType: "hitster",
			variant: null,
			endedAt: 1,
			result: "lost",
			seconds: null,
			players: [],
			otherPlayers: 3,
			placement: { position: 3, count: 4 },
		},
	],
};

function answer(choice: unknown, overview: unknown) {
	jest.mocked(useQuery).mockImplementation(((fn: never, args: unknown) => {
		if (args === "skip") return undefined;
		return getFunctionName(fn) === "profile:get" ? choice : overview;
	}) as never);
}

describe("ProfileOverview", () => {
	beforeEach(() => {
		mockSignedIn = true;
		mockSave.mockClear();
		mockRouter.push.mockClear();
	});

	it("shows an account's avatar, stats and recent games", async () => {
		answer({ avatar: "fox", hue: "pink" }, OVERVIEW);
		await renderScreen(<ProfileOverview name="Eric" guestId="guest_x" />);
		expect(screen.getByText("Pink · Fox")).toBeTruthy();
		expect(screen.getByText("128")).toBeTruthy();
		expect(screen.getByTestId("profile-stat-most")).toHaveTextContent(
			/Music Timeline/,
		);
		expect(screen.getByText("3rd of 4")).toBeTruthy();
		expect(screen.getByText("Solved 9:48")).toBeTruthy();
		expect(screen.getByTestId("profile-game-hitster")).toHaveTextContent(
			"Music Timeline60 played · 20 won (33%)",
		);
		expect(screen.getByTestId("profile-game-best-yatzy")).toHaveTextContent(
			/245/,
		);
		await fireEvent.press(screen.getByTestId("profile-recent-0"));
		expect(mockRouter.push).toHaveBeenCalledWith({
			pathname: "/profile/results/[sessionId]",
			params: { sessionId: "s1" },
		});
	});

	it("asks a guest to sign in for stats, and lets them pick an avatar", async () => {
		mockSignedIn = false;
		answer({ avatar: null, hue: null }, undefined);
		await renderScreen(<ProfileOverview name="Noor" guestId="guest_x" />);
		expect(screen.getByText(me.guestTitle)).toBeTruthy();
		expect(screen.getByText(me.guestPhone)).toBeTruthy();
		await fireEvent.press(screen.getByTestId("profile-avatar-label"));
		const save = screen.getByTestId("avatar-picker-save");
		// Only a colour does not make an avatar: Save waits for a motif.
		await fireEvent.press(screen.getByTestId("avatar-hue-green"));
		expect(save.props.accessibilityState?.disabled).toBe(true);
		await fireEvent.press(screen.getByTestId("avatar-motif-owl"));
		await fireEvent.press(screen.getByTestId("avatar-picker-save"));
		expect(mockSave).toHaveBeenCalledWith({
			avatar: "owl",
			hue: "green",
			guestId: "guest_x",
		});
	});

	it("opens on the avatar as it is now, after a change on another device", async () => {
		answer({ avatar: "fox", hue: "pink" }, OVERVIEW);
		await renderScreen(<ProfileOverview name="Eric" guestId="guest_x" />);
		await fireEvent.press(screen.getByTestId("profile-avatar"));
		// The subscription answers the new avatar while the sheet is open.
		answer({ avatar: "owl", hue: "green" }, OVERVIEW);
		await fireEvent.press(screen.getByTestId("avatar-picker-cancel"));
		await fireEvent.press(screen.getByTestId("profile-avatar"));
		expect(
			screen.getByTestId("avatar-motif-owl").props.accessibilityState?.selected,
		).toBe(true);
		expect(
			screen.getByTestId("avatar-picker-save").props.accessibilityState
				?.disabled,
		).toBe(true);
	});

	it("lets the player cancel while a save waits for the connection", async () => {
		answer({ avatar: "fox", hue: "pink" }, OVERVIEW);
		mockSave.mockImplementationOnce(() => new Promise(() => {}));
		await renderScreen(<ProfileOverview name="Eric" guestId="guest_x" />);
		await fireEvent.press(screen.getByTestId("profile-avatar"));
		await fireEvent.press(screen.getByTestId("avatar-motif-cat"));
		await fireEvent.press(screen.getByTestId("avatar-picker-save"));
		await fireEvent.press(screen.getByTestId("avatar-picker-cancel"));
		expect(screen.queryByTestId("avatar-picker-save")).toBeNull();
	});

	it("keeps Save disabled until the pick changes", async () => {
		answer({ avatar: "fox", hue: "pink" }, OVERVIEW);
		await renderScreen(<ProfileOverview name="Eric" guestId="guest_x" />);
		await fireEvent.press(screen.getByTestId("profile-avatar"));
		expect(
			screen.getByTestId("avatar-picker-save").props.accessibilityState
				?.disabled,
		).toBe(true);
		await fireEvent.press(screen.getByTestId("avatar-motif-cat"));
		await fireEvent.press(screen.getByTestId("avatar-picker-save"));
		expect(mockSave).toHaveBeenCalledWith({
			avatar: "cat",
			hue: "pink",
			expectedSubject: "user_ada",
		});
	});
});
