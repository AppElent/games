import { act } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { renderScreen } from "../../../test/render-screen";
import { remove, STORAGE_KEYS } from "../../storage/local-store";
import { usePush } from "./push-provider";
import { PushTapLinks } from "./push-tap-links";
import {
	readSudokuReminder,
	resetSudokuReminderCache,
	SUDOKU_REMINDER_ID,
	writeSudokuReminder,
} from "./sudoku-reminder";
import { SudokuReminderSync } from "./use-sudoku-reminder";

const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({
	router: { navigate: (href: unknown) => mockNavigate(href) },
}));

function allowed(notifications: "granted" | "denied" | "undetermined") {
	jest.mocked(usePush).mockReturnValue({
		permission: notifications,
		notifications,
		ask: jest.fn(),
		signOut: jest.fn(),
	});
}

const flush = () => act(() => new Promise((resolve) => setTimeout(resolve)));

beforeEach(() => {
	jest.clearAllMocks();
	remove(STORAGE_KEYS.sudokuReminder);
	resetSudokuReminderCache();
});

describe("SudokuReminderSync", () => {
	it("schedules the reminder at launch when it is on and allowed", async () => {
		writeSudokuReminder({ on: true, hour: 8, minute: 0 });
		allowed("granted");
		await renderScreen(<SudokuReminderSync />);
		await flush();
		expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
			expect.objectContaining({
				identifier: expect.stringMatching(
					new RegExp(`^${SUDOKU_REMINDER_ID}-\\d{4}-\\d{2}-\\d{2}$`),
				),
				content: expect.objectContaining({
					title: "Daily puzzle",
					body: "Today's Sudoku is ready.",
				}),
			}),
		);
	});

	it("turns the choice off once the phone's Settings turned notifications off", async () => {
		writeSudokuReminder({ on: true, hour: 8, minute: 0 });
		allowed("denied");
		await renderScreen(<SudokuReminderSync />);
		await flush();
		expect(readSudokuReminder().on).toBe(false);
		expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
	});

	it("schedules nothing while it is off", async () => {
		allowed("granted");
		await renderScreen(<SudokuReminderSync />);
		await flush();
		expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
	});
});

describe("a tapped reminder", () => {
	it("opens the Sudoku screen asking for today's daily", async () => {
		jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue({
			actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
			notification: {
				date: 1,
				request: {
					identifier: SUDOKU_REMINDER_ID,
					content: { data: { kind: "sudokuReminder" } },
				},
			},
		} as unknown as Notifications.NotificationResponse);
		await renderScreen(<PushTapLinks />);
		await flush();
		expect(mockNavigate).toHaveBeenCalledWith({
			pathname: "/sudoku",
			params: { open: "today" },
		});
	});
});
