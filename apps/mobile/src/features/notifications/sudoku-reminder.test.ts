import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import * as LocalStore from "../../storage/local-store";
import {
	readText,
	remove,
	STORAGE_KEYS,
	writeText,
} from "../../storage/local-store";
import {
	currentTimeZone,
	isSudokuReminder,
	REMINDER_DAYS,
	readSudokuReminder,
	readSudokuReminderStatus,
	resetSudokuReminderCache,
	SUDOKU_REMINDER_ID,
	syncSudokuReminder,
	writeSudokuReminder,
} from "./sudoku-reminder";

const TEXT = {
	title: "Daily Sudoku",
	body: "Today's Sudoku is ready.",
	channel: "Daily Sudoku reminder",
};
const at = (hour: number, minute = 0) => ({ on: true, hour, minute });

type Request = Notifications.NotificationRequest;
let scheduled: Request[] = [];

const request = (
	identifier: string,
	data: object,
	trigger: unknown = null,
): Request =>
	({ identifier, content: { data }, trigger }) as unknown as Request;

function on(platform: typeof Platform.OS) {
	const os = Platform.OS;
	Platform.OS = platform;
	return () => {
		Platform.OS = os;
	};
}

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
			scheduled.push(
				request(identifier, input.content.data ?? {}, input.trigger),
			);
			return Promise.resolve(identifier);
		});
	jest
		.mocked(Notifications.cancelScheduledNotificationAsync)
		.mockImplementation((identifier) => {
			scheduled = scheduled.filter((item) => item.identifier !== identifier);
			return Promise.resolve();
		});
	remove(STORAGE_KEYS.sudokuReminder);
	remove(STORAGE_KEYS.sudokuReminderDue);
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

	it("keeps the old choice, and says so, when the phone cannot store it", () => {
		writeSudokuReminder(at(8));
		const write = jest.spyOn(LocalStore, "writeJson").mockReturnValue(false);
		try {
			expect(writeSudokuReminder({ ...at(8), on: false })).toBe(false);
			expect(readSudokuReminder().on).toBe(true);
			expect(readSudokuReminderStatus().failed).toBe(true);
			resetSudokuReminderCache();
			expect(readSudokuReminder().on).toBe(true);
		} finally {
			write.mockRestore();
		}
	});

	it("reads a damaged value as off", () => {
		writeText(STORAGE_KEYS.sudokuReminder, '{"on":true,"hour":25,"minute":0}');
		expect(readSudokuReminder().on).toBe(false);
		expect(readText(STORAGE_KEYS.sudokuReminder)).not.toBeNull();
	});
});

