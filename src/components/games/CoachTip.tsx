import type { CoachGame } from "@arcadeclub/core/coach";
import { useState } from "react";
import { resetCoachTips } from "#/lib/games/coach";
import { useMessages } from "#/lib/i18n";

/**
 * A first-game tip, in the page's flow so it never covers the board, the
 * hand or the dice. The live region stays mounted so a screen reader reads
 * each tip as it appears.
 */
export function CoachTip({
	text,
	onDismiss,
	onSkip,
	className = "",
}: {
	text: string | null;
	onDismiss: () => void;
	onSkip: () => void;
	className?: string;
}) {
	const coach = useMessages().common.coach;
	return (
		<div role="status" className={className}>
			{text ? (
				<div className="coach-tip mx-auto flex w-full max-w-xl flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-sky-300/40 bg-sky-950/90 px-3 py-2 text-sm text-sky-50 shadow-lg">
					<p className="min-w-0 flex-1 leading-snug">
						<span className="font-bold text-sky-200">{coach.label}: </span>
						{text}
					</p>
					<div className="flex shrink-0 gap-2">
						<button
							type="button"
							onClick={onSkip}
							className="min-h-9 rounded-lg px-2 text-xs font-semibold text-sky-200 underline-offset-2 hover:underline"
						>
							{coach.skip}
						</button>
						<button
							type="button"
							onClick={onDismiss}
							className="min-h-9 rounded-lg bg-sky-200 px-3 text-xs font-bold text-sky-950"
						>
							{coach.dismiss}
						</button>
					</div>
				</div>
			) : null}
		</div>
	);
}

/** "Show tips again", for the rules sheet of a game the coach covers. */
export function ShowTipsAgain({ game }: { game: CoachGame }) {
	const coach = useMessages().common.coach;
	const [done, setDone] = useState(false);
	return (
		<div className="mt-5 flex flex-wrap items-center gap-3">
			<button
				type="button"
				className="btn-ghost"
				onClick={() => {
					resetCoachTips(game);
					setDone(true);
				}}
			>
				{coach.showAgain}
			</button>
			<span role="status" className="text-sm text-slate-300">
				{done ? coach.shownAgain : ""}
			</span>
		</div>
	);
}
