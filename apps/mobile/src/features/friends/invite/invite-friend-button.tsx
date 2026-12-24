/**
 * The host's "Invite a friend" in a lobby: a sheet of friends and the people
 * the host last finished a game with, each with Invite. An invite shows in
 * their Profile until the room closes.
 */
import { useState } from "react";
import type { Id } from "../../../convex/api";
import { useI18n } from "../../../i18n";
import { useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { Icon } from "../../../ui/icon";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";
import { InviteFriendsSheet } from "./invite-friends-sheet";

export function InviteFriendButton({
	sessionId,
	testID = "invite-friend",
}: {
	sessionId: Id<"gameSessions">;
	testID?: string;
}) {
	const { t } = useI18n();
	const tokens = useTokens();
	const { isSignedIn } = useBackendAuthReady();
	const [open, setOpen] = useState(false);
	// Only an account hosts online, and invites go between accounts.
	if (!isSignedIn) return null;
	return (
		<>
			<Button
				variant="secondary"
				label={t.profile.friends.invite.action}
				icon={
					<Icon
						ios="person.2"
						android="group_add"
						size={18}
						color={tokens.accent}
					/>
				}
				onPress={() => setOpen(true)}
				testID={testID}
			/>
			{open ? (
				<InviteFriendsSheet
					sessionId={sessionId}
					onClose={() => setOpen(false)}
				/>
			) : null}
		</>
	);
}
