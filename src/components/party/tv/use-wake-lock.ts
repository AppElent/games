import { useEffect, useState } from "react";

type WakeLockSentinel = { release: () => Promise<void> };
type WakeLockApi = { request: (type: "screen") => Promise<WakeLockSentinel> };

/**
 * Keeps the TV's screen on while it shows a room (Screen Wake Lock). The
 * browser drops the lock when the tab is hidden, so it asks again whenever the
 * tab is visible again. Returns true when the browser has no lock or refused
 * it, so the screen can say it may dim.
 */
export function useWakeLock() {
	const [refused, setRefused] = useState(false);
	useEffect(() => {
		const wakeLock = (navigator as Navigator & { wakeLock?: WakeLockApi })
			.wakeLock;
		if (!wakeLock) {
			setRefused(true);
			return;
		}
		let active = true;
		let sentinel: WakeLockSentinel | undefined;
		const request = async () => {
			try {
				const next = await wakeLock.request("screen");
				if (!active) {
					void next.release().catch(() => {});
					return;
				}
				sentinel = next;
				setRefused(false);
			} catch {
				// Refused (battery saver, a hidden tab, a policy): the screen may dim.
				if (active) setRefused(true);
			}
		};
		const onVisibility = () => {
			if (document.visibilityState === "visible") void request();
		};
		void request();
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			active = false;
			document.removeEventListener("visibilitychange", onVisibility);
			void sentinel?.release().catch(() => {});
		};
	}, []);
	return refused;
}