describe.each(["ios", "android"] as const)("syncSudokuReminder on %s", (os) => {
	let restore: () => void;
	beforeEach(() => {
		restore = on(os);
		jest.useFakeTimers({ now: new Date(2027, 2, 10, 9, 0) });
	});
	afterEach(() => {
		jest.useRealTimers();
		restore();
	});

	const dates = () =>
		scheduled.map((item) => (item.trigger as unknown as { date: Date }).date);
	const stamp = (hour: number, minute = 0) => ({
		hour,
		minute,
		zone: currentTimeZone(),
		title: TEXT.title,
		body: TEXT.body,
	});

	it("schedules one dated reminder a day that opens today's daily, from the next one on, and none that repeats", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
			identifier: `${SUDOKU_REMINDER_ID}-2027-03-11`,
			content: {
				title: TEXT.title,
				body: TEXT.body,
				data: { kind: "sudokuReminder", reminder: stamp(8) },
			},
			trigger: {
				type: "date",
				date: new Date(2027, 2, 11, 8, 0),
				channelId: "sudoku-reminder",
			},
		});
		expect(scheduled).toHaveLength(REMINDER_DAYS);
		expect(REMINDER_DAYS).toBeLessThanOrEqual(64);
		for (const item of scheduled) {
			expect(item.trigger).toMatchObject({ type: "date" });
			expect(isSudokuReminder(item.content.data)).toBe(true);
		}
		// 08:00 has passed today, so the first is tomorrow's.
		expect(dates()[0]).toEqual(new Date(2027, 2, 11, 8, 0));
		const days = dates().map((date) => date.toDateString());
		expect(new Set(days).size).toBe(REMINDER_DAYS);
		expect(dates().every((date) => date.getHours() === 8)).toBe(true);
	});

	it("starts today when the time is still to come", async () => {
		await syncSudokuReminder(at(21), true, TEXT);
		expect(dates()[0]).toEqual(new Date(2027, 2, 10, 21, 0));
	});

	it("keeps local time across a daylight saving change", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		// Every day at 08:00 on the wall clock, however long the day was.
		for (const date of dates()) {
			expect(date.getHours()).toBe(8);
			expect(date.getMinutes()).toBe(0);
		}
		// One a day, without a gap, across the March and spring changes.
		for (let i = 1; i < dates().length; i++) {
			const gap =
				(dates()[i]?.getTime() ?? 0) - (dates()[i - 1]?.getTime() ?? 0);
			expect(Math.abs(gap - 24 * 60 * 60 * 1000)).toBeLessThanOrEqual(
				60 * 60 * 1000,
			);
		}
	});

	it("leaves matching reminders alone on the next launch", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		jest.clearAllMocks();
		await syncSudokuReminder(at(8), true, TEXT);
		expect(
			Notifications.cancelScheduledNotificationAsync,
		).not.toHaveBeenCalled();
		expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
	});

	it("tops up a day later, keeping the ones already there", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		jest.setSystemTime(new Date(2027, 2, 11, 9, 0));
		// The 11th fired and left the schedule.
		scheduled = scheduled.slice(1);
		jest.clearAllMocks();
		await syncSudokuReminder(at(8), true, TEXT);
		expect(
			Notifications.cancelScheduledNotificationAsync,
		).not.toHaveBeenCalled();
		expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
		expect(scheduled).toHaveLength(REMINDER_DAYS);
		expect(dates().at(-1)).toEqual(new Date(2027, 2, 11 + REMINDER_DAYS, 8, 0));
	});

	it("moves to a new time with one reminder a day left", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		await syncSudokuReminder(at(21), true, TEXT);
		expect(scheduled).toHaveLength(REMINDER_DAYS);
		expect(dates()[0]).toEqual(new Date(2027, 2, 10, 21, 0));
		for (const item of scheduled)
			expect(item.content.data).toMatchObject({ reminder: { hour: 21 } });
	});

	it("gives no second reminder the day the player picks a later time after today's went off", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		// The 11th's 08:00 went off; at 09:00 the player picks 21:00.
		jest.setSystemTime(new Date(2027, 2, 11, 9, 0));
		scheduled = scheduled.slice(1);
		await syncSudokuReminder(at(21), true, TEXT);
		expect(dates()[0]).toEqual(new Date(2027, 2, 12, 21, 0));
		expect(scheduled).toHaveLength(REMINDER_DAYS);
		// And again on the next launch.
		await syncSudokuReminder(at(21), true, TEXT);
		expect(dates()[0]).toEqual(new Date(2027, 2, 12, 21, 0));
	});

	it("schedules again in a new time zone, and in a new language, without a second that day", async () => {
		await syncSudokuReminder(at(21), true, TEXT);
		// Today's went off at 21:00 in Tokyo; the phone has landed here since.
		jest.setSystemTime(new Date(2027, 2, 10, 21, 30));
		scheduled = scheduled.slice(1);
		for (const item of scheduled)
			(item.content.data as { reminder: { zone: string } }).reminder.zone =
				"Asia/Tokyo";
		await syncSudokuReminder(at(22), true, TEXT);
		expect(dates()[0]).toEqual(new Date(2027, 2, 11, 22, 0));
		for (const item of scheduled)
			expect(item.content.data).toMatchObject({
				reminder: { zone: currentTimeZone() },
			});
		await syncSudokuReminder(at(22), true, {
			...TEXT,
			title: "Dagelijkse Sudoku",
		});
		expect(scheduled).toHaveLength(REMINDER_DAYS);
		for (const item of scheduled)
			expect(item.content.data).toMatchObject({
				reminder: { title: "Dagelijkse Sudoku" },
			});
	});

	it("replaces the repeating reminder from before, without a second today", async () => {
		// It went off at 08:00 today; at 09:00 the player picks 21:00.
		scheduled = [
			request(
				SUDOKU_REMINDER_ID,
				{ kind: "sudokuReminder", reminder: stamp(8) },
				{ type: "daily", hour: 8, minute: 0 },
			),
		];
		await syncSudokuReminder(at(21), true, TEXT);
		expect(scheduled.map((item) => item.identifier)).not.toContain(
			SUDOKU_REMINDER_ID,
		);
		expect(dates()[0]).toEqual(new Date(2027, 2, 11, 21, 0));
		expect(scheduled).toHaveLength(REMINDER_DAYS);
		// And again on the next launch, once it is gone.
		await syncSudokuReminder(at(22), true, TEXT);
		expect(dates()[0]).toEqual(new Date(2027, 2, 11, 22, 0));
		resetSudokuReminderCache();
		await syncSudokuReminder(at(22), true, TEXT);
		expect(dates()[0]).toEqual(new Date(2027, 2, 11, 22, 0));
	});

	it("clears a stray reminder", async () => {
		scheduled = [request("old-id", { kind: "sudokuReminder" })];
		await syncSudokuReminder(at(8), true, TEXT);
		expect(scheduled.map((item) => item.identifier)).not.toContain("old-id");
		expect(scheduled).toHaveLength(REMINDER_DAYS);
	});

	it("cancels it when turned off or not allowed, and nothing else", async () => {
		const other = request(`${SUDOKU_REMINDER_ID}-other`, {
			target: { kind: "friends" },
		});
		scheduled = [other];
		await syncSudokuReminder(at(8), true, TEXT);
		await syncSudokuReminder({ ...at(8), on: false }, true, TEXT);
		expect(scheduled).toEqual([other]);
		await syncSudokuReminder(at(8), true, TEXT);
		await syncSudokuReminder(at(8), false, TEXT);
		expect(scheduled).toEqual([other]);
	});

	it("runs one sync at a time, so quick changes leave one reminder a day", async () => {
		await Promise.all([
			syncSudokuReminder(at(7), true, TEXT),
			syncSudokuReminder(at(8), true, TEXT),
			syncSudokuReminder(at(10), true, TEXT),
		]);
		expect(scheduled).toHaveLength(REMINDER_DAYS);
		for (const item of scheduled)
			expect(item.content.data).toMatchObject({ reminder: { hour: 10 } });
	});

	it.each([
		["listing", Notifications.getAllScheduledNotificationsAsync],
		["cancelling", Notifications.cancelScheduledNotificationAsync],
		["scheduling", Notifications.scheduleNotificationAsync],
	] as const)(
		"never throws when %s fails, shows it, and recovers on the next sync",
		async (_, call) => {
			await syncSudokuReminder(at(8), true, TEXT);
			jest.mocked(call).mockRejectedValueOnce(new Error("no"));
			await expect(syncSudokuReminder(at(21), true, TEXT)).resolves.toBe(false);
			expect(readSudokuReminderStatus().failed).toBe(true);
			await expect(syncSudokuReminder(at(21), true, TEXT)).resolves.toBe(true);
			expect(readSudokuReminderStatus().failed).toBe(false);
			expect(scheduled).toHaveLength(REMINDER_DAYS);
			for (const item of scheduled)
				expect(item.content.data).toMatchObject({ reminder: { hour: 21 } });
		},
	);

	it("fails, and adds no second reminder, when the record of what went off cannot be saved", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		// Tomorrow's 08:00 went off; at 09:00 the player picks 10:00, and the
		// phone will not store the record.
		jest.setSystemTime(new Date(2027, 2, 11, 9, 0));
		scheduled = scheduled.filter(
			(item) => item.identifier !== `${SUDOKU_REMINDER_ID}-2027-03-11`,
		);
		const write = jest.spyOn(LocalStore, "writeJson").mockReturnValue(false);
		try {
			await expect(syncSudokuReminder(at(10), true, TEXT)).resolves.toBe(false);
			expect(readSudokuReminderStatus().failed).toBe(true);
		} finally {
			write.mockRestore();
		}
		await expect(syncSudokuReminder(at(10), true, TEXT)).resolves.toBe(true);
		expect(dates()[0]).toEqual(new Date(2027, 2, 12, 10, 0));
	});

	it("forgets a cancelled reminder at once, so a failed cancel later doesn't spend its day", async () => {
		await syncSudokuReminder(at(21), true, TEXT);
		// Today's 21:00 cancels; tomorrow's refuses.
		jest
			.mocked(Notifications.cancelScheduledNotificationAsync)
			.mockImplementationOnce((identifier) => {
				scheduled = scheduled.filter((item) => item.identifier !== identifier);
				return Promise.resolve();
			})
			.mockRejectedValueOnce(new Error("no"));
		await expect(syncSudokuReminder(at(22), true, TEXT)).resolves.toBe(false);
		jest.setSystemTime(new Date(2027, 2, 10, 21, 30));
		await syncSudokuReminder(at(22), true, TEXT);
		expect(dates()[0]).toEqual(new Date(2027, 2, 10, 22, 0));
	});

	it("drops a reminder that failed to set, so the retry sets it again", async () => {
		jest
			.mocked(Notifications.scheduleNotificationAsync)
			.mockRejectedValueOnce(new Error("alarm"));
		await expect(syncSudokuReminder(at(8), true, TEXT)).resolves.toBe(false);
		expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
			`${SUDOKU_REMINDER_ID}-2027-03-11`,
		);
		await syncSudokuReminder(at(8), true, TEXT);
		expect(scheduled).toHaveLength(REMINDER_DAYS);
	});

	it("replaces a reminder that failed to set and to cancel", async () => {
		jest
			.mocked(Notifications.scheduleNotificationAsync)
			.mockImplementationOnce((input) => {
				// Stored, then the alarm fails.
				scheduled.push(
					request(
						input.identifier ?? "x",
						input.content.data ?? {},
						input.trigger,
					),
				);
				return Promise.reject(new Error("alarm"));
			});
		jest
			.mocked(Notifications.cancelScheduledNotificationAsync)
			.mockRejectedValueOnce(new Error("no"));
		await syncSudokuReminder(at(8), true, TEXT);
		jest.clearAllMocks();
		await syncSudokuReminder(at(8), true, TEXT);
		expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
			`${SUDOKU_REMINDER_ID}-2027-03-11`,
		);
		expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
			expect.objectContaining({
				identifier: `${SUDOKU_REMINDER_ID}-2027-03-11`,
			}),
		);
		expect(scheduled).toHaveLength(REMINDER_DAYS);
	});
});

