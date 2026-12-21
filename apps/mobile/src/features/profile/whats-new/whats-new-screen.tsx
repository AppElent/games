/** Profile → What's new: the releases the feed lists for this phone (APP-1957). */
import {
	listedReleases,
	runningRelease,
	WHATS_NEW_PAGE,
	type WhatsNewFeed,
} from "@arcadeclub/core/whats-new";
import { Stack } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { Screen } from "../../../ui/screen";
import { AppText } from "../../../ui/text";
import { ReleaseBody, releaseName } from "./release-view";
import { phoneReader, useWhatsNew } from "./use-whats-new";

export function WhatsNewScreen() {
	const { t, locale } = useI18n();
	const copy = t.whatsNew;
	const tokens = useTokens();
	const state = useWhatsNew();
	const open = (url: string) => {
		// A browser that will not open leaves the list as it is.
		WebBrowser.openBrowserAsync(url).catch(() => undefined);
	};

	return (
		<>
			<Stack.Screen options={{ title: copy.title, headerLargeTitle: false }} />
			<Screen>
				{state.status === "loading" ? (
					<View style={styles.loading}>
						<ActivityIndicator
							color={tokens.accent}
							accessibilityLabel={copy.loading}
						/>
					</View>
				) : state.status === "failed" ? (
					<Card>
						<AppText variant="heading">{copy.unavailableTitle}</AppText>
						<AppText variant="secondary">{copy.unavailable}</AppText>
						<Button
							variant="secondary"
							label={copy.open}
							accessibilityHint={t.profile.opensInBrowser}
							onPress={() => open(WHATS_NEW_PAGE[locale])}
							testID="whats-new-open-page"
						/>
					</Card>
				) : (
					<>
						<Releases feed={state.feed} />
						<Button
							variant="secondary"
							label={copy.everything}
							accessibilityHint={t.profile.opensInBrowser}
							onPress={() => open(state.feed.page[locale])}
							testID="whats-new-open-page"
						/>
					</>
				)}
			</Screen>
		</>
	);
}

function Releases({ feed }: { feed: WhatsNewFeed }) {
	const copy = useI18n().t.whatsNew;
	const running = runningRelease(feed, phoneReader());
	const releases = listedReleases(feed, phoneReader());
	if (releases.length === 0)
		return <AppText variant="secondary">{copy.empty}</AppText>;
	return releases.map((release) => {
		const name = releaseName(release, copy);
		return (
			<View key={release.id} style={styles.section}>
				<AppText variant="label" accessibilityRole="header">
					{(release === running
						? `${name} · ${copy.current}`
						: name
					).toUpperCase()}
				</AppText>
				<Card>
					<ReleaseBody release={release} />
				</Card>
			</View>
		);
	});
}

const styles = StyleSheet.create({
	loading: { paddingVertical: spacing.xxxl, alignItems: "center" },
	section: { gap: spacing.md },
});
