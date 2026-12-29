/**
 * The daily Sudoku reminder (APP-2225): one notification a day, at a local
 * time the player picks, scheduled on the phone itself. No server: it works
 * for guests and on phones that cannot receive pushes.
 *
 * The choice lives on this phone (`STORAGE_KEYS.sudokuReminder`); off by
 * default. `syncSudokuReminder` makes what the phone has scheduled match it,
 * and nothing while it is off or notifications are not allowed. It runs on
 * every launch, on coming back to the app and on every change, so a restart,
 * a new time, a new language or a new time zone never leaves a second one
 * behind. It touches only its own notifications.
 *
 * iOS gets one repeating wall-clock trigger, which follows daylight saving
 * and the phone's time zone by itself. Android's repeating trigger is an
 * absolute alarm that, after a trip west, fires at the old zone's time and
 * then again at the new one's the same day; so Android gets one dated
 * notification per day for the next `ANDROID_DAYS` days instead, topped up on
 * every sync. Each scheduled reminder records the time zone it was made in,
 * and one made in another zone is made again.
 */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { reportError } from "../../observability/report";
import { readJson, STORAGE_KEYS, writeJson } from "../../storage/local-store";

export type SudokuReminder = { on: boolean; hour: number; minute: number };

export const DEFAULT_SUDOKU_REMINDER: SudokuReminder = {
	on: false,
	hour: 8,
	minute: 0,
};

/** iOS's one identifier for it; Android's dated ones start with it. */
export const SUDOKU_REMINDER_ID = "arcade-sudoku-daily-reminder";

/** How many days ahead Android has its reminders scheduled. */
export const ANDROID_DAYS = 14;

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

function notify() {
	for (const listener of listeners) listener();
}

/**
 * Saves the choice. A phone that cannot store it keeps the old one, so a
 * restart never brings back what the player turned off, and says so.
 */
export function writeSudokuReminder(next: SudokuReminder): boolean {
	if (!writeJson(STORAGE_KEYS.sudokuReminder, next)) {
		setStatus({ failed: true });
		return false;
	}
	current = next;
	notify();
	return true;
}

/**
 * How the last change went. `failed`: the choice could not be saved, or the
 * phone would not schedule or cancel the reminder. `blocked`: Android's
 * settings silence the reminder's channel, so it reads off.
 */
export type SudokuReminderStatus = { failed: boolean; blocked: boolean };

let status: SudokuReminderStatus = { failed: false, blocked: false };

export function readSudokuReminderStatus() {
	return status;
}

function setStatus(next: Partial<SudokuReminderStatus>) {
	const merged = { ...status, ...next };
	if (merged.failed === status.failed && merged.blocked === status.blocked)
		return;
	status = merged;
	notify();
}

export function onSudokuReminderChange(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** For tests: forget the value read from storage and the last status. */
export function resetSudokuReminderCache() {
	current = null;
	status = { failed: false, blocked: false };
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
		request.identifier.startsWith(SUDOKU_REMINDER_ID) ||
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

function day(date: Date) {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

type Wanted = {
	identifier: string;
	trigger: Notifications.SchedulableNotificationTriggerInput;
};

/** The notifications the choice asks for, from `now` on. */
function wanted(stamp: Stamp, now: Date): Wanted[] {
	if (Platform.OS !== "android")
		return [
			{
				identifier: SUDOKU_REMINDER_ID,
				trigger: {
					type: Notifications.SchedulableTriggerInputTypes.DAILY,
					hour: stamp.hour,
					minute: stamp.minute,
				},
			},
		];
	const days: Wanted[] = [];
	for (let offset = 0; days.length < ANDROID_DAYS; offset++) {
		const at = new Date(
			now.getFullYear(),
			now.getMonth(),
			now.getDate() + offset,
			stamp.hour,
			stamp.minute,
		);
		if (at <= now) continue;
		days.push({
			identifier: `${SUDOKU_REMINDER_ID}-${day(at)}`,
			trigger: {
				type: Notifications.SchedulableTriggerInputTypes.DATE,
				date: at,
				channelId: SUDOKU_REMINDER_CHANNEL,
			},
		});
	}
	return days;
}

async function sync(
	reminder: SudokuReminder,
	allowed: boolean,
	text: ReminderText,
) {
	const scheduled = (
		await Notifications.getAllScheduledNotificationsAsync()
	).filter(isReminder);
	const stamp: Stamp | null =
		reminder.on && allowed
			? {
					hour: reminder.hour,
					minute: reminder.minute,
					zone: currentTimeZone(),
					title: text.title,
					body: text.body,
				}
			: null;
	const want = stamp ? wanted(stamp, new Date()) : [];
	const ids = new Set(want.map((item) => item.identifier));
	const kept = new Set<string>();
	for (const request of scheduled) {
		if (
			stamp &&
			ids.has(request.identifier) &&
			!kept.has(request.identifier) &&
			sameStamp(stampOf(request), stamp)
		)
			kept.add(request.identifier);
		else
			await Notifications.cancelScheduledNotificationAsync(request.identifier);
	}
	if (!stamp) return { blocked: false };
	await createSudokuReminderChannel(text.channel);
	for (const item of want) {
		if (kept.has(item.identifier)) continue;
		await Notifications.scheduleNotificationAsync({
			identifier: item.identifier,
			content: {
				title: stamp.title,
				body: stamp.body,
				data: { kind: "sudokuReminder", reminder: stamp },
			},
			trigger: item.trigger,
		});
	}
	if (Platform.OS !== "android") return { blocked: false };
	const channel = await Notifications.getNotificationChannelAsync(
		SUDOKU_REMINDER_CHANNEL,
	);
	return {
		blocked: channel?.importance === Notifications.AndroidImportance.NONE,
	};
}

/**
 * Android's channel for the reminder. Android 13 shows its permission sheet
 * only once the app has a channel, so it is made before asking too.
 */
export async function createSudokuReminderChannel(name: string) {
	if (Platform.OS !== "android") return;
	await Notifications.setNotificationChannelAsync(SUDOKU_REMINDER_CHANNEL, {
		name,
		importance: Notifications.AndroidImportance.DEFAULT,
	});
}

let queue: Promise<boolean> = Promise.resolve(true);

/**
 * Makes the phone's schedule match the choice. One sync runs at a time, so
 * two quick changes never schedule twice. Never throws: it resolves to
 * whether it worked, a failure shows as `failed` and is reported, and the
 * next launch or return to the app tries again.
 */
export function syncSudokuReminder(
	reminder: SudokuReminder,
	allowed: boolean,
	text: ReminderText,
): Promise<boolean> {
	queue = queue.then(() =>
		sync(reminder, allowed, text).then(
			({ blocked }) => {
				setStatus({ failed: false, blocked });
				return true;
			},
			(error: unknown) => {
				reportError(error);
				setStatus({ failed: true });
				return false;
			},
		),
	);
	return queue;
}
