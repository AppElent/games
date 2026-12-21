import {
	formatWhatsNewDate,
	type WhatsNewItem,
	type WhatsNewRelease,
	type WhatsNewScreenshot,
} from "@arcadeclub/core/whats-new";
import * as WebBrowser from "expo-web-browser";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { fmt, type Locale, type Messages, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
} from "../../../theme";
import { AppText } from "../../../ui/text";

/** "Version 1.1.0", or "On the web" for a web-only release. */
export function releaseName(
	release: WhatsNewRelease,
	copy: Messages["whatsNew"],
): string {
	return release.version
		? fmt(copy.version, { version: release.version })
		: copy.webRelease;
}

/** A release's updates, newest first, each under its date. */
export function ReleaseBody({ release }: { release: WhatsNewRelease }) {
	const { t, locale } = useI18n();
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.updates}>
			{release.updates.map((update, i) => (
				<View
					// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
					key={i}
					style={[styles.update, i > 0 && styles.divided]}
				>
					<Pressable
						accessibilityRole="link"
						accessibilityHint={t.profile.opensInBrowser}
						onPress={() => {
							// A browser that will not open leaves the release as it is.
							WebBrowser.openBrowserAsync(release.page[locale]).catch(
								() => undefined,
							);
						}}
						style={styles.dateLink}
						testID={`whats-new-update-link-${release.id}-${i}`}
					>
						<AppText variant="label" style={styles.dateText}>
							{formatWhatsNewDate(update.date, locale)}
						</AppText>
					</Pressable>
					{update.new.map((item, j) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
						<NewItem key={j} item={item} locale={locale} />
					))}
					{update.fixed.length > 0 ? (
						<View style={styles.fixed}>
							<AppText variant="heading">{t.whatsNew.fixedHeading}</AppText>
							{update.fixed.map((line, k) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
								<View key={k} style={styles.bullet}>
									<AppText variant="secondary" importantForAccessibility="no">
										•
									</AppText>
									<AppText variant="secondary" style={styles.bulletText}>
										{line[locale]}
									</AppText>
								</View>
							))}
						</View>
					) : null}
				</View>
			))}
		</View>
	);
}

function NewItem({ item, locale }: { item: WhatsNewItem; locale: Locale }) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.item}>
			<AppText variant="heading">{item.title[locale]}</AppText>
			<AppText variant="secondary">{item.body[locale]}</AppText>
			{item.screenshots.length > 0 ? (
				<View style={styles.shots}>
					{item.screenshots.map((shot) => (
						<Screenshot key={shot.url} shot={shot} locale={locale} />
					))}
				</View>
			) : null}
		</View>
	);
}

/** Laid out at the image's own aspect ratio before it loads. */
function Screenshot({
	shot,
	locale,
}: {
	shot: WhatsNewScreenshot;
	locale: Locale;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<Image
			source={{ uri: shot.url }}
			accessible
			accessibilityRole="image"
			accessibilityLabel={shot.alt[locale]}
			resizeMode="contain"
			style={[styles.shot, { aspectRatio: shot.width / shot.height }]}
		/>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		updates: { gap: spacing.lg },
		update: { gap: spacing.md },
		divided: {
			paddingTop: spacing.lg,
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.border,
		},
		dateLink: {
			minHeight: metrics.hitTarget,
			justifyContent: "center",
			alignSelf: "flex-start",
		},
		dateText: { textDecorationLine: "underline" },
		item: { gap: spacing.xs },
		shots: {
			flexDirection: "row",
			alignItems: "flex-start",
			gap: spacing.sm,
			marginTop: spacing.sm,
		},
		shot: {
			flex: 1,
			borderRadius: radius.md,
			backgroundColor: colors.bg,
		},
		fixed: { gap: spacing.xs },
		bullet: { flexDirection: "row", gap: spacing.sm },
		bulletText: { flex: 1 },
	});
