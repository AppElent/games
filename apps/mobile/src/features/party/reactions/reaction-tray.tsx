/**
 * The five reactions along the bottom of a party room. It rests for the 2 s
 * cooldown after a tap, and stays off, with a line saying why, while this
 * phone can see a secret the room cannot (the DJ's song, the clock's words).
 */
import { REACTION_EMOJI, type ReactionEmoji } from "@arcadeclub/core/reactions";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fmt, useI18n } from "../../../i18n";
import {
	metrics,
	opacity,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
} from "../../../theme";
import { AppText } from "../../../ui/text";

export function ReactionTray({
	secret,
	cooling,
	onSend,
}: {
	/** This phone sees something the room may not yet. */
	secret: boolean;
	/** Just sent one: wait out the cooldown. */
	cooling: boolean;
	onSend: (emoji: ReactionEmoji) => void;
}) {
	const { t } = useI18n();
	const s = useThemedStyles(createStyles);
	const insets = useSafeAreaInsets();
	const copy = t.party.reactions;
	const off = secret || cooling;
	return (
		<View
			style={[s.tray, { paddingBottom: insets.bottom + spacing.sm }]}
			testID="reaction-tray"
		>
			{secret ? (
				<AppText variant="caption" style={s.center} testID="reaction-secret">
					{copy.secret}
				</AppText>
			) : null}
			<View
				style={s.row}
				accessibilityRole="toolbar"
				accessibilityLabel={copy.tray}
			>
				{REACTION_EMOJI.map((emoji) => (
					<Pressable
						key={emoji}
						accessibilityRole="button"
						accessibilityLabel={fmt(copy.send, { emoji })}
						accessibilityState={{ disabled: off }}
						disabled={off}
						onPress={() => onSend(emoji)}
						style={({ pressed }) => [s.key, pressed && s.pressed, off && s.off]}
						testID={`react-${emoji}`}
					>
						<AppText variant="title" maxFontSizeMultiplier={1.2}>
							{emoji}
						</AppText>
					</Pressable>
				))}
			</View>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		tray: {
			backgroundColor: colors.surface,
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.border,
			paddingTop: spacing.sm,
			paddingHorizontal: metrics.screenGutter,
			gap: spacing.xs,
		},
		row: {
			flexDirection: "row",
			justifyContent: "space-between",
			width: "100%",
			maxWidth: metrics.contentMaxWidth,
			alignSelf: "center",
		},
		key: {
			minWidth: metrics.hitTarget + spacing.sm,
			minHeight: metrics.hitTarget + spacing.sm,
			borderRadius: radius.pill,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.surface2,
		},
		pressed: { opacity: opacity.pressed },
		off: { opacity: opacity.disabled },
		center: { textAlign: "center" },
	});
