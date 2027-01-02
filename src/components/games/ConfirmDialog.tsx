/**
 * A centred yes/no question before something that can't be taken back, with
 * the destructive choice focused first and the error of a failed try under it.
 * Tab stays inside it, and closing hands focus back to what opened it.
 */
import { type ReactNode, useEffect, useId, useRef } from "react";
import { ErrorNotice, SecondaryButton } from "../beat-the-clock/ClockBits";

export function ConfirmDialog({
	title,
	body,
	confirm,
	cancel,
	busy,
	error,
	onConfirm,
	onCancel,
}: {
	title: string;
	body: ReactNode;
	confirm: string;
	cancel: string;
	busy: boolean;
	error: string;
	onConfirm: () => void;
	onCancel: () => void;
}) {
	const id = useId();
	const first = useRef<HTMLButtonElement>(null);
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const opener =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		first.current?.focus();
		return () => opener?.focus();
	}, []);
	// Both buttons disable while it works; the dialog keeps focus meanwhile, so
	// Escape and Tab still land here and not on a menu behind it.
	// When it's done, focus goes back to the first choice so Tab still cycles.
	useEffect(() => {
		if (busy) box.current?.focus();
		else if (document.activeElement === box.current) first.current?.focus();
	}, [busy]);
	return (
		<div className="fixed inset-0 z-40 flex items-center justify-center bg-[rgba(2,6,23,0.7)] p-4 backdrop-blur-sm">
			<div
				ref={box}
				tabIndex={-1}
				role="alertdialog"
				aria-modal="true"
				aria-labelledby={`${id}-title`}
				aria-describedby={`${id}-body`}
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						// Only this dialog answers Escape, not a menu it opened from.
						event.stopPropagation();
						if (!busy) onCancel();
					}
					if (event.key !== "Tab") return;
					const buttons = [
						...event.currentTarget.querySelectorAll<HTMLButtonElement>(
							"button:not(:disabled)",
						),
					];
					const edge = event.shiftKey ? buttons[0] : buttons.at(-1);
					if (!edge) {
						event.preventDefault();
						return;
					}
					if (document.activeElement !== edge) return;
					event.preventDefault();
					(event.shiftKey ? buttons.at(-1) : buttons[0])?.focus();
				}}
				className="w-full max-w-sm rounded-3xl border border-[var(--club-line)] bg-[var(--club-surface)] p-5"
			>
				<h2
					id={`${id}-title`}
					className="club-title text-xl font-bold text-[var(--club-text)]"
				>
					{title}
				</h2>
				<p id={`${id}-body`} className="mt-2 text-[var(--club-muted)]">
					{body}
				</p>
				<div className="mt-5 flex flex-col gap-2">
					<ErrorNotice message={error} />
					<button
						ref={first}
						type="button"
						disabled={busy}
						onClick={onConfirm}
						className="inline-flex min-h-[52px] items-center justify-center rounded-full bg-[var(--club-danger)] font-extrabold text-[var(--club-on-danger)] disabled:opacity-45"
					>
						{confirm}
					</button>
					<SecondaryButton disabled={busy} onClick={onCancel}>
						{cancel}
					</SecondaryButton>
				</div>
			</div>
		</div>
	);
}
