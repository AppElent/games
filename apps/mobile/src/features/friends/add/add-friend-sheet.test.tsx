import { messages } from "@arcadeclub/core/messages";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { ConvexError } from "convex/values";
import QRCode from "qrcode";
import { AppState } from "react-native";
import { renderScreen } from "../../../../test/render-screen";
import { AddFriendSheet } from "./add-friend-sheet";

const sheet = messages.en.profile.friends.sheet;
const scan = messages.en.profile.friends.scan;
const mockCamera = {
	permission: { granted: true, canAskAgain: true } as {
		granted: boolean;
		canAskAgain: boolean;
	},
	onScan: null as null | ((result: { data: string }) => void),
	request: jest.fn(() =>
		Promise.resolve({ granted: false, canAskAgain: true }),
	),
};
const ME = "jd7a5k1m9x3c8v2b6n4q0w5e7r1t3y9u";
const mockEnsure = jest.fn(() =>
	Promise.resolve({ code: "NEW234", playerId: ME }),
);
const mockSend = jest.fn();
const mockRouter = { push: jest.fn() };

jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ isSignedIn: true, userId: "user_me" }),
	useUser: () => ({ user: { firstName: "Eric" } }),
}));
jest.mock("convex/react", () => {
	const { getFunctionName } = jest.requireActual("convex/server");
	return {
		...jest.requireActual("convex/react"),
		useMutation: (fn: never) =>
			getFunctionName(fn) === "friends:ensureFriendLink"
				? mockEnsure
				: mockSend,
	};
});