describe("syncSudokuReminder on Android", () => {
	let restore: () => void;
	beforeEach(() => {
		restore = on("android");
		jest.useFakeTimers({ now: new Date(2027, 2, 10, 9, 0) });
	});
	afterEach(() => {
		jest.useRealTimers();
		restore();
	});

	const dates = () =>
		scheduled.map((item) => (item.trigger as unknown as { date: Date }).date);

	it("gives it its own channel", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
			"sudoku-reminder",
			{
				name: TEXT.channel,
				importance: Notifications.AndroidImportance.DEFAULT,
			},
		);
	});

	it("reads off, without touching the choice, when its channel is silenced", async () => {
		jest
			.mocked(Notifications.getNotificationChannelAsync)
			.mockResolvedValueOnce({
				importance: Notifications.AndroidImportance.NONE,
			} as never);
		await syncSudokuReminder(at(8), true, TEXT);
		expect(readSudokuReminderStatus().blocked).toBe(true);
		await syncSudokuReminder(at(8), true, TEXT);
		expect(readSudokuReminderStatus().blocked).toBe(false);
	});

	it("keeps a reminder Android holds back a little, and adds none that day", async () => {
		await syncSudokuReminder(at(8), true, TEXT);
		// 08:02: tomorrow's 08:00 has not gone off yet when the app opens.
		jest.setSystemTime(new Date(2027, 2, 11, 8, 2));
		jest.clearAllMocks();
		await syncSudokuReminder(at(8), true, TEXT);
		expect(
			Notifications.cancelScheduledNotificationAsync,
		).not.toHaveBeenCalled();
		expect(scheduled.map((item) => item.identifier)).toContain(
			`${SUDOKU_REMINDER_ID}-2027-03-11`,
		);
		expect(
			dates().filter((date) => date.getDate() === 11 && date.getMonth() === 2),
		).toHaveLength(1);
	});
});
