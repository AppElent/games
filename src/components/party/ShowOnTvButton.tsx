import { fmt } from "@arcadeclub/core/i18n/format";
import { siteAddress } from "@arcadeclub/core/reactions";
import { formatJoinCode } from "@arcadeclub/core/sessions";
import { Tv } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useMessages } from "#/lib/i18n";
import { useSiteOrigin } from "#/lib/site-origin";

/**
 * "TV" beside a party room's Share and QR: a dialog with the /tv address and
 * the room code. Nothing to pair; the TV types the code.
 */
export function ShowOnTvButton({
	joinCode,
	className,
	music = false,
}: {
	joinCode?: string;
	/** The button's look, so it matches its neighbours in each room. */
	className: string;
	/** Music Timeline: say the music keeps playing on the host's phone. */
	music?: boolean;
}) {
	const copy = useMessages().party.showOnTv;
	const [open, setOpen] = useState(false);
	if (!joinCode) return null;
	return (
		<>
			<button
				type="button"
				aria-label={copy.buttonLabel}
				aria-haspopup="dialog"
				onClick={() => setOpen(true)}
				className={className}
			>
				<Tv aria-hidden="true" className="h-4 w-4" />
				{copy.button}
			</button>
			{open ? (
				<ShowOnTvDialog
					code={formatJoinCode(joinCode)}
					music={music}
					onClose={() => setOpen(false)}
				/>
			) : null}
		</>
	);
}

function ShowOnTvDialog({
	code,
	music,
	onClose,
}: {
	code: string;
	music: boolean;
	onClose: () => void;
}) {
	const copy = useMessages().party.showOnTv;
	const tvAddress = siteAddress(useSiteOrigin(), "/tv");
	const id = useId();
	const done = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		const opener =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		done.current?.focus();
		return () => opener?.focus();
	}, []);
	return (
		<div className="fixed inset-0 z-40 flex items-center justify-center bg-[rgba(2,6,23,0.7)] p-4 backdrop-blur-sm">
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby={`${id}-title`}
				aria-describedby={`${id}-body`}
				onKeyDown={(event) => {
					// One focusable control: Tab stays on it, Escape closes.
					if (event.key === "Escape") onClose();
					if (event.key === "Tab") event.preventDefault();
				}}
				className="w-full max-w-sm rounded-3xl border border-[var(--club-line)] bg-[var(--club-surface)] p-5 text-[var(--club-text)]"
			>
				<h2 id={`${id}-title`} className="club-title text-xl font-bold">
					{copy.title}
				</h2>
				<p id={`${id}-body`} className="mt-2 text-[var(--club-muted)]">
					{copy.body}
				</p>
				<p className="mt-4 font-semibold">
					{fmt(copy.instruction, { address: tvAddress, code })}
				</p>
				<dl className="mt-4 grid gap-3 rounded-2xl bg-[var(--club-panel-strong)] p-4">
					<div>
						<dt className="club-field-label">{copy.address}</dt>
						<dd className="mt-1 text-lg font-bold">{tvAddress}</dd>
					</div>
					<div>
						<dt className="club-field-label">{copy.code}</dt>
						<dd className="club-title mt-1 text-3xl font-bold tracking-[6px] tabular-nums">
							{code}
						</dd>
					</div>
				</dl>
				{music ? (
					<p className="mt-3 text-sm text-[var(--club-muted)]">
						{copy.musicNote}
					</p>
				) : null}
				<button
					ref={done}
					type="button"
					onClick={onClose}
					className="mt-5 inline-flex min-h-[52px] w-full items-center justify-center rounded-full bg-[var(--club-cyan)] font-extrabold text-[var(--club-on-accent)]"
				>
					{copy.done}
				</button>
			</div>
		</div>
	);
}
