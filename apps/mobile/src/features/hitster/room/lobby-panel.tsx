/**
 * Before the start, once the host has picked a mode: the room code and who
 * has joined, the host's Start button, and the mode's rules.
 */
import {
	type HitsterModeConfig,
	hitsterMinPlayers,
} from "@arcadeclub/core/hitster";
import { StyleSheet, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { AppText } from "../../../ui/text";
import { LobbyExitActions } from "../../sessions/host/lobby-exit-actions";
import type { SeatArgs } from "../../sessions/use-seated-session";
import { LobbyRoster } from "./lobby-roster";
import { type HitsterBundle, lobbyPlayers } from "./room-view";
import { RulesPanel } from "./rules-panel";

export function LobbyPanel({
	bundle,
	viewerId,
	config,
	modeLabel,
	target,
	isHost,
	seat,
	busy,
	onStart,
}: {
	bundle: HitsterBundle;
	viewerId: string;
	config: HitsterModeConfig;
	modeLabel: string;
	/** Cards on a timeline to win. */
	target: number;
	isHost: boolean;
	/** This phone's seat, for the host's Close room and Sign in. */
	seat: SeatArgs | null;
	busy: boolean;
	onStart: () => void;
}) {
	const { t } = useI18n();
	const copy = t.games.hitster.hostView;
	const enough = lobbyPlayers(bundle).length >= hitsterMinPlayers(config);
	return (
		<>
			<LobbyRoster bundle={bundle} viewerId={viewerId} />
			{isHost ? (
				<>
					{enough ? null : (
						<AppText variant="caption">{copy.needPlayers}</AppText>
					)}
					<Button
						label={copy.startGame}
						onPress={onStart}
						disabled={!enough}
						busy={busy}
						testID="hitster-start"
					/>
					{seat ? (
						<LobbyExitActions
							game="hitster"
							sessionStatus={bundle.session.status}
							seat={seat}
						/>
					) : null}
				</>
			) : (
				<AppText variant="secondary">
					{t.games.hitster.stage.statusWaitingForHost}
				</AppText>
			)}
			<Card>
				<View style={styles.section}>
					<AppText variant="heading" accessibilityRole="header">
						{fmt(t.games.hitster.stage.howItWorksHeading, { mode: modeLabel })}
					</AppText>
					<RulesPanel config={config} target={target} />
				</View>
			</Card>
		</>
	);
}

const styles = StyleSheet.create({
	section: { gap: spacing.sm },
});
