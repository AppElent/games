import { getCardGame } from "@arcadeclub/core/cards/engine";
import { ReconnectingBanner } from "#/components/games/ReconnectingBanner";
import { RoomClosedPage } from "#/components/games/RoomClosedPage";
import { useMessages } from "#/lib/i18n";
import type { Id } from "../../../convex/_generated/dataModel";
import { BankTable } from "./BankTable";
import { CardsNotFound, CardsPage } from "./Chrome";
import { GinTable } from "./GinTable";
import { Lobby } from "./Lobby";
import { RummyTable } from "./RummyTable";
import { SheddingTable } from "./SheddingTable";
import { TricksTable } from "./TricksTable";
import { type CardTableControls, useCardTable } from "./useCardTable";

/** Picks the screen for a table's state; the rule family picks the table itself. */
export function CardTableScreen({
	sessionId,
}: {
	sessionId: Id<"gameSessions">;
}) {
	const controls = useCardTable(sessionId);
	return (
		<>
			<CardTable sessionId={sessionId} controls={controls} />
			{controls.table ? <ReconnectingBanner /> : null}
		</>
	);
}

function CardTable({
	sessionId,
	controls,
}: {
	sessionId: Id<"gameSessions">;
	controls: CardTableControls;
}) {
	const cards = useMessages().games.cards;
	const { table, loading } = controls;

	if (loading || !table) {
		return (
			<CardsPage
				title={cards.hub.kicker}
				felt="midnight"
				crumbs={[
					{ label: cards.hub.kicker, to: "/cards" },
					{ label: cards.table.crumb },
				]}
			>
				{loading ? (
					<p className="mt-10 text-center text-[var(--ivory-muted)]">
						{cards.session.loading}
					</p>
				) : (
					<CardsNotFound heading={cards.session.notFound} />
				)}
			</CardsPage>
		);
	}

	if (table.session.status === "cancelled") {
		return <RoomClosedPage title={cards.hub.kicker} reason="cancelled" />;
	}
	const game = getCardGame(table.gameId);
	if (table.status === "lobby" || !table.view) {
		return (
			<Lobby
				sessionId={sessionId}
				game={game}
				table={table}
				controls={controls}
			/>
		);
	}
	switch (table.view.family) {
		case "shedding":
			return (
				<SheddingTable
					sessionId={sessionId}
					game={game}
					table={table}
					view={table.view}
					controls={controls}
				/>
			);
		case "rummy":
			return (
				<RummyTable
					game={game}
					table={table}
					view={table.view}
					controls={controls}
				/>
			);
		case "bank":
			return (
				<BankTable
					game={game}
					table={table}
					view={table.view}
					controls={controls}
				/>
			);
		case "tricks":
			return (
				<TricksTable
					game={game}
					table={table}
					view={table.view}
					controls={controls}
				/>
			);
		case "gin":
			return (
				<GinTable
					game={game}
					table={table}
					view={table.view}
					controls={controls}
				/>
			);
	}
}
