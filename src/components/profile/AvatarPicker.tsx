/**
 * The avatar picker: a colour row, then the 24 avatars. Picking only
 * previews; Save writes both, and stays disabled until something changed. A
 * failed save keeps the dialog open with its error. Cancel works while a save
 * waits, offline too: the save still lands, but no longer closes anything.
 * Tab stays inside it, and closing hands focus back to what opened it.
 */
import {
	AVATAR_MOTIFS,
	type AvatarMotif,
	HUE_FILL,
	PLAYER_HUES,
	type PlayerHue,
	resolveAvatar,
} from "@arcadeclub/core/avatars";
import { useMutation } from "convex/react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useErrorMessage } from "#/lib/games/errors";
import { useAccountId } from "#/lib/games/use-host-session";
import { useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import { ErrorNotice } from "../beat-the-clock/ClockBits";
import { Avatar } from "./Avatar";

export function AvatarPicker({
	name,
	avatar,
	hue,
	guestId,
	onClose,
}: {
	name: string;
	avatar: AvatarMotif | null;
	hue: PlayerHue | null;
	/** This browser's guest id, which keeps a guest's pick. */
	guestId: string | undefined;
	onClose: () => void;
}) {
	const me = useMessages().profile.me;
	const errorMessage = useErrorMessage();
	const id = useId();
	const save = useMutation(api.profile.save);
	const accountId = useAccountId();
	const start = resolveAvatar(name, { avatar, hue });
	const [pickedHue, setPickedHue] = useState<PlayerHue>(start.hue);
	const [pickedMotif, setPickedMotif] = useState<AvatarMotif | null>(
		start.motif,
	);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const cancel = useRef<HTMLButtonElement>(null);
	const overlay = useRef<HTMLDivElement>(null);
	const open = useRef(true);
	const changed = pickedHue !== hue || pickedMotif !== avatar;
	const canSave = changed && pickedMotif !== null && !busy;

	useEffect(() => {
		// Set here, not only at first render: Strict Mode runs the cleanup and
		// this setup once more on mount.
		open.current = true;
		const opener =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		cancel.current?.focus();
		// Everything else on the page, the sticky header too, waits behind it.
		const others = [...document.body.children].filter(
			(element): element is HTMLElement =>
				element instanceof HTMLElement &&
				!element.contains(overlay.current) &&
				!element.inert,
		);
		for (const element of others) element.inert = true;
		return () => {
			open.current = false;
			for (const element of others) element.inert = false;
			opener?.focus();
		};
	}, []);

	async function submit() {
		if (!pickedMotif) return;
		setBusy(true);
		setError("");
		try {
			await save({
				avatar: pickedMotif,
				hue: pickedHue,
				...(accountId ? { expectedSubject: accountId } : { guestId }),
			});
			if (open.current) onClose();
		} catch (caught) {
			if (!open.current) return;
			setError(errorMessage(caught, me.picker.failed));
			setBusy(false);
		}
	}

	// A portal: the glass cards blur their backdrop, which would make a card the
	// containing block of this fixed overlay and clip it.
	return createPortal(
		<div
			ref={overlay}
			className="fixed inset-0 z-[60] flex items-end justify-center bg-[rgba(2,6,23,0.7)] backdrop-blur-sm sm:items-center sm:p-4"
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby={`${id}-title`}
				onKeyDown={(event) => {
					if (event.key === "Escape") onClose();
					if (event.key !== "Tab") return;
					const stops = [
						...event.currentTarget.querySelectorAll<HTMLElement>(
							"button:not(:disabled)",
						),
					];
					const edge = event.shiftKey ? stops[0] : stops.at(-1);
					if (!edge || document.activeElement !== edge) return;
					event.preventDefault();
					(event.shiftKey ? stops.at(-1) : stops[0])?.focus();
				}}
				className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--club-line)] bg-[var(--club-surface)] p-5 sm:rounded-3xl"
			>
				<div className="flex items-center justify-between gap-3">
					<button
						ref={cancel}
						type="button"
						onClick={onClose}
						className="min-h-11 rounded-full px-3 font-bold text-[var(--club-muted)] hover:text-[var(--club-text)] disabled:opacity-45"
					>
						{me.picker.cancel}
					</button>
					<h2
						id={`${id}-title`}
						className="club-title text-lg font-bold text-[var(--club-text)]"
					>
						{me.picker.title}
					</h2>
					<button
						type="button"
						disabled={!canSave}
						onClick={submit}
						className="min-h-11 rounded-full bg-[var(--club-cyan)] px-4 font-extrabold text-[var(--club-on-accent)] disabled:opacity-45"
					>
						{busy ? me.picker.saving : me.picker.save}
					</button>
				</div>

				<div className="mt-5 flex flex-col items-center gap-2">
					<Avatar name={name} avatar={pickedMotif} hue={pickedHue} size={96} />
					<p className="font-bold text-[var(--club-text)]">{name}</p>
				</div>

				<div className="mt-4">
					<ErrorNotice message={error} />
				</div>

				<fieldset className="mt-4">
					<legend className="club-panel-heading mb-2">
						{me.picker.colour}
					</legend>
					<div className="flex flex-wrap gap-3">
						{PLAYER_HUES.map((option) => (
							<button
								key={option}
								type="button"
								aria-pressed={option === pickedHue}
								aria-label={me.hues[option]}
								disabled={busy}
								onClick={() => setPickedHue(option)}
								className="h-11 w-11 rounded-full ring-offset-2 ring-offset-[var(--club-surface)] aria-pressed:ring-4 aria-pressed:ring-[var(--club-text)]"
								style={{ background: HUE_FILL[option] }}
							/>
						))}
					</div>
				</fieldset>

				<fieldset className="mt-5">
					<legend className="club-panel-heading mb-2">
						{me.picker.avatar}
					</legend>
					<div className="grid grid-cols-6 gap-2">
						{AVATAR_MOTIFS.map((motif) => (
							<button
								key={motif}
								type="button"
								aria-pressed={motif === pickedMotif}
								aria-label={me.motifs[motif]}
								disabled={busy}
								onClick={() => setPickedMotif(motif)}
								className="flex aspect-square items-center justify-center rounded-full ring-offset-2 ring-offset-[var(--club-surface)] aria-pressed:ring-4 aria-pressed:ring-[var(--club-text)]"
							>
								<Avatar
									name={name}
									avatar={motif}
									hue={pickedHue}
									size={48}
									className="h-full w-full"
								/>
							</button>
						))}
					</div>
				</fieldset>
			</div>
		</div>,
		document.body,
	);
}
