/**
 * Card Club's front door: one felt tile per game in the registry, so a new game
 * in the config shows up here by itself.
 */
import { CARD_GAME_IDS, getCardGame } from "@arcadeclub/core/cards/engine";
import { initialHouseRules } from "@arcadeclub/core/table-engine";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { playerCount, useI18n } from "../../../i18n";
import {
	cardColors,
	opacity,
	radius,
	spacing,
	useAccessibilityTextSize,
} from "../../../theme";
import { Button } from "../../../ui/button";
import { AppText } from "../../../ui/text";
import { ClubGuideSheet } from "../../play/club-guide-sheet";
import { GameScreen } from "../../play/game-header";
import { Felt } from "../deck/felt";
import { PlayingCard } from "../deck/playing-card";
import { RulesSheet } from "../deck/rules-sheet";

const FAN_CARD = 52;

export function CardsHubScreen() {
	const router = useRouter();
	const { t } = useI18n();
	const cards = t.games.cards;
	const stacked = useAccessibilityTextSize();
	const [guideOpen, setGuideOpen] = useState(false);
	const openGuide = useCallback(() => setGuideOpen(true), []);
	return (
		<GameScreen id="card-games" onRules={openGuide}>
			{CARD_GAME_IDS.map((id) => {
				const game = getCardGame(id);
				const text = cards.games[id];
				const players = playerCount(t.common.playerCount, game.players);
				return (
					<Pressable
						key={id}
						accessibilityRole="button"
						accessibilityLabel={text.name}
						accessibilityHint={`${text.blurb} ${players}`}
						onPress={() =>
							router.push({
								pathname: "/cards/[gameId]",
								params: { gameId: id },
							})
						}
						testID={`cards-game-${id}`}
						style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
					>
						<Felt felt={game.felt} />
						<View style={[styles.body, stacked && styles.stacked]}>
							<View style={styles.text}>
								<AppText variant="label" style={styles.kicker}>
									{text.tagline.toUpperCase()}
								</AppText>
								<AppText variant="title" style={styles.name}>
									{text.name}
								</AppText>
								<AppText variant="secondary" style={styles.blurb}>
									{text.blurb}
								</AppText>
								<AppText variant="caption" style={styles.blurb}>
									{players}
								</AppText>
							</View>
							{stacked ? null : (
								<View style={styles.fan}>
									{game.showcase.map((card, index) => (
										<View
											key={card}
											style={[
												styles.fanCard,
												{
													left: index * 13,
													top: Math.abs(index - 1.5) * 5,
													transform: [{ rotate: `${(index - 1.5) * 9}deg` }],
												},
											]}
										>
											<PlayingCard card={card} width={FAN_CARD} />
										</View>
									))}
								</View>
							)}
						</View>
					</Pressable>
				);
			})}
			<View style={styles.join}>
				<AppText variant="secondary">{cards.hub.haveCode}</AppText>
				<Button
					variant="secondary"
					compact
					label={cards.hub.joinWithCode}
					onPress={() => router.push("/join")}
					testID="cards-join"
				/>
			</View>
			<ClubGuideSheet
				copy={cards.hub.guide}
				club="card-games"
				games={CARD_GAME_IDS.map((id) => ({ id, ...cards.games[id] }))}
				open={guideOpen}
				onClose={() => setGuideOpen(false)}
				rules={(id, open, onClose) => (
					<RulesSheet
						game={getCardGame(id)}
						options={initialHouseRules(getCardGame(id).options)}
						seats={null}
						open={open}
						onClose={onClose}
					/>
				)}
			/>
		</GameScreen>
	);
}

const styles = StyleSheet.create({
	tile: { borderRadius: radius.lg, overflow: "hidden" },
	pressed: { opacity: opacity.pressed },
	body: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
		padding: spacing.lg,
	},
	stacked: { flexDirection: "column", alignItems: "flex-start" },
	text: { flex: 1, gap: spacing.xs },
	kicker: { color: cardColors.gold },
	name: { color: cardColors.ivory },
	blurb: { color: cardColors.ivoryMuted },
	fan: { width: FAN_CARD + 13 * 3 + spacing.sm, height: 84 },
	fanCard: { position: "absolute" },
	join: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignItems: "center",
		justifyContent: "space-between",
		gap: spacing.sm,
	},
});
