import { messages } from "@arcadeclub/core/messages";
import { useAuth } from "@clerk/expo";
import { screen, waitFor } from "@testing-library/react-native";
import { useConvex } from "convex/react";
import { useRouter } from "expo-router";
import { renderScreen } from "../../../../test/render-screen";
import { onlineSessionHref } from "../../play/app-games";
import { useJoinSession } from "../use-join-session";
import { JoinScreen } from "./join-screen";

const push = jest.fn();
const join = jest.fn();
jest.mock("expo-router", () => ({
	...jest.requireActual("expo-router"),
	useRouter: jest.fn(),
}));
jest.mock("@clerk/expo", () => ({ useAuth: jest.fn() }));
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvex: jest.fn(),
}));
jest.mock("../use-join-session", () => ({ useJoinSession: jest.fn() }));
jest.mock("../../players/identity/use-player-identity", () => ({
	usePlayerIdentity: () => ({ displayName: "Eric", guestId: "guest-1" }),
}));

function joinState(state: { busy?: boolean; error?: unknown }) {
	jest.mocked(useJoinSession).mockReturnValue({
		join,
		busy: state.busy ?? false,
		error: state.error ?? null,
	});
}

beforeEach(() => {
	push.mockClear();
	join.mockReset();
	jest.mocked(useRouter).mockReturnValue({ push } as never);
	jest.mocked(useAuth).mockReturnValue({ isLoaded: true } as never);
	jest.mocked(useConvex).mockReturnValue({
		query: jest.fn(async () => "backgammon"),
	} as never);
	joinState({});
});

describe("JoinScreen", () => {
	it("joins a tapped invite's room without a press, once sign-in has settled", async () => {
		join.mockResolvedValue({ sessionId: "k57abc", gameType: "backgammon" });
		jest.mocked(useAuth).mockReturnValue({ isLoaded: false } as never);
		joinState({ busy: true });
		const view = await renderScreen(
			<JoinScreen initialCode="ABC234" autoJoin />,
		);
		expect(join).not.toHaveBeenCalled();

		jest.mocked(useAuth).mockReturnValue({ isLoaded: true } as never);
		joinState({});
		await view.rerender(<JoinScreen initialCode="ABC234" autoJoin />);
		await waitFor(() =>
			expect(push).toHaveBeenCalledWith(
				onlineSessionHref("backgammon", "k57abc"),
			),
		);
		expect(join).toHaveBeenCalledTimes(1);
		expect(join).toHaveBeenCalledWith({ code: "ABC234" }, "Eric", false);
	});

	it("stays on the form with the reason when the invite's room is gone", async () => {
		join.mockResolvedValue(null);
		const view = await renderScreen(
			<JoinScreen initialCode="ABC234" autoJoin />,
		);
		await waitFor(() => expect(join).toHaveBeenCalledTimes(1));
		joinState({ error: new Error("roomNotFound") });
		await view.rerender(<JoinScreen initialCode="ABC234" autoJoin />);
		expect(push).not.toHaveBeenCalled();
		expect(
			screen.getByText(messages.en.common.joinPanel.joinError),
		).toBeTruthy();
		expect(join).toHaveBeenCalledTimes(1);
	});

	it("waits for a press when opened from a link or by hand", async () => {
		await renderScreen(<JoinScreen initialCode="ABC234" />);
		expect(join).not.toHaveBeenCalled();
	});
});
