import {
	type ButtonHTMLAttributes,
	type MouseEvent,
	useLayoutEffect,
	useRef,
} from "react";

/** Marks where focus goes when a focused table action disappears, such as the turn status. */
export const FOCUS_HOME = { "data-focus-home": "" } as const;

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> & {
	/** A move is on its way to the server. */
	pending?: boolean;
};

/**
 * A table action that never drops keyboard focus to the page. While pending or
 * unavailable it stays focusable with `aria-disabled`: a focused `disabled`
 * button loses focus in Chromium. When it disappears with focus, because the
 * turn moved on, focus goes to the nearest element marked {@link FOCUS_HOME}.
 */
export function ActionButton({
	pending = false,
	disabled = false,
	onClick,
	...rest
}: Props) {
	const ref = useRef<HTMLButtonElement>(null);
	const off = pending || disabled;

	useLayoutEffect(() => {
		const button = ref.current;
		// Runs before React removes the button, so it can still tell it had focus.
		return () => {
			if (!button || button !== document.activeElement) {
				return;
			}
			const ancestors: HTMLElement[] = [];
			for (let at = button.parentElement; at; at = at.parentElement) {
				ancestors.push(at);
			}
			// Once React has finished: the nearest home that is still there, unless
			// something else (a closing sheet, a new card) already took focus.
			queueMicrotask(() => {
				const active = document.activeElement;
				if (active && active !== document.body) {
					return;
				}
				for (const at of ancestors) {
					const home = at.isConnected
						? at.querySelector<HTMLElement>("[data-focus-home]")
						: null;
					if (home) {
						home.focus();
						return;
					}
				}
			});
		};
	}, []);

	return (
		<button
			{...rest}
			ref={ref}
			type="button"
			aria-disabled={off}
			onClick={(event: MouseEvent<HTMLButtonElement>) => {
				if (off) {
					return;
				}
				onClick?.(event);
			}}
		/>
	);
}
