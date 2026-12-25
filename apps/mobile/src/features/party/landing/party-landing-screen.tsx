/**
 * A party game's front door (Music Timeline, Beat the Clock): what the game
 * is, how a night goes in three steps, and the way in. A guest's main action
 * is joining with a code, with host a room beside it (or sign in, while too
 * many guests host: APP-1285); a signed-in player's
 * is hosting a room (its settings live at `<game>/new`), with join beside it. Built to fit
 * an iPhone SE without scrolling at the default text size
 * (designs/party-night/landing_final.md).
 */
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { radius, spacing, useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { AppText } from "../../../ui/text";
import { GameScreen } from "../../play/game-header";
import { useGuestHosting } from "../../sessions/host/use-guest-hosting";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";
import { PartyRulesSheet } from "./party-rules-sheet";

export type PartyGame = "hitster" | "beat-the-clock";

const NEW_ROOM = {
	hitster: "/hitster/new",
	"beat-the-clock": "/beat-the-clock/new",
} as const;

export function PartyLandingScreen({ id }: { id: PartyGame }) {
	const router = useRouter();
	const { t } = useI18n();
	const tokens = useTokens();
	const auth = useBackendAuthReady();
	const guests = useGuestHosting(id, auth.isSignedIn);
	const copy = t.party.landing;
	const game = id === "hitster" ? copy.hitster : copy.beatTheClock;
	const [rulesOpen, setRulesOpen] = useState(false);
	const openRules = useCallback(() => setRulesOpen(true), []);
	const steps = [game.steps.one, game.steps.two, game.steps.three];

	return (
		<>
			<GameScreen
				id={id}
				players={id === "hitster" ? copy.eyebrow : copy.eyebrowTeams}
				detail={game.pitch}
				chips={[game.players, game.length]}
				onRules={openRules}
			>
				{/* A guest most likely came to join a friend's room; a player who
				    signed in, to host one. */}
				<View style={styles.actions}>
					{auth.isSignedIn ? (
						<>
							<Button
								label={copy.hostRoom}
								onPress={() => router.push(NEW_ROOM[id])}
								testID="landing-host"
							/>
							<Button
								variant="secondary"
								label={copy.joinWithCode}
								onPress={() => router.push("/join")}
								testID="landing-join"
							/>
						</>
					) : (
						<>
							<Button
								label={copy.joinWithCode}
								onPress={() => router.push("/join")}
								testID="landing-join"
							/>
							{guests === "full" ? (
								<Button
									variant="secondary"
									label={copy.signInToHostNow}
									onPress={() => router.push("/sign-in")}
									testID="landing-log-in"
								/>
							) : (
								<Button
									variant="secondary"
									label={copy.hostRoom}
									onPress={() => router.push(NEW_ROOM[id])}
									testID="landing-host"
								/>
							)}
						</>
					)}
				</View>
				<View style={styles.steps}>
					<View style={styles.stepsHead}>
						<AppText variant="label" accessibilityRole="header">
							{copy.howItWorks.toUpperCase()}
						</AppText>
						<Button
							variant="plain"
							compact
							label={copy.howToPlay}
							onPress={openRules}
							testID="landing-how-to-play"
						/>
					</View>
					{steps.map((step, index) => (
						<View key={step.title} style={styles.step} accessible>
							<View
								style={[styles.number, { backgroundColor: tokens[tint(id)] }]}
							>
								<AppText variant="label" style={{ color: tokens.bg }}>
									{String(index + 1)}
								</AppText>
							</View>
							<View style={styles.stepText}>
								<AppText variant="body">{step.title}</AppText>
								<AppText variant="caption">{step.body}</AppText>
							</View>
						</View>
					))}
				</View>
			</GameScreen>
			<PartyRulesSheet
				id={id}
				open={rulesOpen}
				onClose={() => setRulesOpen(false)}
			/>
		</>
	);
}

function tint(id: PartyGame) {
	return id === "hitster" ? "pink" : "amber";
}

const styles = StyleSheet.create({
	actions: { gap: spacing.sm },
	steps: { gap: spacing.sm },
	stepsHead: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		marginVertical: -spacing.sm,
	},
	step: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
	number: {
		width: 24,
		height: 24,
		borderRadius: radius.pill,
		alignItems: "center",
		justifyContent: "center",
		marginTop: spacing.xxs,
	},
	stepText: { flex: 1, gap: spacing.xxs },
});
