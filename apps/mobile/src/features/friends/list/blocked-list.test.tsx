import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { getFunctionName } from "convex/server";
import { renderScreen } from "../../../../test/render-screen";
import { useQuery } from "../../../convex/query-cache";
import { BlockedList } from "./blocked-list";

const copy = messages.en.profile.friends;
const mockMutations: Record<string, jest.Mock> = {};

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

let blocked: unknown[] = [];
const row = (blockId: string, name: string) => ({
	blockId,
	name,
	avatar: null,
	hue: null,
});

beforeEach(() => {
	for (const key of Object.keys(mockMutations)) delete mockMutations[key];
	jest.mocked(useQuery).mockImplementation(((fn: never, args: unknown) => {
		if (args === "skip") return undefined;
		return getFunctionName(fn) === "friends:blocked" ? blocked : undefined;
	}) as never);
});

describe("BlockedList", () => {
	it("stays hidden while nobody is blocked", async () => {
		blocked = [];
		await renderScreen(<BlockedList />);
		expect(screen.queryByTestId("friends-blocked-toggle")).toBeNull();
	});

	it("lists blocked players and unblocks one, ending on the empty state", async () => {
		blocked = [row("b1", "Cat"), row("b2", "Bob")];
		const view = await renderScreen(<BlockedList />);
		await fireEvent.press(
			screen.getByText(copy.blocked.show.replace("{count}", "2")),
		);
		expect(screen.getByText(copy.blocked.title.toUpperCase())).toBeTruthy();
		expect(screen.getByTestId("friends-blocked-0")).toHaveTextContent(/Cat/);
		expect(screen.getByTestId("friends-blocked-1")).toHaveTextContent(/Bob/);

		await fireEvent.press(screen.getByLabelText("Unblock Cat"));
		await waitFor(() =>
			expect(mockMutations["friends:unblock"]).toHaveBeenCalledWith({
				blockId: "b1",
			}),
		);

		blocked = [];
		await view.rerender(<BlockedList />);
		expect(screen.getByText(copy.blocked.empty)).toBeTruthy();
		await fireEvent.press(screen.getByText(copy.blocked.hide));
		expect(screen.queryByTestId("friends-blocked-toggle")).toBeNull();
	});

	it("shows why an unblock failed", async () => {
		blocked = [row("b1", "Cat")];
		mockMutations["friends:unblock"] = jest.fn(() =>
			Promise.reject(new Error("offline")),
		);
		await renderScreen(<BlockedList />);
		await fireEvent.press(screen.getByTestId("friends-blocked-toggle"));
		await fireEvent.press(screen.getByTestId("friends-unblock-0"));
		expect(await screen.findByText(copy.failed)).toBeTruthy();
	});
});
