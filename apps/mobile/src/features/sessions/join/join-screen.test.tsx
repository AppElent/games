import { messages } from "@arcadeclub/core/messages";
import { useAuth, useUser } from "@clerk/expo";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { useConvex, useConvexAuth, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useRouter } from "expo-router";
import { renderScreen } from "../../../../test/render-screen";
import { onlineSessionHref } from "../../play/app-games";
import { JoinScreen } from "./join-screen";

const copy = messages.en.common.joinPanel;
const BOB = "user_bob";

const push = jest.fn();
const joinByCode = jest.fn();
const inviteGameType = jest.fn();
jest.mock("expo-router", () => ({
	...jest.requireActual("expo-router"),
	useRouter: jest.fn(),
}));
// Clerk and Convex are the boundary: each is steered on its own, so the
// screen's own wait for Convex to hold the token is exercised.
jest.mock("@clerk/expo", () => ({ useAuth: jest.fn(), useUser: jest.fn() }));
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvex: jest.fn(),
	useConvexAuth: jest.fn(),
	useMutation: jest.fn(),
}));

function clerk(state: { isLoaded: boolean; userId?: string | null }) {
	const userId = state.userId ?? null;
	jest.mocked(useAuth).mockReturnValue({
		isLoaded: state.isLoaded,
		isSignedIn: state.isLoaded ? !!userId : undefined,
		userId,
	} as never);
	jest.mocked(useUser).mockReturnValue({
		isLoaded: state.isLoaded,
		user: userId ? { firstName: "Bob" } : null,
	} as never);
}

function convexHoldsToken(held: boolean) {
	jest.mocked(useConvexAuth).mockReturnValue({
		isLoading: !held,
		isAuthenticated: held,
		isRefreshing: false,
	});
}

beforeEach(() => {
	push.mockClear();
	joinByCode.mockReset();
	inviteGameType.mockReset();
	inviteGameType.mockResolvedValue("backgammon");
	jest.mocked(useRouter).mockReturnValue({ push } as never);
	jest.mocked(useConvex).mockReturnValue({ query: inviteGameType } as never);
	jest.mocked(useMutation).mockReturnValue(joinByCode as never);
	clerk({ isLoaded: true, userId: BOB });
	convexHoldsToken(true);
});

/** A new element each time, so a rerender draws the screen again. */
const invite = () => <JoinScreen initialCode="ABC234" invitee={BOB} />;

describe("JoinScreen", () => {
	it("joins a tapped invite's room without a press, once Clerk and Convex both know the account", async () => {
		joinByCode.mockResolvedValue({
			sessionId: "k57abc",
			participantId: "p1",
			gameType: "backgammon",
			seatClaimed: true,
		});
		clerk({ isLoaded: false });
		convexHoldsToken(false);
		const view = await renderScreen(invite());
		clerk({ isLoaded: true, userId: BOB });
		await view.rerender(invite());
		// Signed in, but Convex has no token yet: a join now would be a guest's.
		expect(joinByCode).not.toHaveBeenCalled();

		convexHoldsToken(true);
		await view.rerender(invite());
		await waitFor(() =>
			expect(push).toHaveBeenCalledWith(
				onlineSessionHref("backgammon", "k57abc"),
			),
		);
		expect(joinByCode).toHaveBeenCalledTimes(1);
		expect(joinByCode).toHaveBeenCalledWith(
			expect.objectContaining({ joinCode: "ABC234", displayName: "Bob" }),
		);
	});

	it("stays on the form with the reason when the invite's room is gone", async () => {
		joinByCode.mockRejectedValue(new ConvexError({ code: "roomNotFound" }));
		await renderScreen(invite());
		await waitFor(() =>
			expect(
				screen.getByText(messages.en.serverErrors.roomNotFound),
			).toBeTruthy(),
		);
		expect(push).not.toHaveBeenCalled();
		expect(joinByCode).toHaveBeenCalledTimes(1);
	});

	it("joins once when Join is pressed during the automatic join", async () => {
		let answer: (value: unknown) => void = () => {};
		inviteGameType.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		joinByCode.mockResolvedValue({
			sessionId: "k57abc",
			participantId: "p1",
			gameType: "backgammon",
			seatClaimed: true,
		});
		await renderScreen(invite());
		await fireEvent.press(screen.getByText(copy.submit));
		answer("backgammon");
		await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
		expect(inviteGameType).toHaveBeenCalledTimes(1);
		expect(joinByCode).toHaveBeenCalledTimes(1);
	});

	it("joins nothing once signed out during the game check", async () => {
		let answer: (value: unknown) => void = () => {};
		inviteGameType.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		const view = await renderScreen(invite());
		await waitFor(() => expect(inviteGameType).toHaveBeenCalledTimes(1));
		clerk({ isLoaded: true, userId: null });
		await view.rerender(invite());
		answer("backgammon");
		await waitFor(() => expect(screen.getByText(copy.submit)).toBeTruthy());
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(joinByCode).not.toHaveBeenCalled();
	});

	it("leaves a code the player changed while signing in to their press", async () => {
		convexHoldsToken(false);
		const view = await renderScreen(invite());
		await fireEvent.changeText(screen.getByTestId("join-code"), "XYZ789");
		convexHoldsToken(true);
		await view.rerender(invite());
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(inviteGameType).not.toHaveBeenCalled();
		expect(joinByCode).not.toHaveBeenCalled();
	});

	it.each([
		["signed out since", null],
		["signed in as someone else", "user_cat"],
	])("waits for a press when %s", async (_, userId) => {
		clerk({ isLoaded: true, userId });
		await renderScreen(invite());
		await waitFor(() => expect(screen.getByText(copy.submit)).toBeTruthy());
		expect(inviteGameType).not.toHaveBeenCalled();
		expect(joinByCode).not.toHaveBeenCalled();
	});

	it("waits for a press when opened from a link or by hand", async () => {
		await renderScreen(<JoinScreen initialCode="ABC234" />);
		expect(joinByCode).not.toHaveBeenCalled();
	});
});
