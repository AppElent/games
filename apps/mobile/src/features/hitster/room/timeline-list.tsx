/**
 * A timeline as a vertical list, oldest first. When placing, a "place here"
 * slot sits before, between and after the cards; the chosen slot is marked.
 * Watching, `marker` labels the active player's gap: outlined while they are
 * still looking, filled once locked in.
 */
import type { HitsterCard } from "@arcadeclub/core/hitster-packs";
import { Fragment, useRef } from "react";
import { PanResponder, Pressable, StyleSheet, View } from "react-native";
import Animated, {
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import { fmt, useI18n } from "../../../i18n";
import {
	metrics,
	opacity,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { Icon } from "../../../ui/icon";
import { AppText } from "../../../ui/text";

export function TimelineList({
	cards,
	selectedDrop,
	onSelectDrop,
	marker,
	testID,
}: {
	cards: HitsterCard[];
	selectedDrop?: number;
	onSelectDrop?: (index: number) => void;
	marker?: { label: string; position?: string; locked: boolean };
	testID?: string;
}) {
	const { t } = useI18n();
	const copy = t.games.hitster.bits.timeline;
	const styles = useThemedStyles(createStyles);
	const tokens = useTokens();

	const songCenter = useRef(0);
	const centers = useRef<number[]>([]);
	const offset = useSharedValue(0);
	const moving = useAnimatedStyle(() => ({
		transform: [{ translateY: offset.value }],
		zIndex: offset.value === 0 ? 0 : 1,
	}));
	const drag = PanResponder.create({
		onPanResponderMove: (_, gesture) => {
			offset.value = gesture.dy;
		},
		onPanResponderTerminate: () => {
			offset.value = 0;
		},
		onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5,
		onPanResponderRelease: (_, g) => {
			offset.value = 0;
			if (!onSelectDrop) return;
			const y =
				(selectedDrop === undefined
					? songCenter.current
					: centers.current[selectedDrop]) + g.dy;
			let nearest = selectedDrop ?? 0;
			for (let i = 0; i <= cards.length; i++) {
				if (
					Math.abs(centers.current[i] - y) <
					Math.abs(centers.current[nearest] - y)
				)
					nearest = i;
			}
			onSelectDrop(nearest);
		},
	});
	const slot = (index: number) => {
		if (!onSelectDrop) {
			if (index !== selectedDrop) return null;
			const filled = marker?.locked ?? true;
			return (
				<View
					testID="watched-gap"
					accessible
					accessibilityLabel={
						marker?.position ? `${marker.label}, ${marker.position}` : undefined
					}
					style={[styles.slot, filled && styles.slotSelected]}
				>
					<AppText
						variant="control"
						style={{ color: filled ? tokens.onAccent : tokens.accent }}
					>
						{marker?.label ?? copy.selectedSpot}
					</AppText>
				</View>
			);
		}
		const selected = selectedDrop === index;
		const move = (to: number) =>
			to >= 0 && to <= cards.length ? (
				<Pressable
					style={styles.move}
					accessibilityRole="button"
					accessibilityLabel={fmt(copy.placeHere, { position: to + 1 })}
					onPress={() => onSelectDrop(to)}
				>
					<Icon
						ios={to < index ? "arrow.up" : "arrow.down"}
						android={to < index ? "arrow_upward" : "arrow_downward"}
						size={20}
						color={tokens.accent}
					/>
				</Pressable>
			) : null;
		return (
			<Animated.View
				testID={`gap-${index}`}
				style={[styles.row, selected && moving]}
				onLayout={({ nativeEvent: { layout } }) => {
					centers.current[index] = layout.y + layout.height / 2;
				}}
				{...(selected ? drag.panHandlers : {})}
			>
				{selected ? move(index - 1) : null}
				<Pressable
					accessibilityRole="radio"
					accessibilityState={{ selected }}
					accessibilityLabel={fmt(copy.placeHere, { position: index + 1 })}
					onPress={() => onSelectDrop(index)}
					testID={`hitster-slot-${index}`}
					style={({ pressed }) => [
						styles.slot,
						styles.grow,
						selected && styles.slotSelected,
						pressed && styles.pressed,
					]}
				>
					<Icon
						ios={selected ? "music.note" : "plus"}
						android={selected ? "music_note" : "add"}
						size={16}
						color={selected ? tokens.onAccent : tokens.accent}
					/>
					<AppText
						variant="caption"
						style={{ color: selected ? tokens.onAccent : tokens.accent }}
					>
						{selected ? copy.selectedSpot : copy.placeHereShort}
					</AppText>
				</Pressable>
				{selected ? move(index + 1) : null}
			</Animated.View>
		);
	};

	return (
		<View style={styles.list} testID={testID}>
			{onSelectDrop && selectedDrop === undefined ? (
				<Animated.View
					testID="mystery-drag"
					style={[styles.slot, styles.slotSelected, moving]}
					onLayout={({ nativeEvent: { layout } }) => {
						songCenter.current = layout.y + layout.height / 2;
					}}
					{...drag.panHandlers}
				>
					<Icon
						ios="music.note"
						android="music_note"
						size={18}
						color={tokens.onAccent}
					/>
					<AppText variant="control" style={{ color: tokens.onAccent }}>
						{t.party.tv.hitster.mysterySong}
					</AppText>
				</Animated.View>
			) : null}
			{slot(0)}
			{cards.map((card, index) => (
				<Fragment key={card.id}>
					<View
						style={styles.card}
						accessible
						accessibilityLabel={`${card.releaseYear}, ${card.title}, ${card.artistNames.join(", ")}`}
					>
						<AppText variant="heading" style={styles.year}>
							{card.releaseYear}
						</AppText>
						<View style={styles.text}>
							<AppText variant="body" numberOfLines={1}>
								{card.title}
							</AppText>
							<AppText variant="caption" numberOfLines={1}>
								{card.artistNames.join(", ")}
							</AppText>
						</View>
					</View>
					{slot(index + 1)}
				</Fragment>
			))}
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		list: { gap: spacing.xs },
		row: { flexDirection: "row", alignItems: "center" },
		grow: { flex: 1 },
		move: {
			width: metrics.hitTarget,
			height: metrics.hitTarget,
			alignItems: "center",
			justifyContent: "center",
		},
		card: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			padding: spacing.md,
			borderRadius: radius.md,
			backgroundColor: colors.surface2,
		},
		year: { color: colors.pink, minWidth: 52 },
		text: { flex: 1, gap: spacing.xxs },
		slot: {
			minHeight: metrics.hitTarget,
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "center",
			gap: spacing.xs,
			borderRadius: radius.md,
			borderWidth: 1,
			borderStyle: "dashed",
			borderColor: colors.accent,
		},
		slotSelected: {
			backgroundColor: colors.accent,
			borderStyle: "solid",
		},
		pressed: { opacity: opacity.pressed },
	});
