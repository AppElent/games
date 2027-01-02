// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";

const mocks = vi.hoisted(() => ({
	heartbeat: vi.fn(),
	seat: undefined as string | undefined,
	refused: false,
}));
vi.mock("#/lib/games/use-heartbeat", () => ({ useHeartbeat: mocks.heartbeat }));
vi.mock("#/lib/games/seat", () => ({
	useSeat: () => ({ participantId: mocks.seat, refused: mocks.refused }),
}));
vi.mock("#/lib/games/sessions", () => ({ useGuestId: () => "guest" }));
vi.mock("convex/react", () => ({
	useConvexAuth: () => ({ isLoading: false }),
}));
vi.mock("#/lib/games/use-game-action", () => ({
	useGameAction: () => ({ error: null, run: vi.fn() }),
}));

import { useDuel } from "#/components/games/match/useDuel";
import { useRoomPresence } from "../use-room-presence";

type ParticipantId = Id<"sessionParticipants">;
const ME = "me" as ParticipantId;
const OTHER = "other" as ParticipantId;

beforeEach(() => {
	mocks.heartbeat.mockClear();
	mocks.seat = undefined;
	mocks.refused = false;
});
afterEach(cleanup);

it("beats for this tab's seat while it sits in the room", () => {
	renderHook(() => useRoomPresence([{ _id: ME }, { _id: OTHER }], ME));
	expect(mocks.heartbeat).toHaveBeenLastCalledWith(ME);
});

it("sends nothing for a removed seat, a seat not in the room, or no seat", () => {
	const { rerender } = renderHook(
		({ rows, seat }) => useRoomPresence(rows, seat),
		{
			initialProps: {
				rows: [{ _id: ME, kickedAt: 1 as number | undefined }],
				seat: ME as ParticipantId | undefined,
			},
		},
	);
	expect(mocks.heartbeat).toHaveBeenLastCalledWith(undefined);
	rerender({ rows: [{ _id: OTHER, kickedAt: undefined }], seat: ME });
	expect(mocks.heartbeat).toHaveBeenLastCalledWith(undefined);
	rerender({ rows: [{ _id: ME, kickedAt: undefined }], seat: undefined });
	expect(mocks.heartbeat).toHaveBeenLastCalledWith(undefined);
});

it("sends nothing for a seat the server refused as not this player's", () => {
	const { rerender } = renderHook(
		({ refused }) => useRoomPresence([{ _id: ME }], ME, { refused }),
		{ initialProps: { refused: true } },
	);
	expect(mocks.heartbeat).toHaveBeenLastCalledWith(undefined);
	rerender({ refused: false });
	expect(mocks.heartbeat).toHaveBeenLastCalledWith(ME);
});

it("keeps a two-seat match's seat warm, so friends see the match", () => {
	mocks.seat = ME;
	const bundle = {
		session: { _id: "s1" as Id<"gameSessions"> },
		state: {
			phase: "lobby",
			activeColor: "red" as const,
			redParticipantId: ME,
			yellowParticipantId: undefined,
		},
		participants: [{ _id: ME }],
	};
	renderHook(() => useDuel(bundle, ["red", "yellow"] as const));
	expect(mocks.heartbeat).toHaveBeenLastCalledWith(ME);
});

it("sends nothing for a two-seat match's seat the server refused", () => {
	mocks.seat = ME;
	mocks.refused = true;
	const bundle = {
		session: { _id: "s1" as Id<"gameSessions"> },
		state: {
			phase: "lobby",
			activeColor: "red" as const,
			redParticipantId: ME,
			yellowParticipantId: undefined,
		},
		participants: [{ _id: ME }],
	};
	const { result } = renderHook(() =>
		useDuel(bundle, ["red", "yellow"] as const),
	);
	expect(mocks.heartbeat).toHaveBeenLastCalledWith(undefined);
	// The screen still shows the held seat.
	expect(result.current.participantId).toBe(ME);
});
