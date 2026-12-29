import { messages } from "@arcadeclub/core/messages";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { getFunctionName } from "convex/server";
import { useFocusEffect } from "expo-router";
import { useEffect } from "react";
import { renderScreen } from "../../../../test/render-screen";
import { usePaginatedQuery } from "../../../convex/query-cache";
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
let status = "Exhausted";
const loadMore = jest.fn();
const row = (blockId: string, name: string) => ({
	blockId,
	name,
	avatar: null,
	hue: null,
});

beforeEach(() => {
	for (const key of Object.keys(mockMutations)) delete mockMutations[key];
	status = "Exhausted";
	loadMore.mockClear();
	jest
		.mocked(usePaginatedQuery)
		.mockImplementation(((fn: never, args: unknown) =>
			args === "skip" || getFunctionName(fn) !== "friends:blocked"
				? { results: [], status: "LoadingFirstPage", loadMore }
				: { results: blocked, status, loadMore }) as never);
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
		await fireEvent.press(screen.getByText(copy.blocked.show));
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

	it("loads the next page on Show more", async () => {
		blocked = [row("b1", "Cat")];
		status = "CanLoadMore";
		await renderScreen(<BlockedList />);
		await fireEvent.press(screen.getByTestId("friends-blocked-toggle"));
		await fireEvent.press(screen.getByText(copy.blocked.more));
		expect(loadMore).toHaveBeenCalledWith(50);
	});

	it("says nobody is blocked only once paging is finished", async () => {
		blocked = [];
		status = "CanLoadMore";
		const view = await renderScreen(<BlockedList />);
		await fireEvent.press(screen.getByTestId("friends-blocked-toggle"));
		expect(screen.queryByText(copy.blocked.empty)).toBeNull();
		await fireEvent.press(screen.getByText(copy.blocked.more));
		expect(loadMore).toHaveBeenCalledWith(50);

		status = "LoadingMore";
		await view.rerender(<BlockedList />);
		expect(screen.queryByText(copy.blocked.empty)).toBeNull();
		expect(screen.getByTestId("friends-blocked-more")).toBeDisabled();
		expect(screen.getByText(messages.en.profile.loading)).toBeTruthy();

		status = "Exhausted";
		await view.rerender(<BlockedList />);
		expect(screen.getByText(copy.blocked.empty)).toBeTruthy();
	});

	it("drops its extra pages and closes when you leave Profile", async () => {
		const pages = { mounted: 0, released: 0 };
		jest.mocked(usePaginatedQuery).mockImplementation((() => {
			// One subscription per mounted list, released when it unmounts.
			useEffect(() => {
				pages.mounted++;
				return () => {
					pages.released++;
				};
			}, []);
			return { results: blocked, status, loadMore };
		}) as never);
		blocked = [row("b1", "Cat")];
		status = "CanLoadMore";
		await renderScreen(<BlockedList />);
		await fireEvent.press(screen.getByTestId("friends-blocked-toggle"));
		expect(screen.getByText(copy.blocked.more)).toBeTruthy();

		const focus = jest.mocked(useFocusEffect).mock.lastCall?.[0];
		if (!focus) throw new Error("no focus effect");
		const leave = focus();
		await act(async () => {
			if (typeof leave === "function") leave();
		});

		expect(pages).toEqual({ mounted: 2, released: 1 });
		expect(screen.getByText(copy.blocked.show)).toBeTruthy();
		expect(screen.queryByText(copy.blocked.more)).toBeNull();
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
