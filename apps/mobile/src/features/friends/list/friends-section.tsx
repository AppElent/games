/**
 * Profile's Friends section for an account: requests to answer, requests
 * sent, friends with the room they are playing in (Join while it still takes
 * players, Play while a table shared with them waits on this player's move),
 * invites to rooms, and whether friends see this player's daily
 * times. With nobody yet, it asks to share the friend link.
 */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import {
	friendRoomInvite,
	liveFriendRoom,
	type TurnGameType,
} from "@arcadeclub/core/friends";
import { recentGameName } from "@arcadeclub/core/profile-text";
import { useMutation } from "convex/react";
import { type Href, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { fmt, useI18n } from "../../../i18n";
import { metrics, spacing, useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { Icon } from "../../../ui/icon";
import { Notice } from "../../../ui/notice";
import { SwitchRow } from "../../../ui/switch-row";
import { AppText } from "../../../ui/text";
import { usePlayerIdentity } from "../../players/identity/use-player-identity";
import { usePresenceNow } from "../../sessions/room/use-presence-now";
import { useSessionAction } from "../../sessions/use-session-action";
import { AddFriendSheet } from "../add/add-friend-sheet";
import { PeopleList } from "../components/people-list";
import { PersonRow } from "../components/person-row";
import { shareFriendLink } from "../friend-links";
import { useFriendsLive, useFriendsOverview } from "../use-friends-overview";
import { InvitesList } from "./invites-list";

type PlayerId = Id<"playerProfiles">;

export function FriendsSection() {
	const { t } = useI18n();
	const copy = t.profile.friends;
	const tokens = useTokens();
	const router = useRouter();
	const overview = useFriendsOverview();
	const live = useFriendsLive();
	const now = usePresenceNow();
	const { displayName } = usePlayerIdentity();
	const action = useSessionAction();
	const respond = useMutation(api.friends.respond);
	const remove = useMutation(api.friends.remove);
	const block = useMutation(api.friends.block);
	const setShare = useMutation(api.friends.setShareDailyTimes);
	const ensureCode = useMutation(api.friends.ensureCode);
	const [adding, setAdding] = useState(false);

	if (!overview) return null;
	const { friends, incoming, outgoing } = overview;
	const nobody =
		friends.length === 0 && incoming.length === 0 && outgoing.length === 0;

	const shareLink = () =>
		void action.run(async () => {
			const code = overview.code ?? (await ensureCode({ displayName }));
			await shareFriendLink(t, code);
		});

	/** Block a friend or requester, or remove a friend (`removable`). */
	const openMenu = (
		person: { playerId: PlayerId; name: string },
		removable: boolean,
	) =>
		Alert.alert(fmt(copy.more, { name: person.name }), undefined, [
			...(removable
				? [
						{
							text: copy.remove,
							onPress: () =>
								void action.run(() => remove({ playerId: person.playerId })),
						},
					]
				: []),
			{
				text: copy.block,
				style: "destructive",
				onPress: () => confirmBlock(person.playerId, person.name),
			},
			{ text: t.common.actions.cancel, style: "cancel" },
		]);

	const more = (
		person: { playerId: PlayerId; name: string },
		removable: boolean,
		testID: string,
	) => (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={fmt(copy.more, { name: person.name })}
			onPress={() => openMenu(person, removable)}
			hitSlop={4}
			style={styles.more}
			testID={testID}
		>
			<Icon
				ios="ellipsis"
				android="more_horiz"
				size={18}
				color={tokens.textMuted}
			/>
		</Pressable>
	);

	const confirmBlock = (playerId: PlayerId, name: string) =>
		Alert.alert(fmt(copy.blockConfirm, { name }), undefined, [
			{ text: t.common.actions.cancel, style: "cancel" },
			{
				text: copy.block,
				style: "destructive",
				onPress: () => void action.run(() => block({ playerId })),
			},
		]);

	return (
		<View style={styles.section}>
			<View style={styles.head}>
				<AppText variant="label" accessibilityRole="header" style={styles.grow}>
					{(friends.length > 0
						? fmt(copy.titleCount, { count: friends.length })
						: copy.title
					).toUpperCase()}
				</AppText>
				<Button
					variant="plain"
					compact
					label={copy.add}
					icon={
						<Icon
							ios="person.badge.plus"
							android="person_add"
							size={18}
							color={tokens.accent}
						/>
					}
					onPress={() => setAdding(true)}
					testID="friends-add"
				/>
			</View>
			<InvitesList />
			{nobody ? (
				<Card>
					<AppText variant="heading">{copy.emptyTitle}</AppText>
					<AppText variant="secondary">{copy.emptyBody}</AppText>
					<Button
						variant="secondary"
						label={copy.shareLink}
						busy={action.busy}
						onPress={shareLink}
						testID="friends-share-link"
					/>
				</Card>
			) : (
				<PeopleList>
					{incoming.map((person, index) => (
						<PersonRow
							key={person.playerId}
							person={person}
							detail={copy.wantsToBeFriends}
							first={index === 0}
							testID={`friends-incoming-${index}`}
						>
							<Button
								compact
								label={copy.accept}
								disabled={action.busy}
								onPress={() =>
									void action.run(() =>
										respond({
											playerId: person.playerId,
											accept: true,
											displayName,
										}),
									)
								}
								testID={`friends-accept-${index}`}
							/>
							<Button
								compact
								variant="plain"
								label={copy.decline}
								disabled={action.busy}
								onPress={() =>
									void action.run(() =>
										respond({
											playerId: person.playerId,
											accept: false,
											displayName,
										}),
									)
								}
								testID={`friends-decline-${index}`}
							/>
							{more(person, false, `friends-incoming-more-${index}`)}
						</PersonRow>
					))}
					{friends.map((friend, index) => {
						const state = live?.find((row) => row.playerId === friend.playerId);
						const room = liveFriendRoom(state?.room ?? null, now);
						const turn = state?.yourTurn ?? null;
						const turnRoute = turn ? turnHref(turn) : null;
						const game = room
							? recentGameName(t, room.gameType, room.variant ?? null)
							: null;
						const invite = friendRoomInvite(room);
						return (
							<PersonRow
								key={friend.playerId}
								person={friend}
								detail={
									turn && turnRoute
										? fmt(copy.yourTurn, {
												game: recentGameName(t, turn.gameType, turn.variant),
											})
										: game
											? fmt(copy.playing, { game })
											: copy.noRoom
								}
								onOpen={turnRoute ? () => router.push(turnRoute) : undefined}
								first={incoming.length === 0 && index === 0}
								testID={`friends-friend-${index}`}
							>
								{invite ? (
									<Button
										compact
										variant="secondary"
										label={copy.join}
										onPress={() =>
											router.push({
												pathname: "/join",
												params: invite,
											})
										}
										testID={`friends-join-${index}`}
									/>
								) : null}
								{more(friend, true, `friends-more-${index}`)}
							</PersonRow>
						);
					})}
					{outgoing.map((person, index) => (
						<PersonRow
							key={person.playerId}
							person={person}
							detail={copy.requested}
							first={
								incoming.length === 0 && friends.length === 0 && index === 0
							}
							testID={`friends-outgoing-${index}`}
						>
							<Button
								compact
								variant="plain"
								label={copy.cancelRequest}
								disabled={action.busy}
								onPress={() =>
									void action.run(() => remove({ playerId: person.playerId }))
								}
								testID={`friends-cancel-${index}`}
							/>
						</PersonRow>
					))}
				</PeopleList>
			)}
			<Notice
				message={
					action.error ? gameErrorMessage(t, action.error, copy.failed) : null
				}
			/>
			<SwitchRow
				label={copy.shareTimes}
				hint={copy.shareTimesBody}
				value={overview.shareDailyTimes}
				onChange={(share) => void action.run(() => setShare({ share }))}
				testID="friends-share-times"
			/>
			<AddFriendSheet
				open={adding}
				code={overview.code}
				onClose={() => setAdding(false)}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	section: { gap: spacing.md },
	head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
	grow: { flex: 1 },
	more: {
		minWidth: metrics.hitTarget,
		minHeight: metrics.hitTarget,
		alignItems: "center",
		justifyContent: "center",
	},
});

/**
 * The screen a friend row's "Your turn" opens; none for a game the phone
 * does not offer (chess, connect four), whose turn it then leaves unsaid.
 */
function turnHref(turn: {
	gameType: TurnGameType;
	sessionId: string;
}): Href | null {
	const params = { sessionId: turn.sessionId };
	switch (turn.gameType) {
		case "card-games":
			return { pathname: "/cards/table/[sessionId]", params };
		case "dice-games":
			return { pathname: "/dice/table/[sessionId]", params };
		case "backgammon":
			return { pathname: "/backgammon/online/[sessionId]", params };
		default:
			return null;
	}
}
