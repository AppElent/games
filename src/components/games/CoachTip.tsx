import type { CoachGame } from "@arcadeclub/core/coach";
import { useState } from "react";
import { Toast } from "#/components/games/Toast";
import { resetCoachTips } from "#/lib/games/coach";
import { useMessages } from "#/lib/i18n";

/**
 * A first-game tip, shown as the tables' info toast. It sits in the page's
 * flow, not floating, so it never covers the board, the hand or the dice.
 * The live region stays mounted so a screen reader reads each tip as it
 * appears.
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
				<Toast
					tone="info"
					className="mx-auto w-full max-w-xl"
					actions={
						<>
							<button
								type="button"
								onClick={onSkip}
								className="min-h-11 rounded-lg px-2 text-xs font-semibold text-sky-200 underline-offset-2 hover:underline"
							>
								{coach.skip}
							</button>
							<button
								type="button"
								onClick={onDismiss}
								className="min-h-11 rounded-lg bg-sky-200 px-3 text-xs font-bold text-sky-950"
							>
								{coach.dismiss}
							</button>
						</>
					}
				>
					<span className="font-bold text-sky-200">{coach.label}: </span>
					{text}
				</Toast>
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
