import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { renderScreen } from "../../../test/render-screen";
import { useQuery } from "../../convex/query-cache";
import * as LocalStore from "../../storage/local-store";
import { remove, STORAGE_KEYS } from "../../storage/local-store";
import { NotificationsSection } from "./notifications-section";
import { usePush } from "./push-provider";
import {
	readSudokuReminder,
	resetSudokuReminderCache,
	syncSudokuReminder,
	writeSudokuReminder,
} from "./sudoku-reminder";

const mockSetSetting = jest.fn(() => Promise.resolve(null));
const mockAsk = jest.fn(() => Promise.resolve(true));

jest.mock("convex/react", () => ({
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
	useMutation: () =>
		Object.assign(mockSetSetting, {
			withOptimisticUpdate: () => mockSetSetting,
		}),
}));
let mockSignedIn = true;
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: mockSignedIn }),
}));

type Answer = "granted" | "undetermined" | "denied" | "unavailable";

/** `notifications` differs from `permission` where pushes cannot arrive (Android). */
function pushState(permission: Answer, notifications: Answer = permission) {
	jest.mocked(usePush).mockReturnValue({
		permission,
		notifications,
		ask: mockAsk,
		signOut: jest.fn(),
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	mockSignedIn = true;
	remove(STORAGE_KEYS.sudokuReminder);
	resetSudokuReminderCache();
	jest.mocked(useQuery).mockReturnValue({
		turn: true,
		roomJoin: false,
		invite: true,
		friendRequest: true,
	});
});

describe("NotificationsSection", () => {
	it("shows one switch per push, as the account saved them, and saves a change", async () => {
		pushState("granted");
		await renderScreen(<NotificationsSection />);
		expect(screen.getByTestId("notifications-turn").props.value).toBe(true);
		expect(screen.getByTestId("notifications-roomJoin").props.value).toBe(
			false,
		);
		expect(screen.queryByTestId("notifications-allow")).toBeNull();
		await fireEvent(
			screen.getByTestId("notifications-turn"),
			"valueChange",
			false,
		);
		expect(mockSetSetting).toHaveBeenCalledWith({ event: "turn", on: false });
	});

	it("asks iOS straight away when the player turns notifications on here", async () => {
		pushState("undetermined");
		await renderScreen(<NotificationsSection />);
		await fireEvent.press(screen.getByTestId("notifications-allow"));
		expect(mockAsk).toHaveBeenCalledWith("settings");
	});

	it("points to Settings when iOS has notifications off", async () => {
		pushState("denied");
		await renderScreen(<NotificationsSection />);
		expect(screen.getByTestId("notifications-open-settings")).toBeTruthy();
	});

	it("shows nothing where this phone can't get pushes", async () => {
		pushState("unavailable");
		await renderScreen(<NotificationsSection />);
		expect(screen.queryByTestId("notifications-turn")).toBeNull();
	});
	it("shows nothing where this phone can show no notifications", async () => {
		pushState("unavailable");
		await renderScreen(<NotificationsSection />);
		expect(screen.queryByTestId("notifications-sudokuReminder")).toBeNull();
	});
});

describe("the daily Sudoku reminder", () => {
	it("is off by default, for a guest too, without the push switches", async () => {
		mockSignedIn = false;
		pushState("unavailable", "undetermined");
		await renderScreen(<NotificationsSection />);
		expect(screen.getByTestId("notifications-sudokuReminder").props.value).toBe(
			false,
		);
		expect(screen.queryByTestId("notifications-turn")).toBeNull();
		expect(screen.queryByTestId("notifications-allow")).toBeNull();
		expect(
			screen.queryByTestId("notifications-sudokuReminder-time"),
		).toBeNull();
	});

	it("asks the phone when turned on, then offers the time", async () => {
		mockSignedIn = false;
		pushState("unavailable", "undetermined");
		mockAsk.mockImplementationOnce(() => {
			pushState("unavailable", "granted");
			return Promise.resolve(true);
		});
		await renderScreen(<NotificationsSection />);
		await fireEvent(
			screen.getByTestId("notifications-sudokuReminder"),
			"valueChange",
			true,
		);
		expect(mockAsk).toHaveBeenCalledWith("settings");
		expect(readSudokuReminder()).toEqual({ on: true, hour: 8, minute: 0 });
		expect(screen.getByTestId("notifications-sudokuReminder").props.value).toBe(
			true,
		);
		await fireEvent(
			screen.getByTestId("notifications-sudokuReminder-time"),
			"valueChange",
			{ nativeEvent: {} },
			new Date(2026, 11, 29, 21, 15),
		);
		expect(readSudokuReminder()).toEqual({ on: true, hour: 21, minute: 15 });
	});

	it("stays off when the player refuses, and Sudoku is untouched", async () => {
		pushState("undetermined");
		mockAsk.mockImplementationOnce(() => {
			pushState("denied");
			return Promise.resolve(false);
		});
		await renderScreen(<NotificationsSection />);
		await fireEvent(
			screen.getByTestId("notifications-sudokuReminder"),
			"valueChange",
			true,
		);
		expect(readSudokuReminder().on).toBe(false);
		expect(screen.getByTestId("notifications-sudokuReminder").props.value).toBe(
			false,
		);
		expect(screen.getByTestId("notifications-open-settings")).toBeTruthy();
	});

	it("reads off while the phone does not allow it", async () => {
		writeSudokuReminder({ on: true, hour: 8, minute: 0 });
		pushState("denied");
		await renderScreen(<NotificationsSection />);
		expect(screen.getByTestId("notifications-sudokuReminder").props.value).toBe(
			false,
		);
	});

	it("turns off without touching the push switches", async () => {
		writeSudokuReminder({ on: true, hour: 21, minute: 0 });
		pushState("granted");
		await renderScreen(<NotificationsSection />);
		await fireEvent(
			screen.getByTestId("notifications-sudokuReminder"),
			"valueChange",
			false,
		);
		expect(readSudokuReminder()).toEqual({ on: false, hour: 21, minute: 0 });
		expect(mockSetSetting).not.toHaveBeenCalled();
		expect(mockAsk).not.toHaveBeenCalled();
	});

	it("reads off and points to Settings when Android silences its channel", async () => {
		const os = Platform.OS;
		Platform.OS = "android";
		try {
			writeSudokuReminder({ on: true, hour: 8, minute: 0 });
			pushState("unavailable", "granted");
			jest
				.mocked(Notifications.getNotificationChannelAsync)
				.mockResolvedValueOnce({
					importance: Notifications.AndroidImportance.NONE,
				} as never);
			await renderScreen(<NotificationsSection />);
			await act(async () => {
				await syncSudokuReminder(readSudokuReminder(), true, {
					title: "t",
					body: "b",
					channel: "c",
				});
			});
			// Read off: no time to pick.
			expect(
				screen.queryByTestId("notifications-sudokuReminder-time"),
			).toBeNull();
			expect(
				screen.getByText(
					"The daily puzzle reminder is off in Android's settings.",
				),
			).toBeTruthy();
			expect(
				screen.getByTestId("notifications-sudokuReminder-settings"),
			).toBeTruthy();
		} finally {
			Platform.OS = os;
		}
	});

	it("makes Android's channel before asking, so Android 13 shows its sheet", async () => {
		const os = Platform.OS;
		Platform.OS = "android";
		try {
			pushState("unavailable", "undetermined");
			await renderScreen(<NotificationsSection />);
			await fireEvent(
				screen.getByTestId("notifications-sudokuReminder"),
				"valueChange",
				true,
			);
			const made = jest.mocked(Notifications.setNotificationChannelAsync).mock
				.invocationCallOrder[0];
			expect(made).toBeDefined();
			expect(made).toBeLessThan(mockAsk.mock.invocationCallOrder[0] ?? 0);
		} finally {
			Platform.OS = os;
		}
	});

	it("stays on and says so when the phone cannot store turning it off", async () => {
		writeSudokuReminder({ on: true, hour: 8, minute: 0 });
		pushState("granted");
		const write = jest.spyOn(LocalStore, "writeJson").mockReturnValue(false);
		try {
			await renderScreen(<NotificationsSection />);
			await fireEvent(
				screen.getByTestId("notifications-sudokuReminder"),
				"valueChange",
				false,
			);
			expect(
				screen.getByTestId("notifications-sudokuReminder").props.value,
			).toBe(true);
			expect(
				screen.getByText("Your choice wasn't saved. Try again."),
			).toBeTruthy();
		} finally {
			write.mockRestore();
		}
	});
});
