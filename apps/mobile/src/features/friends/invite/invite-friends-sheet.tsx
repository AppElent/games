/** The host's sheet of people to invite to their room: friends first, then recent players. */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import { useMutation } from "convex/react";
import { useState } from "react";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { useI18n } from "../../../i18n";
import { Button } from "../../../ui/button";
import { Notice } from "../../../ui/notice";
import { Sheet } from "../../../ui/sheet";
import { AppText } from "../../../ui/text";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";
import { useSessionAction } from "../../sessions/use-session-action";
import { PeopleList } from "../components/people-list";
import { type Person, PersonRow } from "../components/person-row";
import { useFriendsOverview } from "../use-friends-overview";

type Invitee = Person & {
	key: string;
	target:
		| { playerId: Id<"playerProfiles"> }
		| { seatId: Id<"sessionParticipants"> };
};

export function InviteFriendsSheet({
	sessionId,
	onClose,
}: {
	sessionId: Id<"gameSessions">;
	onClose: () => void;
}) {
	const { t } = useI18n();
	const copy = t.profile.friends;
	const words = copy.invite;
	const { ready } = useBackendAuthReady();
	const overview = useFriendsOverview();
	const recent = useQuery(api.friends.recentPlayers, ready ? {} : "skip");
	const invite = useMutation(api.friends.invite);
	const action = useSessionAction();
	// What each invite answered: sent, or already in the room.
	const [invited, setInvited] = useState<
		ReadonlyMap<string, "sent" | "inRoom">
	>(new Map());
	const [sending, setSending] = useState<string | null>(null);

	const friends: Invitee[] = (overview?.friends ?? []).map((friend) => ({
		key: friend.playerId,
		name: friend.name,
		avatar: friend.avatar,
		hue: friend.hue,
		target: { playerId: friend.playerId },
	}));
	// A recent player who is a friend already shows under Friends.
	const others: Invitee[] = (recent ?? [])
		.filter((player) => !player.friend)
		.map((player) => ({
			key: player.seatId,
			name: player.name,
			avatar: player.avatar,
			hue: player.hue,
			target: { seatId: player.seatId },
		}));

	const send = async (person: Invitee) => {
		setSending(person.key);
		const answer = await action.run(() =>
			invite({ sessionId, ...person.target }),
		);
		setSending(null);
		if (answer) {
			setInvited((before) => new Map(before).set(person.key, answer));
		}
	};

	const rows = (people: Invitee[], prefix: string) =>
		people.map((person, index) => {
			const answer = invited.get(person.key);
			return (
				<PersonRow
					key={person.key}
					person={person}
					first={index === 0}
					testID={`${prefix}-${index}`}
				>
					{answer ? (
						<AppText variant="secondary">{words[answer]}</AppText>
					) : (
						<Button
							compact
							variant="secondary"
							label={words.send}
							busy={sending === person.key}
							disabled={sending !== null}
							onPress={() => void send(person)}
							testID={`${prefix}-send-${index}`}
						/>
					)}
				</PersonRow>
			);
		});

	return (
		<Sheet
			open
			title={words.title}
			closeLabel={words.close}
			onClose={onClose}
			closeTestID="invite-friends-close"
		>
			{friends.length === 0 && others.length === 0 ? (
				overview && recent ? (
					<AppText variant="secondary">{words.none}</AppText>
				) : null
			) : null}
			{friends.length > 0 ? (
				<PeopleList title={words.friends}>
					{rows(friends, "invite-friend-row")}
				</PeopleList>
			) : null}
			{others.length > 0 ? (
				<PeopleList title={words.recent}>
					{rows(others, "invite-recent-row")}
				</PeopleList>
			) : null}
			<Notice
				message={
					action.error ? gameErrorMessage(t, action.error, copy.failed) : null
				}
			/>
		</Sheet>
	);
}
