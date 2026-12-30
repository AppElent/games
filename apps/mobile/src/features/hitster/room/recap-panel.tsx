/** What happened in the round just revealed: the card, who got what. */
import {
	getHitsterStealResult,
	hitsterTimelineFor,
} from "@arcadeclub/core/hitster";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { fmt, useI18n } from "../../../i18n";
import { radius, spacing, useTokens } from "../../../theme";
import { Icon } from "../../../ui/icon";
import { AppText } from "../../../ui/text";
import { useSpokenChange } from "../../../ui/use-spoken-change";
import {
	type HitsterBundle,
	type HitsterState,
	participantName,
	timelineCards,
} from "./room-view";
import { TimelineList } from "./timeline-list";

type Recap = NonNullable<HitsterState["lastRecap"]>;

export function RecapPanel({
	bundle,
	state,
}: {
	bundle: HitsterBundle;
	state: HitsterState;
}) {
	// Each round's recap is a fresh card: it flips in and is read out anew.
	return state.lastRecap ? (
		<RecapCard
			key={state.lastRecap.roundNumber}
			bundle={bundle}
			state={state}
			recap={state.lastRecap}
		/>
	) : null;
}

function RecapCard({
	bundle,
	state,
	recap,
}: {
	bundle: HitsterBundle;
	state: HitsterState;
	recap: Recap;
}) {
	const { t } = useI18n();
	const copy = t.games.hitster.bits.recap;
	const colors = useTokens();
	const motion = useSharedValue(0);
	const reduced = useReducedMotion();
	useEffect(() => {
		motion.value = 0;
		motion.value = reduced
			? withTiming(1, { duration: 150 })
			: withSpring(1, { duration: 400, dampingRatio: 0.72 });
	}, [motion, reduced]);
	const flip = useAnimatedStyle(() =>
		reduced
			? { opacity: motion.value }
			: {
					transform: [
						{ perspective: 700 },
						{ rotateX: `${(1 - motion.value) * 90}deg` },
					],
				},
	);
	const [card] = timelineCards(state, [recap.cardId]);
	const timeline = hitsterTimelineFor(state, recap.activeParticipantId);
	const neighbors = timelineCards(state, timeline?.cardIds ?? []).filter(
		(c) => c.id !== recap.cardId,
	);
	const position = card
		? neighbors.filter((c) => c.releaseYear <= card.releaseYear).length
		: 0;
	const submitted =
		!recap.placementCorrect &&
		!recap.activeRemoved &&
		state.pendingGuess?.participantId === recap.activeParticipantId
			? state.pendingGuess.dropIndex
			: undefined;
	// Include the submitted gap even when several cards separate it from the correct one.
	const start = Math.max(0, Math.min(position, submitted ?? position) - 1);
	const end = Math.max(position, submitted ?? position) + 1;
	const won =
		recap.cardWonByTeam ??
		recap.cardWonByParticipantId === recap.activeParticipantId;
	const resultColor = won
		? colors.green
		: recap.placementCorrect
			? colors.amber
			: colors.orange;
	const outcome = t.party.tv.hitster;
	const heading = won
		? outcome.rightSpot
		: recap.placementCorrect
			? outcome.answerMissed
			: outcome.wrongSpot;
	const name = (id?: string) =>
		participantName(bundle, id, t.games.hitster.bits.participantFallbackPlayer);
	const result = (correct: boolean) =>
		correct ? copy.correctWord : copy.wrongWord;
	const stealResultText = {
		won: copy.stealWonCard,
		missed: copy.stealMissed,
		activeRight: fmt(copy.stealCorrectActiveRight, {
			name: name(recap.activeParticipantId),
		}),
		beaten: copy.stealCorrectBeaten,
	};
	const lines = [
		recap.activeRemoved
			? fmt(copy.activeRemovedLine, { name: name(recap.activeParticipantId) })
			: fmt(copy.placementLine, {
					name: name(recap.activeParticipantId),
					result: result(recap.placementCorrect),
				}),
		recap.artistCorrect !== undefined
			? fmt(copy.artistLine, { result: result(recap.artistCorrect) })
			: null,
		recap.titleCorrect !== undefined
			? fmt(copy.titleLine, { result: result(recap.titleCorrect) })
			: null,
		recap.yearCorrect !== undefined
			? fmt(copy.yearLine, { result: result(recap.yearCorrect) })
			: null,
		recap.cardWonByTeam !== undefined
			? recap.cardWonByTeam
				? copy.cardStaysTeam
				: copy.cardDiscardedTeam
			: recap.cardWonByParticipantId
				? fmt(copy.wonByName, { name: name(recap.cardWonByParticipantId) })
				: copy.nobodyWins,
		...recap.stealResults.map((steal) =>
			fmt(copy.stealByLine, {
				name: name(steal.participantId),
				result:
					stealResultText[
						getHitsterStealResult(
							steal,
							recap.cardWonByParticipantId === recap.activeParticipantId,
						)
					],
			}),
		),
	].filter((line): line is string => Boolean(line));
	const headline =
		card && !recap.activeRemoved
			? fmt(heading, { name: name(recap.activeParticipantId) })
			: null;
	// The card lands with the reveal, so what it says is news.
	useSpokenChange(
		[
			fmt(copy.heading, { round: recap.roundNumber }),
			headline,
			card
				? `${card.releaseYear}, ${card.title}, ${card.artistNames.join(", ")}`
				: null,
			...lines,
		]
			.filter(Boolean)
			.join(". "),
		{ onMount: true },
	);

	return (
		<View style={styles.panel} accessibilityLiveRegion="polite">
			<AppText variant="label">
				{fmt(copy.heading, { round: recap.roundNumber }).toUpperCase()}
			</AppText>
			{card ? (
				<>
					{!recap.activeRemoved ? (
						<View style={styles.result}>
							<Icon
								ios={won ? "checkmark.circle.fill" : "xmark.circle.fill"}
								android={won ? "check_circle" : "cancel"}
								color={resultColor}
								size={26}
							/>
							<AppText variant="title" style={styles.grow}>
								{headline}
							</AppText>
						</View>
					) : null}
					{position > 0 ? (
						<TimelineList
							cards={neighbors.slice(start, position)}
							selectedDrop={
								submitted !== undefined && submitted < position
									? submitted - start
									: undefined
							}
						/>
					) : null}
					<Animated.View
						style={[
							styles.card,
							flip,
							{ backgroundColor: colors.surface2, borderColor: resultColor },
						]}
						testID="hitster-revealed-card"
					>
						<AppText variant="display">{card.releaseYear}</AppText>
						<AppText variant="heading">{card.title}</AppText>
						<AppText variant="secondary">{card.artistNames.join(", ")}</AppText>
					</Animated.View>
					{position < neighbors.length ? (
						<TimelineList
							cards={neighbors.slice(position, end)}
							selectedDrop={
								submitted !== undefined && submitted > position
									? submitted - position
									: undefined
							}
						/>
					) : null}
				</>
			) : null}
			{lines.map((line) => (
				<AppText key={line} variant="secondary" tone="default">
					{line}
				</AppText>
			))}
		</View>
	);
}

const styles = StyleSheet.create({
	panel: { gap: spacing.sm },
	result: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
	grow: { flex: 1 },
	card: {
		gap: spacing.xxs,
		padding: spacing.md,
		borderRadius: radius.md,
		borderWidth: 2,
	},
});
