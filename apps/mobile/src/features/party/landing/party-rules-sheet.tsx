/**
 * How to play, from a party game's front door: Music Timeline's rules for its
 * default mode (the lobby shows the chosen mode's), Beat the Clock's steps as
 * its room menu shows them.
 */
import {
	getHitsterModeConfig,
	HITSTER_SETUP_DEFAULTS,
} from "@arcadeclub/core/hitster";
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { Sheet } from "../../../ui/sheet";
import { AppText } from "../../../ui/text";
import { RulesPanel } from "../../hitster/room/rules-panel";
import type { PartyGame } from "./party-landing-screen";

export function PartyRulesSheet({
	id,
	open,
	onClose,
}: {
	id: PartyGame;
	open: boolean;
	onClose: () => void;
}) {
	const { t } = useI18n();
	return (
		<Sheet
			open={open}
			title={t.party.landing.howToPlay}
			onClose={onClose}
			closeTestID="landing-rules-close"
		>
			<View style={styles.list}>
				{id === "hitster" ? (
					<RulesPanel
						config={getHitsterModeConfig(HITSTER_SETUP_DEFAULTS.mode)}
						target={HITSTER_SETUP_DEFAULTS.targetCards}
					/>
				) : (
					t.games.beatTheClock.howTo.map((step, index) => (
						<AppText key={step} variant="body">
							{`${index + 1}. ${step}`}
						</AppText>
					))
				)}
			</View>
			<Button label={t.party.showOnTv.done} onPress={onClose} />
		</Sheet>
	);
}

const styles = StyleSheet.create({
	list: { gap: spacing.md },
});
