import { seatName } from "@arcadeclub/core/cards/table-view";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import { ResultScreen } from "#/components/games/ResultScreen";
import { useMessages } from "#/lib/i18n";
import type { CardTableBundle, CardTableControls } from "./useCardTable";

/** The final table: who won, a modest shower of suits for a win, and what next. */
export function EndOverlay({
	table,
	winners,
	title,
	controls,
	children,
}: {
	table: CardTableBundle;
	winners: readonly number[];
	title: string;
	controls: CardTableControls;
	children?: ReactNode;
}) {
	const cards = useMessages().games.cards;
	const dialog = useRef<HTMLDialogElement>(null);
	const heading = useRef<HTMLDivElement>(null);
	const won = table.you !== null && winners.includes(table.you);

	// Modal, so nothing on the table behind it can be reached.
	useEffect(() => {
		dialog.current?.showModal();
		heading.current?.focus();
	}, []);

	return (
		<dialog
			ref={dialog}
			className="end-backdrop"
			aria-labelledby="cards-end"
			onCancel={(event) => event.preventDefault()}
			// Browsers can close a dialog despite the cancelled event above.
			onClose={() => dialog.current?.showModal()}
		>
			<section className="cards-panel end-panel" aria-labelledby="cards-end">
				<div
					id="cards-end"
					ref={heading}
					tabIndex={-1}
					className="outline-none"
				>
					<ResultScreen
						result={{
							game: "card-games",
							title,
							celebrate: won && winners.length === 1,
							winners: winners.map((seat) => ({
								name: seatName(cards, { ...table, you: null }, seat),
							})),
						}}
					>
						{children}
						<div className="end-actions mt-2 flex flex-wrap items-center justify-center gap-2">
							{table.you !== null ? (
								<button
									type="button"
									className="btn-gold"
									disabled={controls.pending}
									onClick={controls.rematch}
								>
									{cards.table.playAgain}
								</button>
							) : (
								<p className="w-full text-sm text-[var(--ivory-muted)]">
									{cards.table.waitingRematch}
								</p>
							)}
							<Link to="/cards" className="btn-ghost">
								{cards.table.newGame}
							</Link>
						</div>
					</ResultScreen>
				</div>
			</section>
		</dialog>
	);
}
