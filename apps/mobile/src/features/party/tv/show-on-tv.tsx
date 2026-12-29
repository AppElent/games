/**
 * Show on TV in a party room's lobby: a tonal TV button beside Share that
 * opens a sheet with the `/tv` address and the room code. Nothing to pair: a
 * TV, laptop or tablet opens the address and types the code
 * (designs/party-night/phone-room_final.md).
 */
import { siteAddress } from "@arcadeclub/core/reactions";
import { formatJoinCode } from "@arcadeclub/core/sessions";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { env } from "../../../env";
import { fmt, useI18n } from "../../../i18n";
import { APP_LINK_HOST } from "../../../lib/app-links";
import { radius, spacing, useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { Icon } from "../../../ui/icon";
import { Sheet } from "../../../ui/sheet";
import { AppText } from "../../../ui/text";

/**
 * The TV address on this build's web: staging and preview builds point at
 * their own web (`EXPO_PUBLIC_WEB_ORIGIN`). A local build without one (unset
 * or empty) names the production site, the web the app's links belong to.
 */
export const TV_ADDRESS = siteAddress(
	env.webOrigin || `https://${APP_LINK_HOST}`,
	"/tv",
);

export function ShowOnTvButton({
	code,
	music = false,
}: {
	code: string;
	/** Music Timeline: the music still plays from the host's phone. */
	music?: boolean;
}) {
	const { t } = useI18n();
	const tokens = useTokens();
	const copy = t.party.showOnTv;
	const [open, setOpen] = useState(false);
	return (
		<>
			<Button
				variant="secondary"
				compact
				label={copy.button}
				accessibilityLabel={copy.buttonLabel}
				icon={<Icon ios="tv" android="tv" size={18} color={tokens.accent} />}
				onPress={() => setOpen(true)}
				testID="show-on-tv"
			/>
			<ShowOnTvSheet
				open={open}
				code={code}
				music={music}
				onClose={() => setOpen(false)}
			/>
		</>
	);
}

/** The one line under the lobby's buttons: where to go and what to type. */
export function ShowOnTvLine({ code }: { code: string }) {
	const { t } = useI18n();
	const colors = useTokens();
	return (
		<View
			style={[styles.row, styles.inset, { backgroundColor: colors.surface2 }]}
		>
			<Icon ios="tv" android="tv" size={20} color={colors.accent} />
			<AppText variant="caption" style={styles.grow} testID="show-on-tv-line">
				{fmt(t.party.showOnTv.instruction, {
					address: TV_ADDRESS,
					code: formatJoinCode(code),
				})}
			</AppText>
		</View>
	);
}

export function ShowOnTvSheet({
	open,
	code,
	music,
	onClose,
}: {
	open: boolean;
	code: string;
	music: boolean;
	onClose: () => void;
}) {
	const { t } = useI18n();
	const tokens = useTokens();
	const copy = t.party.showOnTv;
	const inset = [styles.inset, { backgroundColor: tokens.surface2 }];
	return (
		<Sheet
			open={open}
			title={copy.title}
			onClose={onClose}
			closeTestID="show-on-tv-close"
		>
			<AppText variant="secondary">{copy.body}</AppText>
			<View style={inset}>
				<AppText variant="caption">{copy.address}</AppText>
				<AppText variant="heading" selectable testID="show-on-tv-address">
					{TV_ADDRESS}
				</AppText>
			</View>
			<View style={inset}>
				<AppText variant="caption">{copy.code}</AppText>
				<AppText variant="code" selectable testID="show-on-tv-code">
					{formatJoinCode(code)}
				</AppText>
			</View>
			{music ? (
				<View style={styles.row}>
					<View style={[styles.icon, { backgroundColor: tokens.pinkDim }]}>
						<Icon
							ios="music.note"
							android="music_note"
							size={20}
							color={tokens.pink}
						/>
					</View>
					<AppText variant="secondary" style={styles.grow}>
						{copy.musicNote}
					</AppText>
				</View>
			) : null}
			<Button label={copy.done} onPress={onClose} testID="show-on-tv-done" />
		</Sheet>
	);
}

const styles = StyleSheet.create({
	center: { textAlign: "center" },
	inset: {
		borderRadius: radius.md,
		paddingVertical: spacing.md,
		paddingHorizontal: spacing.lg,
		gap: spacing.xs,
	},
	row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
	icon: {
		width: 40,
		height: 40,
		borderRadius: radius.pill,
		alignItems: "center",
		justifyContent: "center",
	},
	grow: { flex: 1 },
});
