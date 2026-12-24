import { getDiceGame } from "@arcadeclub/core/dice/engine";
import { ReconnectingBanner } from "#/components/games/ReconnectingBanner";
import { RoomClosedPage } from "#/components/games/RoomClosedPage";
import { useMessages } from "#/lib/i18n";
import type { Id } from "../../../convex/_generated/dataModel";
import { BiddingTable } from "./BiddingTable";
import { DiceNotFound, DicePage } from "./Chrome";
import { DiceLobby } from "./Lobby";
import { MexenTable } from "./MexenTable";
import { PushluckTable } from "./PushluckTable";
import { ScoresheetTable } from "./ScoresheetTable";
import { type DiceTableControls, useDiceTable } from "./useDiceTable";

/** Picks the screen for a table's state; the rule family picks the table itself. */
export function DiceTableScreen({
	sessionId,
}: {
	sessionId: Id<"gameSessions">;
}) {
	const controls = useDiceTable(sessionId);
	return (
		<>
			<DiceTable sessionId={sessionId} controls={controls} />
			{controls.table ? <ReconnectingBanner /> : null}
		</>
	);
}

function DiceTable({
	sessionId,
	controls,
}: {
	sessionId: Id<"gameSessions">;
	controls: DiceTableControls;
}) {
	const dice = useMessages().games.dice;
	const { table, loading } = controls;

	if (loading || !table) {
		return (
			<DicePage
				title={dice.hub.kicker}
				felt="midnight"
				crumbs={[
					{ label: dice.hub.kicker, to: "/dice" },
					{ label: dice.table.crumb },
				]}
			>
				{loading ? (
					<p className="mt-10 text-center text-[var(--ivory-muted)]">
						{dice.session.loading}
					</p>
				) : (
					<DiceNotFound heading={dice.session.notFound} />
				)}
			</DicePage>
		);
	}

	if (table.session.status === "cancelled") {
		return <RoomClosedPage title={dice.hub.kicker} reason="cancelled" />;
	}
	const game = getDiceGame(table.gameId);
	const view = table.view;
	if (table.status === "lobby" || !view) {
		return (
			<DiceLobby
				sessionId={sessionId}
				game={game}
				table={table}
				controls={controls}
			/>
		);
	}
	// The stored state was dealt by this game, so its family always matches.
	// A family without a branch here fails to compile.
	switch (game.family) {
		case "bidding":
			return view.family === "bidding" ? (
				<BiddingTable
					game={game}
					table={table}
					view={view}
					controls={controls}
				/>
			) : null;
		case "mexen":
			return view.family === "mexen" ? (
				<MexenTable game={game} table={table} view={view} controls={controls} />
			) : null;
		case "scoresheet":
			return view.family === "scoresheet" ? (
				<ScoresheetTable
					sessionId={sessionId}
					game={game}
					table={table}
					view={view}
					controls={controls}
				/>
			) : null;
		case "pushluck":
			return view.family === "pushluck" ? (
				<PushluckTable
					game={game}
					table={table}
					view={view}
					controls={controls}
				/>
			) : null;
		default: {
			const unhandled: never = game;
			return unhandled;
		}
	}
}
