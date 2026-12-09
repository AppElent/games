import type { DailyStripDay } from "@arcadeclub/core/sudoku-daily-view";
import { Link } from "@tanstack/react-router";
import { Check, Flame } from "lucide-react";
import type { ReactNode } from "react";
import { FullscreenGamePage } from "#/components/games/FullscreenGamePage";
import { useMessages } from "#/lib/i18n";

/** Shared looks of the daily card, the completion and the archive. */
export const CARD =
	"flex flex-col gap-3 rounded-lg border border-slate-600/70 bg-slate-900 p-4";
export const LABEL = "text-[13px] font-bold tracking-wider text-slate-400";
const PRIMARY =
	"inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-cyan-400 px-4 text-[17px] font-bold text-slate-950 no-underline hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60";
export const SECONDARY =
	"club-btn-outline inline-flex min-h-12 items-center justify-center rounded-lg px-4 text-center font-semibold text-white no-underline hover:bg-slate-800";
export const NOTICE =
	"flex items-start gap-2.5 rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-4 py-3 text-white";
export const NOTICE_ACTION =
	"-my-2 -mr-2 flex min-h-11 min-w-11 shrink-0 items-center justify-center self-center rounded-md px-2.5 font-bold text-cyan-300 no-underline hover:text-white";

/** A fill that is a catalog hue at 16%, as the phone's `greenDim`. */
export const GREEN = "bg-emerald-400/15 text-[var(--club-green)]";

export function PrimaryButton({
	onClick,
	disabled,
	children,
}: {
	onClick: () => void;
	disabled?: boolean;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			className={PRIMARY}
		>
			{children}
		</button>
	);
}

/** The last 7 days as dated circles: solved, open, and today ringed. */
export function DailyStrip({ strip }: { strip: DailyStripDay[] }) {
	const { last7 } = useMessages().games.sudoku.daily;
	return (
		<ul aria-label={last7} className="m-0 grid list-none grid-cols-7 gap-1 p-0">
			{strip.map((day) => (
				<li key={day.date} className="flex flex-col items-center gap-1">
					<span className="sr-only">{day.label}</span>
					<span
						aria-hidden="true"
						className={`flex size-9 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${
							day.solved ? GREEN : day.today ? "text-white" : "text-slate-400"
						} ${
							day.today
								? "border-2 border-cyan-400"
								: day.solved
									? ""
									: "border border-slate-600/70"
						}`}
					>
						{day.solved ? (
							<Check className="size-4" strokeWidth={3} />
						) : (
							day.day
						)}
					</span>
					<span
						aria-hidden="true"
						className={`text-xs ${day.today ? "font-bold text-white" : "font-medium text-slate-400"}`}
					>
						{day.letter}
					</span>
				</li>
			))}
		</ul>
	);
}

export function StreakFlame({ className = "size-5" }: { className?: string }) {
	return <Flame className={`${className} shrink-0`} aria-hidden="true" />;
}

/** The completion's and the archive's page, with the way back to Sudoku. */
export function DailyPage({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	const messages = useMessages();
	return (
		<FullscreenGamePage title={title} maxWidthClassName="max-w-xl">
			<Link
				to="/sudoku/new"
				className="inline-flex min-h-11 items-center font-semibold text-cyan-300 no-underline hover:text-white"
			>
				<span aria-hidden="true">‹&nbsp;</span>
				{messages.catalog.sudoku.title}
			</Link>
			<h1 className="club-title mb-4 text-[28px] font-bold text-white">
				{title}
			</h1>
			<div className="flex flex-col gap-4">{children}</div>
		</FullscreenGamePage>
	);
}
