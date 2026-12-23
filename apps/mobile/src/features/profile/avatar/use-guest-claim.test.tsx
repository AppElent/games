import { renderHook } from "@testing-library/react-native";
import { useGuestClaim } from "./use-guest-claim";

let mockUserId: string | null = "user_ada";
const mockMutation = jest.fn(() => Promise.resolve({ done: true, cursor: "" }));

jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ userId: mockUserId, isSignedIn: mockUserId !== null }),
}));
jest.mock("convex/react", () => ({
	useConvex: () => ({ mutation: mockMutation }),
}));
jest.mock("../../sessions/use-backend-auth-ready", () => ({
	useBackendAuthReady: () => ({ ready: mockUserId !== null }),
}));
jest.mock("../../players/identity/use-player-identity", () => ({
	readGuestIdentity: () => ({ id: "guest_x" }),
}));

describe("useGuestClaim", () => {
	it("claims again after signing out and back in to the same account", async () => {
		const { rerender } = await renderHook(() => useGuestClaim());
		await rerender({});
		expect(mockMutation).toHaveBeenCalledTimes(1);
		mockUserId = null;
		await rerender({});
		mockUserId = "user_ada";
		await rerender({});
		expect(mockMutation).toHaveBeenCalledTimes(2);
	});
});
