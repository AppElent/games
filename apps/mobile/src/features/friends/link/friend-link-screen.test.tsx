import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../test/render-screen";
import { takeReturnTarget } from "../../../auth/return-target";
import { FriendLinkScreen } from "./friend-link-screen";

const link = messages.en.profile.friends.link;
const mockRouter = { push: jest.fn(), replace: jest.fn() };
const mockSend = jest.fn();
const mockPreview = jest.fn();
let mockSignedIn = true;
const BO = "jd7a5k1m9x3c8v2b6n4q0w5e7r1t3y9u";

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
	useMutation: (ref: never) =>
		jest.requireActual("convex/server").getFunctionName(ref) ===
		"friends:previewLink"
			? mockPreview
			: mockSend,
}));

describe("FriendLinkScreen", () => {
	beforeEach(() => {
		mockSignedIn = true;
		mockSend.mockReset();
		mockPreview.mockReset();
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

	it("shows who sent the link, and sends only once the player confirms", async () => {
		mockPreview.mockResolvedValue({
			state: "person",
			name: "Bo",
			avatar: null,
			hue: null,
			friends: false,
		});
		mockSend.mockResolvedValue("sent");
		await renderScreen(<FriendLinkScreen code="abc234" from={BO} />);
		expect(
			await screen.findByText(link.confirmPerson.replace("{name}", "Bo")),
		).toBeTruthy();
		expect(screen.getByText("Bo")).toBeTruthy();
		expect(
			screen.getByTestId("friend-link-avatar", { includeHiddenElements: true }),
		).toBeTruthy();
		expect(mockPreview).toHaveBeenCalledTimes(1);
		expect(mockPreview).toHaveBeenCalledWith({ code: "ABC234", from: BO });
		expect(mockSend).not.toHaveBeenCalled();
		await fireEvent.press(screen.getByText(link.send));
		expect(await screen.findByText(link.sent)).toBeTruthy();
		expect(mockSend).toHaveBeenCalledTimes(1);
	});

	it("cancels without sending", async () => {
		mockPreview.mockResolvedValue({
			state: "person",
			name: "Bo",
			avatar: null,
			hue: null,
			friends: false,
		});
		await renderScreen(<FriendLinkScreen code="ABC234" from={BO} />);
		await fireEvent.press(await screen.findByText(link.cancel));
		expect(mockRouter.replace).toHaveBeenCalledWith("/profile");
		expect(mockSend).not.toHaveBeenCalled();
	});

	it.each([
		[{ state: "unknown" }, link.unknown],
		[{ state: "own" }, link.own],
		[
			{ state: "person", name: "Bo", avatar: null, hue: null, friends: true },
			link.alreadyFriends.replace("{name}", "Bo"),
		],
	])("offers nothing to send for %j", async (preview, text) => {
		mockPreview.mockResolvedValue(preview);
		await renderScreen(<FriendLinkScreen code="ABC234" from={BO} />);
		expect(await screen.findByText(text)).toBeTruthy();
		expect(screen.queryByText(link.send)).toBeNull();
	});

	it("names nobody for a link whose code has more in it", async () => {
		await renderScreen(<FriendLinkScreen code="ABC234EXTRA" from={BO} />);
		expect(screen.getByText(link.invalid)).toBeTruthy();
		expect(mockPreview).not.toHaveBeenCalled();
	});

	it("asks by code for a link whose sharer it cannot read", async () => {
		await renderScreen(<FriendLinkScreen code="ABC234" from="Not An Id" />);
		expect(
			screen.getByText(link.confirm.replace("{code}", "ABC 234")),
		).toBeTruthy();
		expect(mockPreview).not.toHaveBeenCalled();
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

	it("comes back to a link that names its sharer after signing in", async () => {
		mockSignedIn = false;
		await renderScreen(<FriendLinkScreen code="ABC234" from={BO} />);
		await fireEvent.press(screen.getByText(messages.en.profile.me.signIn));
		expect(mockPreview).not.toHaveBeenCalled();
		expect(takeReturnTarget("user_new")).toEqual({
			pathname: "/friend",
			params: { code: "ABC234", from: BO },
		});
	});
});
