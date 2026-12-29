/** The ways a gin knock can lay a hand open, to pick one before knocking. */
import type { GinArrangement } from "@arcadeclub/core/cards/gin";
import { cardName } from "@arcadeclub/core/cards/table-view";
import { Pressable, StyleSheet, View } from "react-native";
import { haptics } from "../../../feedback/haptics";
import { fmt, plural, useI18n } from "../../../i18n";
import {
	opacity,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
} from "../../../theme";
import { Button } from "../../../ui/button";
import { Sheet } from "../../../ui/sheet";
import { AppText } from "../../../ui/text";
import { DeadwoodView, Fan } from "./melds";

const CARD = 34;
const STEP = 19;

export function GinMeldChoice({
	open,
	arrangements,
	choice,
	onChoose,
	onKnock,
	onClose,
	pending,
	error,
}: {
	open: boolean;
	arrangements: readonly GinArrangement[];
	choice: number;
	onChoose: (index: number) => void;
	onKnock: () => void;
	onClose: () => void;
	pending: boolean;
	/** Why the last knock was refused, shown here so the sheet doesn't hide it. */
	error: string;
}) {
	const { t, locale } = useI18n();
	const cards = t.games.cards;
	const styles = useThemedStyles(createStyles);
	const names = (list: readonly string[]) =>
		list.map((card) => cardName(cards, card)).join(", ");
	return (
		<Sheet open={open} title={cards.gin.chooseMelds} onClose={onClose}>
			<AppText variant="secondary">{cards.gin.chooseMeldsHint}</AppText>
			<View
				accessibilityRole="radiogroup"
				accessibilityLabel={cards.gin.chooseMelds}
				style={styles.list}
				testID="cards-meld-choice"
			>
				{arrangements.map((arrangement, index) => {
					const selected = index === choice;
					const title = fmt(
						plural(locale, arrangement.points, cards.gin.arrangement),
						{ n: index + 1 },
					);
					const label = [
						title,
						...arrangement.melds.map((meld) => names(meld.cards)),
						`${cards.gin.deadwoodLabel}: ${names(arrangement.deadwood)}`,
					].join(". ");
					return (
						<Pressable
							// biome-ignore lint/suspicious/noArrayIndexKey: the options are fixed while the sheet is open.
							key={index}
							accessibilityRole="radio"
							accessibilityState={{ selected, disabled: pending }}
							accessibilityLabel={label}
							disabled={pending}
							onPress={() => {
								haptics.selectionChanged();
								onChoose(index);
							}}
							testID={`cards-meld-choice-${index}`}
							style={({ pressed }) => [
								styles.option,
								selected && styles.selected,
								pressed && styles.pressed,
							]}
						>
							<AppText variant="caption">{title}</AppText>
							<View style={styles.cards}>
								{arrangement.melds.map((meld) => (
									<Fan
										key={meld.cards.join()}
										cards={meld.cards}
										width={CARD}
										step={STEP}
									/>
								))}
								{arrangement.deadwood.length > 0 ? (
									<DeadwoodView
										cards={arrangement.deadwood}
										cardWidth={CARD}
										label={names(arrangement.deadwood)}
									/>
								) : null}
							</View>
						</Pressable>
					);
				})}
			</View>
			{error ? (
				<AppText
					variant="secondary"
					accessibilityRole="alert"
					testID="cards-meld-choice-error"
				>
					{error}
				</AppText>
			) : null}
			<Button
				label={cards.gin.knockWithMelds}
				disabled={pending}
				onPress={() => {
					haptics.moveMade();
					onKnock();
				}}
				testID="cards-meld-choice-knock"
			/>
		</Sheet>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		list: { gap: spacing.sm },
		option: {
			gap: spacing.xs,
			padding: spacing.md,
			borderRadius: radius.md,
			backgroundColor: colors.surface,
			borderWidth: StyleSheet.hairlineWidth,
			borderColor: colors.borderStrong,
		},
		selected: { borderColor: colors.accent, backgroundColor: colors.accentDim },
		pressed: { opacity: opacity.pressed },
		cards: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
	});
