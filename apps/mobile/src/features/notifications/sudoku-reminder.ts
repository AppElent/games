/**
 * The daily Sudoku reminder (APP-2225): one notification a day, at a local
 * time the player picks, scheduled on the phone itself. No server: it works
 * for guests and on phones that cannot receive pushes.
 *
 * The choice lives on this phone (`STORAGE_KEYS.sudokuReminder`); off by
 * default. `syncSudokuReminder` makes what the phone has scheduled match it:
 * exactly one repeating notification under one identifier while it is on and
 * notifications are allowed, none otherwise. It runs on every launch, on
 * coming back to the app and on every change, so a restart, a new time, a
 * new language or a new time zone never leaves a second one behind. It
 * touches only its own notification.
 *
 * The trigger is a daily wall-clock time, so the phone follows daylight
 * saving itself. The scheduled notification records the time zone it was
 * made in, and one made in another zone is made again.
 */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { readJson, STORAGE_KEYS, writeJson } from "../../storage/local-store";

export type SudokuReminder = { on: boolean; hour: number; minute: number };

export const DEFAULT_SUDOKU_REMINDER: SudokuReminder = {
	on: false,
	hour: 8,
	minute: 0,
};

/** The one identifier the reminder is scheduled under. */
export const SUDOKU_REMINDER_ID = "arcade-sudoku-daily-reminder";

/** Android's channel for it, so the player can silence it alone. */
export const SUDOKU_REMINDER_CHANNEL = "sudoku-reminder";

function parse(value: unknown): SudokuReminder | null {
	if (typeof value !== "object" || value === null) return null;
	const { on, hour, minute } = value as Record<string, unknown>;
	if (
		typeof on !== "boolean" ||
		!Number.isInteger(hour) ||
		!Number.isInteger(minute) ||
		(hour as number) < 0 ||
		(hour as number) > 23 ||
		(minute as number) < 0 ||
		(minute as number) > 59
	)
		return null;
	return { on, hour: hour as number, minute: minute as number };
}

let current: SudokuReminder | null = null;
const listeners = new Set<() => void>();

/** The player's choice; the same object until it changes. */
export function readSudokuReminder(): SudokuReminder {
	current ??=
		readJson(STORAGE_KEYS.sudokuReminder, parse) ?? DEFAULT_SUDOKU_REMINDER;
	return current;
}

export function writeSudokuReminder(next: SudokuReminder) {
	current = next;
	writeJson(STORAGE_KEYS.sudokuReminder, next);
	for (const listener of listeners) listener();
}

export function onSudokuReminderChange(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** For tests: forget the value read from storage. */
export function resetSudokuReminderCache() {
	current = null;
}

/** What a scheduled reminder carries, to tell whether it still matches. */
type Stamp = {
	hour: number;
	minute: number;
	zone: string;
	title: string;
	body: string;
};

function stampOf(request: Notifications.NotificationRequest): Stamp | null {
	const data = request.content.data as { reminder?: Stamp } | undefined;
	return data?.reminder ?? null;
}

/** Whether a notification's data is the reminder's, as `scheduleNotificationAsync` got it. */
export function isSudokuReminder(data: unknown) {
	if (typeof data !== "object" || data === null) return false;
	return (data as { kind?: unknown }).kind === "sudokuReminder";
}

function isReminder(request: Notifications.NotificationRequest) {
	return (
		request.identifier === SUDOKU_REMINDER_ID ||
		isSudokuReminder(request.content.data)
	);
}

function sameStamp(a: Stamp | null, b: Stamp) {
	return (
		a !== null &&
		a.hour === b.hour &&
		a.minute === b.minute &&
		a.zone === b.zone &&
		a.title === b.title &&
		a.body === b.body
	);
}

export function currentTimeZone() {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
	} catch {
		return "";
	}
}

export type ReminderText = { title: string; body: string; channel: string };

async function sync(
	reminder: SudokuReminder,
	allowed: boolean,
	text: ReminderText,
) {
	const scheduled = (
		await Notifications.getAllScheduledNotificationsAsync()
	).filter(isReminder);
	const want: Stamp | null =
		reminder.on && allowed
			? {
					hour: reminder.hour,
					minute: reminder.minute,
					zone: currentTimeZone(),
					title: text.title,
					body: text.body,
				}
			: null;
	const [only] = scheduled;
	if (
		want &&
		scheduled.length === 1 &&
		only?.identifier === SUDOKU_REMINDER_ID &&
		sameStamp(stampOf(only), want)
	)
		return;
	for (const request of scheduled)
		await Notifications.cancelScheduledNotificationAsync(request.identifier);
	if (!want) return;
	if (Platform.OS === "android")
		await Notifications.setNotificationChannelAsync(SUDOKU_REMINDER_CHANNEL, {
			name: text.channel,
			importance: Notifications.AndroidImportance.DEFAULT,
		});
	await Notifications.scheduleNotificationAsync({
		identifier: SUDOKU_REMINDER_ID,
		content: {
			title: want.title,
			body: want.body,
			data: { kind: "sudokuReminder", reminder: want },
		},
		trigger: {
			type: Notifications.SchedulableTriggerInputTypes.DAILY,
			hour: want.hour,
			minute: want.minute,
			channelId: SUDOKU_REMINDER_CHANNEL,
		},
	});
}

let queue: Promise<void> = Promise.resolve();

/**
 * Makes the phone's schedule match the choice. One sync runs at a time, so
 * two quick changes never schedule twice. Never throws: a phone that will not
 * schedule tries again on the next launch or return to the app.
 */
export function syncSudokuReminder(
	reminder: SudokuReminder,
	allowed: boolean,
	text: ReminderText,
): Promise<void> {
	queue = queue.then(() => sync(reminder, allowed, text)).catch(() => {});
	return queue;
}
