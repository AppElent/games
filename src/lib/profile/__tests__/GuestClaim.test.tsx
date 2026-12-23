// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GuestClaim } from "../GuestClaim";

const auth = vi.hoisted(() => ({
	userId: "user_ada" as string | null,
	mutation: vi.fn(() => Promise.resolve({ done: true, cursor: "" })),
}));

vi.mock("@clerk/react", () => ({
	useUser: () => ({ user: auth.userId ? { id: auth.userId } : null }),
}));
vi.mock("convex/react", () => ({
	useConvex: () => ({ mutation: auth.mutation }),
	useConvexAuth: () => ({ isAuthenticated: auth.userId !== null }),
}));
vi.mock("#/lib/games/sessions", () => ({
	getOrCreateGuestIdentity: () => ({ id: "guest_x" }),
}));

vi.mock("#/lib/games/sudoku-daily-local", () => ({
	localDailyBoards: () => [{ sessionId: "s_daily", date: "2026-12-08" }],
}));

afterEach(cleanup);

describe("GuestClaim", () => {
	it("claims again after signing out and back in to the same account", async () => {
		const { rerender } = render(<GuestClaim />);
		await waitFor(() => expect(auth.mutation).toHaveBeenCalledTimes(1));
		// The daily boards this browser holds stay for the daily's own move.
		expect(auth.mutation).toHaveBeenCalledWith(expect.anything(), {
			expectedSubject: "user_ada",
			guestId: "guest_x",
			cursor: null,
			dailies: [{ sessionId: "s_daily", date: "2026-12-08" }],
		});
		auth.userId = null;
		rerender(<GuestClaim />);
		auth.userId = "user_ada";
		rerender(<GuestClaim />);
		await waitFor(() => expect(auth.mutation).toHaveBeenCalledTimes(2));
	});
});
