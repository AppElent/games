/** Picks the screen for a table's state; the rule family picks the table itself. */
import { getDiceGame, isDiceGameId } from "@arcadeclub/core/dice/engine";
import { useKeepAwake } from "expo-keep-awake";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { useAskForPushOnStart } from "../../notifications/push-provider";
import { OnlineScreenFrame } from "../../sessions/components/online-screen-frame";
import { ReconnectingBanner } from "../../sessions/room/reconnecting-banner";
import { RoomClosedScreen } from "../../sessions/room/room-closed-screen";
import { BiddingTable } from "./bidding-table";
import { DiceLobby } from "./dice-lobby";
import { MexenTable } from "./mexen-table";
import { PushluckTable } from "./pushluck-table";
import { ScoresheetTable } from "./scoresheet-table";
import { useDiceTable } from "./use-dice-table";

export function DiceTableScreen({ sessionId }: { sessionId: string }) {
	useKeepAwake();
	return (
		<View style={styles.root}>
			<DiceTable sessionId={sessionId} />
			<ReconnectingBanner />
		</View>
	);
}

function DiceTable({ sessionId }: { sessionId: string }) {
	const router = useRouter();
	const { t } = useI18n();
	const dice = t.games.dice;
	const controls = useDiceTable(sessionId);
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
				title={t.catalog["dice-games"].title}
				reason={controls.closed}
			/>
		);
	}

	if (loading || !table) {
		return (
			<OnlineScreenFrame
				title={t.catalog["dice-games"].title}
				loading={loading}
				loadingMessage={dice.session.loading}
				blocked={dice.session.notFound}
				blockedAction={{
					label: dice.session.backToGames,
					onPress: () => router.dismissTo("/dice"),
				}}
			/>
		);
	}

	// A table for a game this build doesn't know yet, until the update lands.
	if (!isDiceGameId(table.gameId)) {
		return (
			<OnlineScreenFrame
				title={t.catalog["dice-games"].title}
				blocked={dice.session.updateToPlay}
				blockedMessage={dice.session.updateToPlayHint}
				blockedAction={{
					label: dice.session.backToGames,
					onPress: () => router.dismissTo("/dice"),
				}}
			/>
		);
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

const styles = StyleSheet.create({ root: { flex: 1 } });
