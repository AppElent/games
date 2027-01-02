import { GameScreen } from "../../play/game-header";
/**
 * Backgammon's front door: continue or start pass-and-play on this phone,
 * play the computer at a chosen strength, or create an online challenge to
 * send to a friend.
 */

import { isLocalMatchInProgress } from "@arcadeclub/core/backgammon-local";
import { BOT_STRENGTHS, type BotStrength } from "@arcadeclub/core/bot-strength";
import { gameErrorMessage } from "@arcadeclub/core/errors";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { metrics, spacing, useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { Notice } from "../../../ui/notice";
import { Segmented } from "../../../ui/segmented";
import { AppText } from "../../../ui/text";
import { Toggle } from "../../../ui/toggle";
import { onlineSessionHref } from "../../play/app-games";
import { HostGate } from "../../sessions/host/host-gate";
import { useHostSession } from "../../sessions/host/use-host-session";
import { confirmNewMatch } from "../components/confirm-new-match";
import {
	type LocalMatchMode,
	MATCH_HREF,
	readLocalMatch,
	startComputerMatch,
	startNewLocalMatch,
} from "../local/local-match-store";
import { BackgammonRulesSheet } from "../rules/backgammon-rules-sheet";

/** Whether a match of this kind is under way and worth continuing. */
function hasMatchInProgress(mode: LocalMatchMode) {
	const match = readLocalMatch(mode);
	return Boolean(match && isLocalMatchInProgress(match));
}

export function BackgammonHomeScreen() {
	const router = useRouter();
	const { t } = useI18n();
	const copy = t.games.backgammon;
	const tokens = useTokens();
	const hosting = useHostSession("backgammon");
	const [inProgress, setInProgress] = useState(false);
	const [computerInProgress, setComputerInProgress] = useState(false);
	const [strength, setStrength] = useState<BotStrength>("normal");
	const [doublingCube, setDoublingCube] = useState(false);
	const [rulesOpen, setRulesOpen] = useState(false);
	const openRules = useCallback(() => setRulesOpen(true), []);

	useFocusEffect(
		useCallback(() => {
			setInProgress(hasMatchInProgress("local"));
			setComputerInProgress(hasMatchInProgress("computer"));
		}, []),
	);

	const startLocal = () => {
		const start = () => {
			startNewLocalMatch();
			router.push(MATCH_HREF.local);
		};
		if (inProgress) confirmNewMatch(t, start);
		else start();
	};

	const startComputer = () => {
		const start = () => {
			startComputerMatch(strength);
			router.push(MATCH_HREF.computer);
		};
		if (computerInProgress) confirmNewMatch(t, start);
		else start();
	};

	const createChallenge = async () => {
		const session = await hosting.host({
			title: t.catalog.backgammon.title,
			doublingCube,
		});
		if (session)
			router.push(onlineSessionHref("backgammon", session.sessionId));
	};

	return (
		<>
			<GameScreen onRules={openRules} id="backgammon">
				<Card>
					<View style={styles.section}>
						<AppText variant="heading" accessibilityRole="header">
							{copy.newGame.localMatchHeading}
						</AppText>
						<AppText variant="secondary">
							{copy.newGame.localMatchDescription}
						</AppText>
						{inProgress ? (
							<Button
								label={copy.newGame.continueLocal}
								onPress={() => router.push(MATCH_HREF.local)}
								testID="bg-continue-local"
							/>
						) : null}
						<Button
							variant={inProgress ? "secondary" : "primary"}
							label={t.common.endScreen.newGame}
							onPress={startLocal}
							testID="bg-new-local"
						/>
					</View>
				</Card>
				<Card>
					<View style={styles.section}>
						<AppText variant="heading" accessibilityRole="header">
							{copy.computer.heading}
						</AppText>
						<AppText variant="secondary">{copy.computer.description}</AppText>
						<Segmented
							options={BOT_STRENGTHS.map((value) => ({
								value,
								label: t.common.botStrength[value],
							}))}
							value={strength}
							onChange={setStrength}
							accessibilityLabel={t.common.botStrength.label}
							testID="bg-computer-strength-picker"
						/>
						{computerInProgress ? (
							<Button
								label={copy.newGame.continueLocal}
								onPress={() => router.push(MATCH_HREF.computer)}
								testID="bg-continue-computer"
							/>
						) : null}
						<Button
							variant={computerInProgress ? "secondary" : "primary"}
							label={copy.computer.play}
							onPress={startComputer}
							testID="bg-play-computer"
						/>
					</View>
				</Card>
				<Card>
					<View style={styles.section}>
						<AppText variant="heading" accessibilityRole="header">
							{copy.newGame.onlineChallengeHeading}
						</AppText>
						<AppText variant="secondary">
							{copy.newGame.onlineChallengeDescription}
						</AppText>
						<View style={styles.toggleRow}>
							<AppText variant="secondary" tone="default" style={styles.grow}>
								{copy.cube.challengeOption}
							</AppText>
							<Toggle
								value={doublingCube}
								onValueChange={setDoublingCube}
								trackColor={{ true: tokens.accent, false: tokens.surface2 }}
								accessibilityLabel={copy.cube.challengeOption}
								testID="bg-challenge-cube"
							/>
						</View>
						{hosting.isSignedIn ? (
							<Button
								label={copy.newGame.createChallengeLink}
								onPress={createChallenge}
								busy={hosting.busy}
								disabled={!hosting.canHost}
								testID="bg-create-challenge"
							/>
						) : (
							<HostGate />
						)}
						<Notice
							message={
								hosting.error
									? gameErrorMessage(
											t,
											hosting.error,
											copy.newGame.createChallengeError,
										)
									: null
							}
						/>
					</View>
				</Card>
				<Button
					variant="plain"
					label={copy.rules.button}
					onPress={() => setRulesOpen(true)}
					testID="bg-rules"
				/>
			</GameScreen>
			<BackgammonRulesSheet
				open={rulesOpen}
				onClose={() => setRulesOpen(false)}
			/>
		</>
	);
}

const styles = StyleSheet.create({
	section: { gap: spacing.md },
	toggleRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
		minHeight: metrics.hitTarget,
	},
	grow: { flex: 1 },
});
