/** Picks the screen for a table's state; the rule family picks the table itself. */
import { getCardGame, isCardGameId } from "@arcadeclub/core/cards/engine";
import { useKeepAwake } from "expo-keep-awake";
import { useRouter } from "expo-router";
import { useI18n } from "../../../i18n";
import { useAskForPushOnStart } from "../../notifications/push-provider";
import { OnlineScreenFrame } from "../../sessions/components/online-screen-frame";
import { RoomClosedScreen } from "../../sessions/room/room-closed-screen";
import { BankTable } from "./bank-table";
import { GinTable } from "./gin-table";
import { LobbyPanel } from "./lobby-panel";
import { RummyTable } from "./rummy-table";
import { SheddingTable } from "./shedding-table";
import { TricksTable } from "./tricks-table";
import { useCardTable } from "./use-card-table";

export function CardTableScreen({ sessionId }: { sessionId: string }) {
	useKeepAwake();
	const router = useRouter();
	const { t } = useI18n();
	const cards = t.games.cards;
	const controls = useCardTable(sessionId);
	const { table, loading } = controls;
	// Only a seat at a table with another person: bots never wait on anyone.
	useAskForPushOnStart(
		table?.status === "playing" &&
			table.you !== null &&
			table.seats.some(
				(seat, index) => index !== table.you && seat.botIndex === null,
			),
	);

	if (controls.closed) {
		return (
			<RoomClosedScreen
				title={t.catalog["card-games"].title}
				reason={controls.closed}
			/>
		);
	}

	if (loading || !table) {
		return (
			<OnlineScreenFrame
				title={t.catalog["card-games"].title}
				loading={loading}
				loadingMessage={cards.session.loading}
				blocked={cards.session.notFound}
				blockedAction={{
					label: cards.session.backToGames,
					onPress: () => router.dismissTo("/cards"),
				}}
			/>
		);
	}

	// A table for a game this build doesn't know yet, until the update lands.
	if (!isCardGameId(table.gameId)) {
		return (
			<OnlineScreenFrame
				title={t.catalog["card-games"].title}
				blocked={cards.session.updateToPlay}
				blockedMessage={cards.session.updateToPlayHint}
				blockedAction={{
					label: cards.session.backToGames,
					onPress: () => router.dismissTo("/cards"),
				}}
			/>
		);
	}

	const game = getCardGame(table.gameId);
	if (table.status === "lobby" || !table.view) {
		return (
			<LobbyPanel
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
