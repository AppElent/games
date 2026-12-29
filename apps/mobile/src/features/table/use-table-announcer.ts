/**
 * How a card or dice table speaks to VoiceOver and TalkBack: the latest move
 * first, then whose turn it is when that changed. A live region on the turn
 * line only works on Android, and two announcements in a row cut each other
 * off on iOS, so every table speaks through this one queue instead.
 */
import {
	createTableAnnouncer,
	type Schedule,
	type TableAnnouncer,
	type TableNews,
} from "@arcadeclub/core/table-announce";
import { useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";

/** Real timers for the shared announcer. */
const afterMs: Schedule = (run, ms) => {
	const id = setTimeout(run, ms);
	return () => clearTimeout(id);
};

/** Waits for whatever VoiceOver is saying to finish instead of cutting it off. */
export function speakQueued(text: string) {
	if (AccessibilityInfo.announceForAccessibilityWithOptions) {
		AccessibilityInfo.announceForAccessibilityWithOptions(text, {
			queue: true,
		});
	} else {
		AccessibilityInfo.announceForAccessibility(text);
	}
}

/**
 * Reads out each new move and turn change once the table settles. What is on
 * the table when it opens is already on screen and stays quiet.
 */
export function useTableAnnouncer(news: TableNews, turn: string | null) {
	const announcer = useRef<TableAnnouncer | null>(null);
	announcer.current ??= createTableAnnouncer(
		{ news, turn },
		speakQueued,
		afterMs,
	);

	const seq = news?.seq ?? null;
	const text = news?.text ?? null;
	useEffect(() => {
		announcer.current?.update(
			seq === null || text === null ? null : { seq, text },
			turn,
		);
	}, [seq, text, turn]);

	useEffect(() => () => announcer.current?.dispose(), []);
}
