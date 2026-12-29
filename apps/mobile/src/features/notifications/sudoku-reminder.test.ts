import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import {
	readText,
	remove,
	STORAGE_KEYS,
	writeText,
} from "../../storage/local-store";
import {
	currentTimeZone,
	isSudokuReminder,
	readSudokuReminder,
	resetSudokuReminderCache,
	SUDOKU_REMINDER_ID,
	syncSudokuReminder,
	writeSudokuReminder,
} from "./sudoku-reminder";

const TEXT = {
	title: "Daily puzzle",
	body: "Today's Sudoku is ready.",
	channel: "Daily puzzle reminder",
};
const at = (hour: number, minute = 0) => ({ on: true, hour, minute });

type Request = Notifications.NotificationRequest;
let scheduled: Request[] = [];

const request = (identifier: string, data: object): Request =>
	({ identifier, content: { data }, trigger: null }) as unknown as Request;

beforeEach(() => {
	jest.clearAllMocks();
	scheduled = [];
	jest
		.mocked(Notifications.getAllScheduledNotificationsAsync)
		.mockImplementation(() => Promise.resolve([...scheduled]));
	jest
		.mocked(Notifications.scheduleNotificationAsync)
		.mockImplementation((input) => {
			const identifier = input.identifier ?? "x";
			scheduled = scheduled.filter((item) => item.identifier !== identifier);
			scheduled.push(request(identifier, input.content.data ?? {}));
			return Promise.resolve(identifier);
		});
	jest
		.mocked(Notifications.cancelScheduledNotificationAsync)
		.mockImplementation((identifier) => {
			scheduled = scheduled.filter((item) => item.identifier !== identifier);
			return Promise.resolve();
		});
	remove(STORAGE_KEYS.sudokuReminder);
	resetSudokuReminderCache();
});

describe("the stored choice", () => {
	it("is off at 08:00 until the player chooses", () => {
		expect(readSudokuReminder()).toEqual({ on: false, hour: 8, minute: 0 });
	});

	it("keeps what was chosen across launches", () => {
		writeSudokuReminder(at(21, 30));
		resetSudokuReminderCache();
		expect(readSudokuReminder()).toEqual(at(21, 30));
	});

	it("reads a damaged value as off", () => {
		writeText(STORAGE_KEYS.sudokuReminder, '{"on":true,"hour":25,"minute":0}');
		expect(readSudokuReminder().on).toBe(false);
		expect(readText(STORAGE_KEYS.sudokuReminder)).not.toBeNull();
	});
});

describe("syncSudokuReminder", () => {
	it("schedules one daily notification at the chosen time that opens today's daily", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
			identifier: SUDOKU_REMINDER_ID,
			content: {
				title: TEXT.title,
				body: TEXT.body,
				data: {
					kind: "sudokuReminder",
					reminder: {
						hour: 8,
						minute: 0,
						zone: currentTimeZone(),
						title: TEXT.title,
						body: TEXT.body,
					},
				},
			},
			trigger: {
				type: "daily",
				hour: 8,
				minute: 0,
				channelId: "sudoku-reminder",
			},
		});
		expect(scheduled).toHaveLength(1);
		expect(isSudokuReminder(scheduled[0]?.content.data)).toBe(true);
	});

	it("leaves a matching reminder alone on the next launch", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		jest.clearAllMocks();
		await syncSudokuReminder(at(8), true, TEXT);
		expect(
			Notifications.cancelScheduledNotificationAsync,
		).not.toHaveBeenCalled();
		expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
	});

	it("moves to a new time with exactly one reminder left", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		await syncSudokuReminder(at(21), true, TEXT);
		expect(scheduled).toHaveLength(1);
		expect(scheduled[0]?.content.data).toMatchObject({
			reminder: { hour: 21, minute: 0 },
		});
	});

	it("schedules again in a new time zone, and in a new language", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		const stored = scheduled[0]?.content.data as { reminder: { zone: string } };
		stored.reminder.zone = "Asia/Tokyo";
		await syncSudokuReminder(at(8), true, TEXT);
		expect(scheduled[0]?.content.data).toMatchObject({
			reminder: { zone: currentTimeZone() },
		});
		await syncSudokuReminder(at(8), true, { ...TEXT, title: "Dagpuzzel" });
		expect(scheduled).toHaveLength(1);
		expect(scheduled[0]?.content.data).toMatchObject({
			reminder: { title: "Dagpuzzel" },
		});
	});

	it("clears a stray second reminder", async () => {
		scheduled = [
			request(SUDOKU_REMINDER_ID, { kind: "sudokuReminder" }),
			request("old-id", { kind: "sudokuReminder" }),
		];
		await syncSudokuReminder(at(8), true, TEXT);
		expect(scheduled.map((item) => item.identifier)).toEqual([
			SUDOKU_REMINDER_ID,
		]);
	});

	it("cancels it when turned off or not allowed, and nothing else", async () => {
		const other = request("someone-elses", { target: { kind: "friends" } });
		scheduled = [other];
		await syncSudokuReminder(at(8), true, TEXT);
		await syncSudokuReminder({ ...at(8), on: false }, true, TEXT);
		expect(scheduled).toEqual([other]);
		await syncSudokuReminder(at(8), true, TEXT);
		await syncSudokuReminder(at(8), false, TEXT);
		expect(scheduled).toEqual([other]);
	});

	it("runs one sync at a time, so quick changes leave one reminder", async () => {
		await Promise.all([
			syncSudokuReminder(at(7), true, TEXT),
			syncSudokuReminder(at(8), true, TEXT),
			syncSudokuReminder(at(9), true, TEXT),
		]);
		expect(scheduled).toHaveLength(1);
		expect(scheduled[0]?.content.data).toMatchObject({ reminder: { hour: 9 } });
	});

	it("gives Android its own channel", async () => {
		const os = Platform.OS;
		Platform.OS = "android";
		try {
			await syncSudokuReminder(at(8), true, TEXT);
			expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
				"sudoku-reminder",
				{ name: TEXT.channel, importance: 3 },
			);
		} finally {
			Platform.OS = os;
		}
	});

	it("never throws when the phone refuses", async () => {
		jest
			.mocked(Notifications.getAllScheduledNotificationsAsync)
			.mockRejectedValueOnce(new Error("no"));
		await expect(
			syncSudokuReminder(at(8), true, TEXT),
		).resolves.toBeUndefined();
		await syncSudokuReminder(at(8), true, TEXT);
		expect(scheduled).toHaveLength(1);
	});
});
