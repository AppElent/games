import { messages } from "@arcadeclub/core/messages";
import { screen } from "@testing-library/react-native";
import { getFunctionName } from "convex/server";
import { renderScreen } from "../../../../test/render-screen";
import { useQuery } from "../../../convex/query-cache";
import { FriendsTodayCard } from "./friends-today-card";

const today = messages.en.profile.friends.today;

jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ isSignedIn: true, userId: "user_me" }),
	useUser: () => ({ user: { firstName: "Eric" } }),
}));
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
}));

/** `friends:friendsToday` answers `friends` beside your 420 s, or null. */
function answer(friends: unknown[] | null) {
	jest
		.mocked(useQuery)
		.mockImplementation(((fn: never) =>
			getFunctionName(fn) === "friends:friendsToday"
				? friends && { seconds: 420, friends }
				: { avatar: null, hue: null }) as never);
}

const friend = (name: string, seconds: number) => ({
	name,
	avatar: null,
	hue: null,
	seconds,
});

describe("FriendsTodayCard", () => {
	it("ranks friends' times with yours, fastest first", async () => {
		answer([friend("Mila", 300), friend("Noor", 600)]);
		await renderScreen(<FriendsTodayCard date="2026-12-24" />);
		expect(screen.getByText(today.title.toUpperCase())).toBeTruthy();
		expect(screen.getByTestId("friends-today-0")).toHaveTextContent("Mila5:00");
		expect(screen.getByTestId("friends-today-1")).toHaveTextContent(
			`${today.you}7:00`,
		);
		expect(screen.getByTestId("friends-today-2")).toHaveTextContent(
			"Noor10:00",
		);
	});

	it("says when no friend finished yet", async () => {
		answer([]);
		await renderScreen(<FriendsTodayCard date="2026-12-24" />);
		expect(screen.getByText(today.none)).toBeTruthy();
	});

	it("shows nothing until your own solve is checked", async () => {
		answer(null);
		await renderScreen(<FriendsTodayCard date="2026-12-24" />);
		expect(screen.queryByText(today.title.toUpperCase())).toBeNull();
	});
});
