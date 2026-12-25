import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../test/render-screen";
import { takeReturnTarget } from "../../../auth/return-target";
import { FriendLinkScreen } from "./friend-link-screen";

const link = messages.en.profile.friends.link;
const mockRouter = { push: jest.fn(), replace: jest.fn() };
const mockSend = jest.fn();
let mockSignedIn = true;

jest.mock("expo-router", () => ({
	Stack: { Screen: () => null },
	useRouter: () => mockRouter,
}));
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ isSignedIn: mockSignedIn, userId: "user_me" }),
	useUser: () => ({ user: { firstName: "Eric" } }),
}));
jest.mock("convex/react", () => ({
	...jest.requireActual("convex/react"),
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: mockSignedIn }),
	useMutation: () => mockSend,
}));

describe("FriendLinkScreen", () => {
	beforeEach(() => {
		mockSignedIn = true;
		mockSend.mockReset();
		mockRouter.push.mockClear();
		mockRouter.replace.mockClear();
	});

	it("asks first, then sends the request once and offers the friends list", async () => {
		mockSend.mockResolvedValue("sent");
		await renderScreen(<FriendLinkScreen code="abc234" />);
		expect(
			screen.getByText(link.confirm.replace("{code}", "ABC 234")),
		).toBeTruthy();
		expect(mockSend).not.toHaveBeenCalled();
		await fireEvent.press(screen.getByText(link.send));
		expect(await screen.findByText(link.sent)).toBeTruthy();
		expect(mockSend).toHaveBeenCalledTimes(1);
		expect(mockSend).toHaveBeenCalledWith({
			code: "ABC234",
			displayName: "Eric",
		});
		await fireEvent.press(screen.getByText(link.toFriends));
		expect(mockRouter.replace).toHaveBeenCalledWith("/profile");
	});

	it.each([
		["friends", link.nowFriends],
		["unknown", link.unknown],
		["own", link.own],
	])("says what %s means", async (answer, text) => {
		mockSend.mockResolvedValue(answer);
		await renderScreen(<FriendLinkScreen code="ABC234" />);
		await fireEvent.press(screen.getByText(link.send));
		expect(await screen.findByText(text)).toBeTruthy();
	});

	it("says an incomplete link is incomplete", async () => {
		await renderScreen(<FriendLinkScreen code={undefined} />);
		expect(screen.getByText(link.invalid)).toBeTruthy();
		expect(mockSend).not.toHaveBeenCalled();
	});

	it("asks someone signed out to sign in, and comes back to the link", async () => {
		mockSignedIn = false;
		await renderScreen(<FriendLinkScreen code="ABC234" />);
		expect(screen.getByText(link.signIn)).toBeTruthy();
		await fireEvent.press(screen.getByText(messages.en.profile.me.signIn));
		expect(mockRouter.push).toHaveBeenCalledWith("/sign-in");
		expect(mockSend).not.toHaveBeenCalled();
		expect(takeReturnTarget("user_new")).toEqual({
			pathname: "/friend",
			params: { code: "ABC234" },
		});
	});
});
