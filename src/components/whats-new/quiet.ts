/**
 * Waits for a quiet page before the what's-new notice takes focus: no field
 * focused, no button held, and no typing, focus change or press for IDLE_MS.
 * Long enough for a Join press, from the room code through the click and the
 * navigation, to finish first.
 */
export const IDLE_MS = 800;

/** Someone is typing, such as a room code on the home page. */
function editing(): boolean {
	const el = document.activeElement;
	return (
		el instanceof HTMLElement &&
		(el.isContentEditable ||
			el.tagName === "INPUT" ||
			el.tagName === "TEXTAREA" ||
			el.tagName === "SELECT")
	);
}

const ACTIVITY = ["focusin", "focusout", "keydown"] as const;
const PRESS_END = ["pointerup", "pointercancel"] as const;

/**
 * Starts watching now, so a press that began before the feed arrived counts.
 * `quiet()` resolves true once the page is quiet, false when `signal` aborts;
 * aborting also removes every listener.
 */
export function watchQuiet(signal: AbortSignal): { quiet(): Promise<boolean> } {
	// Pointers held down, so a second finger's release does not end the first's press.
	const pressed = new Set<number>();
	let calm = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let wake: ((quiet: boolean) => void) | null = null;

	const check = () => {
		if (pressed.size > 0 || editing()) return;
		calm = true;
		wake?.(true);
	};
	const restart = () => {
		calm = false;
		clearTimeout(timer);
		timer = setTimeout(check, IDLE_MS);
	};
	const pressStart = (event: Event) => {
		pressed.add((event as PointerEvent).pointerId ?? 0);
		restart();
	};
	const pressEnd = (event: Event) => {
		pressed.delete((event as PointerEvent).pointerId ?? 0);
		restart();
	};
	// The window lost focus: no press outlives that.
	const blur = () => {
		pressed.clear();
		restart();
	};
	const stop = () => {
		clearTimeout(timer);
		for (const type of ACTIVITY)
			document.removeEventListener(type, restart, true);
		for (const type of PRESS_END)
			document.removeEventListener(type, pressEnd, true);
		document.removeEventListener("pointerdown", pressStart, true);
		window.removeEventListener("blur", blur);
		wake?.(false);
	};

	if (!signal.aborted) {
		for (const type of ACTIVITY) document.addEventListener(type, restart, true);
		for (const type of PRESS_END)
			document.addEventListener(type, pressEnd, true);
		document.addEventListener("pointerdown", pressStart, true);
		window.addEventListener("blur", blur);
		signal.addEventListener("abort", stop, { once: true });
		restart();
	}

	return {
		quiet: () =>
			new Promise<boolean>((resolve) => {
				if (signal.aborted) return resolve(false);
				if (calm && pressed.size === 0 && !editing()) return resolve(true);
				wake = (quiet) => {
					wake = null;
					if (quiet) stop();
					resolve(quiet);
				};
			}),
	};
}
