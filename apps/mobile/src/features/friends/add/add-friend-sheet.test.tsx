import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { ConvexError } from "convex/values";
import { renderScreen } from "../../../../test/render-screen";
import { AddFriendSheet } from "./add-friend-sheet";

const sheet = messages.en.profile.friends.sheet;
const mockEnsure = jest.fn(() => Promise.resolve("NEW234"));
const mockSend = jest.fn();

jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ isSignedIn: true, userId: "user_me" }),
	useUser: () => ({ user: { firstName: "Eric" } }),
}));
jest.mock("convex/react", () => {
	const { getFunctionName } = jest.requireActual("convex/server");
	return {
		...jest.requireActual("convex/react"),
		useMutation: (fn: never) =>
			getFunctionName(fn) === "friends:ensureCode" ? mockEnsure : mockSend,
	};
});

async function sendCode(code: string) {
	await fireEvent.changeText(screen.getByTestId("add-friend-code"), code);
	await fireEvent.press(screen.getByTestId("add-friend-send"));
}

describe("AddFriendSheet", () => {
	beforeEach(() => {
		mockEnsure.mockClear();
		mockSend.mockReset();
	});

	it("shows the player's own code", async () => {
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" onClose={jest.fn()} />,
		);
		expect(screen.getByTestId("add-friend-own-code")).toHaveTextContent(
			"K7Q M2X",
		);
		expect(mockEnsure).not.toHaveBeenCalled();
	});

	it("makes a code on first open", async () => {
		await renderScreen(<AddFriendSheet open code={null} onClose={jest.fn()} />);
		await waitFor(() =>
			expect(screen.getByTestId("add-friend-own-code")).toHaveTextContent(
				"NEW 234",
			),
		);
		expect(mockEnsure).toHaveBeenCalledTimes(1);
		expect(mockEnsure).toHaveBeenCalledWith({ displayName: "Eric" });
	});

	it("refuses an incomplete code without asking the server", async () => {
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" onClose={jest.fn()} />,
		);
		await sendCode("AB2");
		expect(await screen.findByText(sheet.invalid)).toBeTruthy();
		expect(mockSend).not.toHaveBeenCalled();
	});

	it("takes a pasted code in its shown form", async () => {
		mockSend.mockResolvedValue("sent");
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" onClose={jest.fn()} />,
		);
		// A native length limit would cut "K7Q M2X" before it is normalized.
		expect(
			screen.getByTestId("add-friend-code").props.maxLength,
		).toBeUndefined();
		await sendCode(" K7Q M2X ");
		await waitFor(() =>
			expect(mockSend).toHaveBeenCalledWith({
				code: "K7QM2X",
				displayName: "Eric",
			}),
		);
	});

	it.each([
		["sent", sheet.sent.replace("{code}", "ABC 234")],
		["friends", sheet.nowFriends],
		["unknown", sheet.unknown],
		["own", sheet.own],
		["full", sheet.full],
	])("says what %s means", async (answer, text) => {
		mockSend.mockResolvedValue(answer);
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" onClose={jest.fn()} />,
		);
		await sendCode("abc-234");
		expect(await screen.findByText(text)).toBeTruthy();
		expect(mockSend).toHaveBeenCalledWith({
			code: "ABC234",
			displayName: "Eric",
		});
	});

	it("says when too many codes were tried", async () => {
		mockSend.mockRejectedValue(new ConvexError({ code: "friendCodeTooMany" }));
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" onClose={jest.fn()} />,
		);
		await sendCode("ABC234");
		expect(
			await screen.findByText(messages.en.serverErrors.friendCodeTooMany),
		).toBeTruthy();
	});
});