jest.mock("../../../env", () => ({
	env: {
		...jest.requireActual("../../../env").env,
		webOrigin: "https://arcade.test",
	},
}));
jest.mock("expo-camera", () => ({
	useCameraPermissions: () => {
		const { useState } = jest.requireActual("react");
		const [permission, setPermission] = useState(mockCamera.permission);
		const get = async () => {
			setPermission(mockCamera.permission);
			return mockCamera.permission;
		};
		return [permission, mockCamera.request, get];
	},
	CameraView: ({
		onBarcodeScanned,
	}: {
		onBarcodeScanned: (result: { data: string }) => void;
	}) => {
		mockCamera.onScan = onBarcodeScanned;
		return null;
	},
}));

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
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
		);
		expect(screen.getByTestId("add-friend-own-code")).toHaveTextContent(
			"K7Q M2X",
		);
		expect(mockEnsure).not.toHaveBeenCalled();
	});

	it("shows the player's friend link as a QR code", async () => {
		const encode = jest.spyOn(QRCode, "create");
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
		);
		expect(screen.getByTestId("add-friend-qr")).toBeTruthy();
		expect(screen.getByLabelText(sheet.qrAlt)).toBeTruthy();
		expect(new Set(encode.mock.calls.map(([value]) => value))).toEqual(
			new Set([`https://arcade.test/friend?code=K7QM2X&from=${ME}`]),
		);
		encode.mockRestore();
	});

	it("opens the friend link screen for a scanned link that names its sharer, sending nothing", async () => {
		const BO = "k57b2n8m4q6w1e3r5t7y9u0i2o4p6a8s";
		const onClose = jest.fn();
		mockRouter.push.mockClear();
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={onClose} />,
		);
		await fireEvent.press(screen.getByTestId("add-friend-scan"));
		await act(() =>
			mockCamera.onScan?.({
				data: `https://arcade.test/friend?code=wx2yz3&from=${BO}`,
			}),
		);
		expect(mockSend).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalled();
		expect(mockRouter.push).toHaveBeenCalledWith({
			pathname: "/friend",
			params: { code: "WX2YZ3", from: BO },
		});
	});

	it("opens the friend link screen for a pasted link that names its sharer, sending nothing", async () => {
		const BO = "k57b2n8m4q6w1e3r5t7y9u0i2o4p6a8s";
		const onClose = jest.fn();
		mockRouter.push.mockClear();
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={onClose} />,
		);
		await fireEvent.changeText(
			screen.getByTestId("add-friend-code"),
			`arcadeclub://friend?code=wx2yz3&from=${BO}`,
		);
		expect(mockSend).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalled();
		expect(mockRouter.push).toHaveBeenCalledWith({
			pathname: "/friend",
			params: { code: "WX2YZ3", from: BO },
		});
	});

	it("sends the code a scanned friend QR carries, as if it were typed", async () => {
		mockSend.mockResolvedValue("sent");
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
		);
		await fireEvent.press(screen.getByTestId("add-friend-scan"));
		await act(() =>
			mockCamera.onScan?.({ data: "https://arcade.test/join?code=WX2YZ3" }),
		);
		expect(screen.getByText(scan.invalid)).toBeTruthy();
		expect(mockSend).not.toHaveBeenCalled();
		await act(() =>
			mockCamera.onScan?.({ data: "https://arcade.test/friend?code=wx2yz3" }),
		);
		await waitFor(() =>
			expect(screen.getByText("Request sent to WX2 YZ3.")).toBeTruthy(),
		);
		expect(mockSend).toHaveBeenCalledWith({
			code: "WX2YZ3",
			displayName: "Eric",
		});
		expect(screen.queryByTestId("friend-scan-camera")).toBeNull();
	});

	it("takes the code from a pasted friend link, but not from a join link", async () => {
		mockSend.mockResolvedValue("sent");
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
		);
		const field = screen.getByTestId("add-friend-code");
		await fireEvent.changeText(field, "https://arcade.test/join?code=WX2YZ3");
		expect(field.props.value).toBe("");
		await sendCode(" arcadeclub://friend?code=wx2yz3 ");
		await waitFor(() =>
			expect(screen.getByText("Request sent to WX2 YZ3.")).toBeTruthy(),
		);
		expect(mockSend).toHaveBeenCalledWith({
			code: "WX2YZ3",
			displayName: "Eric",
		});
	});

	it("falls back to typing when the camera is refused", async () => {
		mockCamera.permission = { granted: false, canAskAgain: false };
		try {
			await renderScreen(
				<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
			);
			await fireEvent.press(screen.getByTestId("add-friend-scan"));
			expect(screen.getByText(scan.cameraDenied)).toBeTruthy();
			await fireEvent.press(screen.getByTestId("friend-scan-cancel"));
			expect(screen.getByTestId("add-friend-code")).toBeTruthy();
			expect(screen.getByTestId("add-friend-scan")).toBeTruthy();
		} finally {
			mockCamera.permission = { granted: true, canAskAgain: true };
		}
	});

	it("asks for the camera once, and offers typing when refused even if it may ask again", async () => {
		mockCamera.permission = { granted: false, canAskAgain: true };
		mockCamera.request.mockClear();
		try {
			await renderScreen(
				<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
			);
			await fireEvent.press(screen.getByTestId("add-friend-scan"));
			expect(await screen.findByText(scan.cameraDenied)).toBeTruthy();
			expect(mockCamera.request).toHaveBeenCalledTimes(1);
			expect(screen.getByTestId("friend-scan-cancel")).toBeTruthy();
		} finally {
			mockCamera.permission = { granted: true, canAskAgain: true };
		}
	});

	it("opens the camera on coming back from Settings with it allowed", async () => {
		mockCamera.permission = { granted: false, canAskAgain: false };
		// React Native's test setup makes `addEventListener` a mock: read the
		// listeners from it rather than replacing it.
		const subscribe = jest.mocked(AppState.addEventListener);
		subscribe.mockClear();
		try {
			await renderScreen(
				<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
			);
			await fireEvent.press(screen.getByTestId("add-friend-scan"));
			expect(screen.getByText(scan.cameraDenied)).toBeTruthy();
			mockCamera.permission = { granted: true, canAskAgain: true };
			await act(async () => {
				for (const [, listener] of subscribe.mock.calls) listener("active");
			});
			expect(screen.queryByText(scan.cameraDenied)).toBeNull();
			expect(screen.getByText(scan.hint)).toBeTruthy();
		} finally {
			mockCamera.permission = { granted: true, canAskAgain: true };
		}
	});

	it("sends one request at a time, and blocks scanning while it runs", async () => {
		let answer: (value: string) => void = () => {};
		mockSend.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
		);
		await sendCode("ABC234");
		await fireEvent.press(screen.getByTestId("add-friend-send"));
		expect(mockSend).toHaveBeenCalledTimes(1);
		expect(screen.getByTestId("add-friend-scan")).toBeDisabled();
		await act(async () => answer("sent"));
		expect(
			await screen.findByText(sheet.sent.replace("{code}", "ABC 234")),
		).toBeTruthy();
	});

	it("keeps a scanned code in the field when its request fails", async () => {
		mockSend.mockRejectedValue(new ConvexError({ code: "friendCodeTooMany" }));
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
		);
		await fireEvent.press(screen.getByTestId("add-friend-scan"));
		// Typing is out of the way while the camera is open.
		expect(screen.queryByTestId("add-friend-code")).toBeNull();
		await act(() =>
			mockCamera.onScan?.({ data: "https://arcade.test/friend?code=WX2YZ3" }),
		);
		expect(
			await screen.findByText(messages.en.serverErrors.friendCodeTooMany),
		).toBeTruthy();
		expect(screen.getByTestId("add-friend-code").props.value).toBe("WX2YZ3");
	});

	it("makes a code on first open", async () => {
		await renderScreen(
			<AddFriendSheet open code={null} playerId={null} onClose={jest.fn()} />,
		);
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
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
		);
		await sendCode("AB2");
		expect(await screen.findByText(sheet.invalid)).toBeTruthy();
		expect(mockSend).not.toHaveBeenCalled();
	});

	it("takes a pasted code in its shown form", async () => {
		mockSend.mockResolvedValue("sent");
		await renderScreen(
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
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
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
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
			<AddFriendSheet open code="K7QM2X" playerId={ME} onClose={jest.fn()} />,
		);
		await sendCode("ABC234");
		expect(
			await screen.findByText(messages.en.serverErrors.friendCodeTooMany),
		).toBeTruthy();
	});
});
