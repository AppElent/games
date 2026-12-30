import { createInitialBackgammonState } from "@arcadeclub/core/backgammon";
import { renderHook } from "@testing-library/react-native";
import { useMutation } from "convex/react";
import { useQuery } from "../../../convex/query-cache";
import { useHeartbeat } from "../../sessions/room/use-heartbeat";
import { useOnlineMatch } from "./use-online-match";

jest.mock("convex/react", () => ({ useMutation: jest.fn() }));
jest.mock("../../../convex/query-cache", () => ({ useQuery: jest.fn() }));
let mockClosed = false;
jest.mock("../../sessions/room/use-room-closed", () => ({
	useRoomClosed: () => mockClosed,
}));
jest.mock("../../sessions/room/use-heartbeat", () => ({
	useHeartbeat: jest.fn(),
}));

const SEAT = { sessionId: "s1", participantId: "white" };
let mockOwn: string | null = "white";
jest.mock("../../sessions/use-seated-session", () => ({
	useSeatedSession: () => ({
		id: "s1",
		seat: SEAT,
		own: mockOwn,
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
	mockClosed = false;
	mockOwn = "white";
	jest.mocked(useHeartbeat).mockClear();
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
		supportsDoublingCube: true,
	});
});

it("tells the server it plays the cube on every seat call", async () => {
	jest.mocked(useQuery).mockReturnValue(bundleWith({ value: 1 }) as never);
	const { result } = await renderHook(() => useOnlineMatch("s1"));
	await result.current.roll();
	await result.current.double();
	await result.current.endTurn();
	await result.current.rematch();
	await result.current.play({
		steps: [{ from: 1, to: 2, die: 1, dieIndex: 0 }],
	});
	expect(answerDouble).toHaveBeenCalledTimes(5);
	for (const [args] of answerDouble.mock.calls as unknown as [object][]) {
		expect(args).toMatchObject({ ...SEAT, supportsDoublingCube: true });
	}
});

it("sends no answer when no offer is waiting", async () => {
	jest.mocked(useQuery).mockReturnValue(bundleWith({ value: 2 }) as never);
	const { result } = await renderHook(() => useOnlineMatch("s1"));
	await result.current.answerDouble(true);
	expect(answerDouble).not.toHaveBeenCalled();
});

it("keeps this phone's seat warm while the match is open, so friends see it", async () => {
	jest.mocked(useQuery).mockReturnValue(bundleWith({ value: 1 }) as never);
	await renderHook(() => useOnlineMatch("s1"));
	expect(useHeartbeat).toHaveBeenLastCalledWith("white");
});

it("sends no heartbeat for a closed match", async () => {
	mockClosed = true;
	jest.mocked(useQuery).mockReturnValue(bundleWith({ value: 1 }) as never);
	await renderHook(() => useOnlineMatch("s1"));
	expect(useHeartbeat).toHaveBeenLastCalledWith(undefined);
});

it("sends no heartbeat for a seat the server does not confirm as this player's", async () => {
	mockOwn = null;
	jest.mocked(useQuery).mockReturnValue(bundleWith({ value: 1 }) as never);
	await renderHook(() => useOnlineMatch("s1"));
	expect(useHeartbeat).toHaveBeenLastCalledWith(null);
});
