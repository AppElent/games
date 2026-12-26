/** Invites to rooms that still take players: who asked, to what, Join or Dismiss. */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import { recentGameName } from "@arcadeclub/core/profile-text";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { Button } from "../../../ui/button";
import { Notice } from "../../../ui/notice";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";
import { useSessionAction } from "../../sessions/use-session-action";
import { PeopleList } from "../components/people-list";
import { PersonRow } from "../components/person-row";

export function InvitesList() {
	const { t } = useI18n();
	const copy = t.profile.friends;
	const router = useRouter();
	const { ready } = useBackendAuthReady();
	const invites = useQuery(api.friends.invites, ready ? {} : "skip");
	const dismiss = useMutation(api.friends.dismissInvite);
	const action = useSessionAction();
	if (!invites || invites.length === 0) return null;
	return (
		<>
			<PeopleList title={copy.invites.title}>
				{invites.map((invite, index) => (
					<PersonRow
						key={invite.inviteId}
						person={invite.from}
						detail={fmt(copy.invites.from, {
							name: invite.from.name,
							game: recentGameName(t, invite.gameType, invite.variant ?? null),
						})}
						first={index === 0}
						testID={`friends-invite-${index}`}
					>
						<Button
							compact
							label={copy.invites.join}
							onPress={() =>
								router.push({
									pathname: "/join",
									params: { code: invite.joinCode },
								})
							}
							testID={`friends-invite-join-${index}`}
						/>
						<Button
							compact
							variant="plain"
							label={copy.invites.dismiss}
							disabled={action.busy}
							onPress={() =>
								void action.run(() => dismiss({ inviteId: invite.inviteId }))
							}
							testID={`friends-invite-dismiss-${index}`}
						/>
					</PersonRow>
				))}
			</PeopleList>
			<Notice
				message={
					action.error ? gameErrorMessage(t, action.error, copy.failed) : null
				}
			/>
		</>
	);
}
