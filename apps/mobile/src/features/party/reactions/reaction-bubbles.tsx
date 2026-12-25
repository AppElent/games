/**
 * The reactions that just arrived, floating up over the room: each bubble has
 * the emoji and the sender's name on their disc. It rises for at most
 * `REACTION_RISE_MS` and is gone when its time is up (`REACTION_SHOW_MS` after
 * it was sent). With Reduce Motion it does not move, but still fades in and out
 * in 150 ms and holds in between: the fades opt out of Reanimated's reduced
 * motion, which would otherwise skip straight to the end of the sequence and
 * never show the bubble. Purely visual: the screen reader hears reactions
 * through the room's announcement instead.
 */

import type { AvatarChoice } from "@arcadeclub/core/avatars";
import { REACTION_RISE_MS } from "@arcadeclub/core/reactions";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
	Easing,
	ReduceMotion,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import { radius, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { AppText } from "../../../ui/text";
import { Avatar } from "../../profile/avatar/avatar";
import type { ReactionBubble } from "./use-party-reactions";

const FADE_MS = 150;
const RISE_PX = 140;
/** Columns a bubble can start in, so a burst doesn't stack on one spot. */
const LANES = [0.12, 0.58, 0.34, 0.8, 0.22, 0.68];

export function ReactionBubbles({
	bubbles,
	senderOf,
}: {
	bubbles: readonly ReactionBubble[];
	/** What the bubble says (You for this phone) and the name the disc draws from. */
	senderOf: (
		participantId: string,
	) => AvatarChoice & { label: string; name: string };
}) {
	return (
		<View
			style={StyleSheet.absoluteFill}
			pointerEvents="none"
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
		>
			{bubbles.map((row) => (
				<Bubble
					key={row._id}
					emoji={row.emoji}
					showMs={row.showMs}
					{...senderOf(row.participantId)}
					lane={LANES[laneOf(row._id)]}
				/>
			))}
		</View>
	);
}

function laneOf(id: string) {
	let hash = 0;
	for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return hash % LANES.length;
}

function Bubble({
	avatar,
	hue,
	emoji,
	label,
	name,
	lane,
	showMs,
}: AvatarChoice & {
	emoji: string;
	/** How long until it is gone. */
	showMs: number;
	label: string;
	name: string;
	lane: number;
}) {
	const s = useThemedStyles(createStyles);
	const reduced = useReducedMotion();
	const rise = useSharedValue(0);
	const fade = useSharedValue(0);

	useEffect(() => {
		// A late arrival gets shorter fades, so it still holds a moment.
		const fadeMs = Math.min(FADE_MS, showMs / 4);
		const fadeConfig = { duration: fadeMs, reduceMotion: ReduceMotion.Never };
		fade.value = withSequence(
			withTiming(1, fadeConfig),
			withDelay(
				showMs - 2 * fadeMs,
				withTiming(0, fadeConfig),
				ReduceMotion.Never,
			),
		);
		if (!reduced)
			rise.value = withTiming(1, {
				duration: Math.min(REACTION_RISE_MS, showMs),
				easing: Easing.out(Easing.cubic),
			});
	}, [fade, rise, reduced, showMs]);

	const style = useAnimatedStyle(() => ({
		opacity: fade.value,
		transform: [{ translateY: -RISE_PX * rise.value }],
	}));

	return (
		<Animated.View
			style={[s.bubble, { left: `${lane * 100}%` }, style]}
			testID="reaction-bubble"
		>
			<AppText variant="display" maxFontSizeMultiplier={1}>
				{emoji}
			</AppText>
			<View style={s.tag}>
				<Avatar avatar={avatar} hue={hue} name={name} size={20} />
				<AppText variant="caption" tone="default" numberOfLines={1}>
					{label}
				</AppText>
			</View>
		</Animated.View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		bubble: {
			position: "absolute",
			bottom: spacing.lg,
			alignItems: "center",
			gap: spacing.xxs,
			maxWidth: 140,
		},
		tag: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.xs,
			paddingLeft: spacing.xxs,
			paddingRight: spacing.sm,
			paddingVertical: spacing.xxs,
			borderRadius: radius.pill,
			backgroundColor: colors.surface,
			borderWidth: StyleSheet.hairlineWidth,
			borderColor: colors.border,
		},
	});
