import { formatJoinCode } from "@arcadeclub/core/sessions";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import type { Id } from "../../../convex/api";
import { useI18n } from "../../../i18n";
import { spacing, useAccessibilityTextSize } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { AppText } from "../../../ui/text";
import { InviteFriendButton } from "../../friends/invite/invite-friend-button";
import { InviteQr } from "../../sessions/host/invite-qr";
import { shareInvite } from "../../sessions/host/share-invite";
import { webJoinUrl } from "../../sessions/session-links";
import { ShowOnTvButton, ShowOnTvLine } from "../tv/show-on-tv";

export function RoomInvite({
	code,
	sessionId,
	music = false,
}: {
	code: string;
	sessionId: Id<"gameSessions">;
	music?: boolean;
}) {
	const { t } = useI18n();
	const [qr, setQr] = useState(false);
	const stacked = useAccessibilityTextSize();
	const clock = t.games.beatTheClock;
	return (
		<>
			<Card>
				<View style={styles.content}>
					<AppText variant="label">
						{t.common.session.roomCode.toUpperCase()}
					</AppText>
					<AppText
						variant="code"
						selectable
						testID={music ? "hitster-room-code" : "clock-room-code"}
					>
						{formatJoinCode(code)}
					</AppText>
					<View style={[styles.actions, stacked && styles.stack]}>
						<Button
							compact
							variant="secondary"
							label={
								music ? t.games.hitster.hostView.shareCode : clock.lobby.share
							}
							onPress={() =>
								void shareInvite(
									t,
									music ? t.catalog.hitster.title : clock.title,
									{ code },
								)
							}
							testID={music ? "hitster-share-code" : "clock-share"}
							style={!stacked ? styles.grow : undefined}
						/>
						<Button
							compact
							variant="secondary"
							label="QR"
							accessibilityLabel={t.common.joinPanel.scanQrLabel}
							onPress={() => setQr(!qr)}
							testID="room-qr"
						/>
						<ShowOnTvButton code={code} music={music} />
					</View>
					{qr ? (
						<InviteQr value={webJoinUrl({ code }) ?? code} size={176} />
					) : null}
					<View style={styles.stretch}>
						<InviteFriendButton
							sessionId={sessionId}
							testID={music ? "hitster-invite-friend" : "clock-invite-friend"}
						/>
					</View>
				</View>
			</Card>
			<ShowOnTvLine code={code} />
		</>
	);
}
const styles = StyleSheet.create({
	content: { alignItems: "center", gap: spacing.sm },
	actions: { flexDirection: "row", alignSelf: "stretch", gap: spacing.xs },
	stack: { flexDirection: "column" },
	grow: { flex: 1, paddingHorizontal: spacing.xs },
	stretch: { alignSelf: "stretch" },
});
