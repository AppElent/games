/**
 * The release this phone runs, shown once after an update (APP-1957).
 *
 * Mounted on Play: it opens only while Play is on screen, and steps aside
 * when a deep link or a tap moves away from Play, so it never covers a game,
 * a join or sign-in. The release is marked seen before the sheet
 * opens, so a sheet swiped away does not come back. Offline, a feed without
 * this version, or a version not in the App Store yet shows nothing.
 */
import {
	releaseToAnnounce,
	seenReleaseKey,
	type WhatsNewRelease,
} from "@arcadeclub/core/whats-new";
import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useI18n } from "../../../i18n";
import {
	readText,
	STORAGE_KEYS,
	writeText,
} from "../../../storage/local-store";
import { Button } from "../../../ui/button";
import { Sheet } from "../../../ui/sheet";
import { AppText } from "../../../ui/text";
import { ReleaseBody, releaseName } from "./release-view";
import { loadWhatsNew, phoneReader } from "./use-whats-new";

/** One look per launch, however often Play comes back into focus. */
let checked = false;

/** Test seam. */
export function resetReleaseSheetForTests() {
	checked = false;
}

export function ReleaseSheet() {
	const { t } = useI18n();
	const copy = t.whatsNew;
	const focused = useIsFocused();
	const router = useRouter();
	const [release, setRelease] = useState<WhatsNewRelease | null>(null);

	useEffect(() => {
		if (!focused || checked) return;
		let live = true;
		void loadWhatsNew().then((feed) => {
			if (!live || checked || !feed) return;
			checked = true;
			const next = releaseToAnnounce(
				feed,
				phoneReader(),
				readText(STORAGE_KEYS.whatsNewSeen),
			);
			// Not shown at all is better than shown on every launch.
			if (next && writeText(STORAGE_KEYS.whatsNewSeen, seenReleaseKey(next)))
				setRelease(next);
		});
		return () => {
			live = false;
		};
	}, [focused]);

	const close = () => setRelease(null);
	return (
		<Sheet
			open={release !== null && focused}
			title={copy.noticeTitle}
			closeTestID="whats-new-sheet-close"
			onClose={close}
		>
			{release ? (
				<>
					<AppText variant="label">{releaseName(release, copy)}</AppText>
					<ReleaseBody release={release} />
				</>
			) : null}
			<Button
				variant="secondary"
				label={copy.allReleases}
				onPress={() => {
					close();
					router.push("/profile/whats-new");
				}}
				testID="whats-new-all-releases"
			/>
		</Sheet>
	);
}
