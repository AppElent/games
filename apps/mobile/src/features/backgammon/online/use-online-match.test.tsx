import { createInitialBackgammonState } from "@arcadeclub/core/backgammon";
import { renderHook } from "@testing-library/react-native";
import { useMutation } from "convex/react";
import { useQuery } from "../../../convex/query-cache";
import { useOnlineMatch } from "./use-online-match";

jest.mock("convex/react", () => ({ useMutation: jest.fn() }));
jest.mock("../../../convex/query-cache", () => ({ useQuery: jest.fn() }));
jest.mock("../../sessions/room/use-room-closed", () => ({
	useRoomClosed: () => false,
}));

const SEAT = { sessionId: "s1", participantId: "white" };
jest.mock("../../sessions/use-seated-session", () => ({
	useSeatedSession: () => ({
		id: "s1",
		seat: SEAT,
		own: true,
		busy: false,
		error: null,
		run: (action: (seat: typeof SEAT) => Promise<unknown>) => action(SEAT),
	}),
}));

const answerDouble = jest.fn(async () => null);

function bundleWith(cube: object) {
	const initial = createInitialBackgammonState();
	return {
		session: { _id: "s1", status: "active" },
		participants: [],
		moves: [],
		state: {
			phase: "active",
			whiteParticipantId: "white",
			blackParticipantId: "black",
			activeColor: "black",
			points: initial.points,
			bar: initial.bar,
			off: initial.off,
			dice: [],
			usedDice: [],
			cube,
		},
	};
}

beforeEach(() => {
	answerDouble.mockClear();
	// Every mutation hook gets the same mock; only answerDouble is called here.
	jest.mocked(useMutation).mockReturnValue(answerDouble as never);
});

it("answers the offer the server shows now, as after a reconnect", async () => {
	jest
		.mocked(useQuery)
		.mockReturnValue(
			bundleWith({ value: 1, offeredBy: "black", offeredAt: 4242 }) as never,
		);
	const { result } = await renderHook(() => useOnlineMatch("s1"));
	await result.current.answerDouble(false);
	expect(answerDouble).toHaveBeenCalledWith({
		...SEAT,
		take: false,
		offeredAt: 4242,
	});
});

it("sends no answer when no offer is waiting", async () => {
	jest.mocked(useQuery).mockReturnValue(bundleWith({ value: 2 }) as never);
	const { result } = await renderHook(() => useOnlineMatch("s1"));
	await result.current.answerDouble(true);
	expect(answerDouble).not.toHaveBeenCalled();
});
