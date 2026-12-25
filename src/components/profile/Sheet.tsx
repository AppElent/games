/**
 * A modal sheet: from the bottom on a phone, centred when wide. Everything
 * else on the page, the sticky header too, waits behind it; Tab stays inside,
 * Escape closes, and closing hands focus back to what opened it. `initialFocus`
 * gets focus on open, else the sheet's first button.
 */
import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

const STOPS = "button:not(:disabled), input:not(:disabled), a[href]";

export function Sheet({
	labelledBy,
	onClose,
	initialFocus,
	children,
}: {
	labelledBy: string;
	onClose: () => void;
	initialFocus?: RefObject<HTMLElement | null>;
	children: ReactNode;
}) {
	const overlay = useRef<HTMLDivElement>(null);
	const dialog = useRef<HTMLDivElement>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once per opening; initialFocus is a ref
	useEffect(() => {
		const opener =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		(
			initialFocus?.current ?? dialog.current?.querySelector<HTMLElement>(STOPS)
		)?.focus();
		const others = [...document.body.children].filter(
			(element): element is HTMLElement =>
				element instanceof HTMLElement &&
				!element.contains(overlay.current) &&
				!element.inert,
		);
		for (const element of others) element.inert = true;
		return () => {
			for (const element of others) element.inert = false;
			opener?.focus();
		};
	}, []);

	// A portal: the glass cards blur their backdrop, which would make a card the
	// containing block of this fixed overlay and clip it.
	return createPortal(
		<div
			ref={overlay}
			className="fixed inset-0 z-[60] flex items-end justify-center bg-[rgba(2,6,23,0.7)] backdrop-blur-sm sm:items-center sm:p-4"
		>
			<div
				ref={dialog}
				role="dialog"
				aria-modal="true"
				aria-labelledby={labelledBy}
				onKeyDown={(event) => {
					if (event.key === "Escape") onClose();
					if (event.key !== "Tab") return;
					const stops = [
						...event.currentTarget.querySelectorAll<HTMLElement>(STOPS),
					];
					const edge = event.shiftKey ? stops[0] : stops.at(-1);
					if (!edge || document.activeElement !== edge) return;
					event.preventDefault();
					(event.shiftKey ? stops.at(-1) : stops[0])?.focus();
				}}
				className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--club-line)] bg-[var(--club-surface)] p-5 sm:rounded-3xl"
			>
				{children}
			</div>
		</div>,
		document.body,
	);
}
