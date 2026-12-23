import { SUDOKU_VARIANTS } from "@arcadeclub/core/sudoku";
import type { ReactNode } from "react";
import { useMessages } from "#/lib/i18n";

function Section({
	heading,
	children,
}: {
	heading: string;
	children: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-2">
			<h3 className="club-kicker">{heading}</h3>
			{children}
		</section>
	);
}

/**
 * How to play on the new-puzzle page: the goal, a move, how a puzzle ends and
 * each game type, folded away until asked for.
 */
export function SudokuHowToPlay() {
	const messages = useMessages();
	const sudoku = messages.games.sudoku;
	const r = sudoku.rules;
	return (
		<details className="group mb-6 max-w-3xl rounded-lg border border-slate-700/70 bg-slate-800/40">
			<summary className="flex min-h-11 cursor-pointer items-center px-4 py-2 font-bold text-white">
				{messages.common.home.rules}
			</summary>
			<div className="flex flex-col gap-5 px-4 pt-1 pb-4 text-sm leading-snug text-slate-300">
				<Section heading={r.goalHeading}>
					<p>{r.goal}</p>
				</Section>
				<Section heading={r.turnHeading}>
					<ol className="flex list-decimal flex-col gap-1.5 pl-5">
						{[r.turn.select, r.turn.place, r.turn.notes, r.turn.fix].map(
							(step) => (
								<li key={step}>{step}</li>
							),
						)}
					</ol>
				</Section>
				<Section heading={r.endHeading}>
					<ul className="flex flex-col gap-1.5">
						{[r.end.solved, r.end.pause, r.end.hint, r.end.saved].map(
							(line) => (
								<li key={line}>{line}</li>
							),
						)}
					</ul>
				</Section>
				<Section heading={r.variantsHeading}>
					<dl className="flex flex-col gap-2">
						{SUDOKU_VARIANTS.map((variant) => (
							<div key={variant}>
								<dt className="font-bold text-white">
									{sudoku.variant[variant]}
								</dt>
								<dd>{r.variants[variant]}</dd>
							</div>
						))}
					</dl>
				</Section>
			</div>
		</details>
	);
}
