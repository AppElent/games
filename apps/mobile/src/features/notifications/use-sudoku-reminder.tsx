/**
 * The daily Sudoku reminder on screen (Profile → Notifications) and in the
 * background (`SudokuReminderSync`, mounted once in the root layout). See
 * `sudoku-reminder` for the rules.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useI18n } from "../../i18n";
import { reportError } from "../../observability/report";
import { usePush } from "./push-provider";
import {
	createSudokuReminderChannel,
	onSudokuReminderChange,
	readSudokuReminder,
	readSudokuReminderStatus,
	syncSudokuReminder,
	writeSudokuReminder,
} from "./sudoku-reminder";

function useStoredReminder() {
	return useSyncExternalStore(onSudokuReminderChange, readSudokuReminder);
}

export function useSudokuReminder() {
	const reminder = useStoredReminder();
	const status = useSyncExternalStore(
		onSudokuReminderChange,
		readSudokuReminderStatus,
	);
	const { notifications, ask } = usePush();
	const { t } = useI18n();
	const channel = t.profile.notifications.reminder.label;
	return {
		reminder,
		/**
		 * On as the player sees it: chosen, allowed by the phone, and its
		 * Android channel not silenced.
		 */
		on: reminder.on && notifications === "granted" && !status.blocked,
		/** The choice could not be saved, or the phone would not schedule it. */
		failed: status.failed,
		/** Android's settings silence the reminder's channel. */
		blocked: reminder.on && status.blocked,
		/**
		 * Turning it on asks the phone first; a refusal leaves it off. Resolves
		 * to whether it is on now.
		 */
		setOn: async (on: boolean) => {
			// Android asks only once a channel exists.
			if (on) await createSudokuReminderChannel(channel).catch(reportError);
			const allowed = on ? await ask("settings") : false;
			const saved = writeSudokuReminder({
				...readSudokuReminder(),
				on: on && allowed,
			});
			return saved ? on && allowed : readSudokuReminder().on;
		},
		setTime: (hour: number, minute: number) =>
			writeSudokuReminder({ ...readSudokuReminder(), hour, minute }),
	};
}

/** Draws nothing. Keeps the phone's schedule in step with the choice. */
export function SudokuReminderSync() {
	const reminder = useStoredReminder();
	const { notifications } = usePush();
	const { t } = useI18n();
	const copy = t.profile.notifications.reminder;
	const latest = useRef<() => void>(() => {});

	useEffect(() => {
		// Notifications turned off for the app in the phone's Settings: the
		// reminder reads off, and stays off until the player turns it on again.
		if (notifications === "denied" && reminder.on) {
			writeSudokuReminder({ ...reminder, on: false });
			return;
		}
		if (notifications === null) return;
		const run = () =>
			void syncSudokuReminder(reminder, notifications === "granted", {
				title: copy.title,
				body: copy.body,
				channel: copy.label,
			});
		latest.current = run;
		run();
	}, [reminder, notifications, copy]);

	// Back in the app, perhaps in another time zone.
	useEffect(() => {
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") latest.current();
		});
		return () => subscription.remove();
	}, []);

	return null;
}
