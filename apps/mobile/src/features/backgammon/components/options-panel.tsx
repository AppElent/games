import type { BackgammonOptions } from "@arcadeclub/core/backgammon-local";
/**
 * Toggles for the board helpers. Local play offers all four; online play
 * leaves out auto-roll, since a roll is a server action.
 */
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { metrics, spacing, useTokens } from "../../../theme";
import { Card } from "../../../ui/card";
import { AppText } from "../../../ui/text";
import { Toggle } from "../../../ui/toggle";

type Key = keyof BackgammonOptions;

const OPTION_MESSAGE = {
	showNumbers: "optionShowNumbers",
	autoRoll: "optionAutoRoll",
	autoSwitchTurn: "optionAutoSwitchTurn",
	autoCombine: "optionAutoCombine",
	doublingCube: "optionDoublingCube",
} as const satisfies Record<Key, string>;

export function OptionsPanel<K extends Key>({
	options,
	keys,
	locked = [],
	onChange,
}: {
	options: Pick<BackgammonOptions, K>;
	keys: readonly K[];
	/** Shown but not changeable now, such as the cube once it is in play. */
	locked?: readonly K[];
	onChange: (key: K, value: boolean) => void;
}) {
	const { t } = useI18n();
	const tokens = useTokens();
	const copy = t.games.backgammon.board;
	return (
		<Card>
			<AppText variant="label">{copy.optionsHeading.toUpperCase()}</AppText>
			{keys.map((key) => (
				<View key={key} style={styles.row}>
					<View style={styles.grow}>
						<AppText variant="secondary" tone="default">
							{copy[OPTION_MESSAGE[key]]}
						</AppText>
						{locked.includes(key) ? (
							<AppText variant="caption">
								{t.games.backgammon.cube.optionLocked}
							</AppText>
						) : null}
					</View>
					<Toggle
						value={options[key]}
						disabled={locked.includes(key)}
						onValueChange={(value) => onChange(key, value)}
						trackColor={{ true: tokens.accent, false: tokens.surface2 }}
						accessibilityLabel={copy[OPTION_MESSAGE[key]]}
						testID={`bg-option-${key}`}
					/>
				</View>
			))}
		</Card>
	);
}

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.md,
		minHeight: metrics.hitTarget,
	},
	grow: { flex: 1 },
});
