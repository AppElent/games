/**
 * How a status line reaches VoiceOver. React Native reads
 * `accessibilityLiveRegion` only on Android, so on iOS a changed line stays
 * silent unless it is announced. Two announcements in a row cut each other off
 * on iOS, so every one waits in VoiceOver's queue.
 */
import { useEffect, useRef } from "react";
import { AccessibilityInfo, Platform } from "react-native";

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
 * Reads out a line when it changes. A line shown in a live region is read by
 * Android already, so only iOS is told, never TalkBack twice; pass
 * `liveRegion: false` for a line without one and both platforms hear it. What
 * is on screen when the line first renders stays quiet, unless `onMount` says
 * the line appearing is itself the news (a panel that mounts when it lands).
 */
export function useSpokenChange(
	text: string | null,
	{
		onMount = false,
		liveRegion = true,
	}: { onMount?: boolean; liveRegion?: boolean } = {},
) {
	const shown = useRef(onMount ? null : text);
	useEffect(() => {
		if (text === shown.current) return;
		shown.current = text;
		if (text && (!liveRegion || Platform.OS === "ios")) speakQueued(text);
	}, [text, liveRegion]);
}
