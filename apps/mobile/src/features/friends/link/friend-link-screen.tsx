/**
 * A friend link (`/friend?code=…&from=…`, the web page or its app form):
 * shows who sent it, then sends a friend request to them only once the
 * player chooses to, and says how it went. The server names the sharer only
 * for a code and player id that belong together (`friends.previewLink`); a
 * dead link and a block read the same. A link without `from`, shared before
 * links named their sharer, asks by code alone. Someone signed out is asked
 * to sign in first and comes back here.
 */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import {
	formatFriendCode,
	friendLinkCode,
	isFriendLinkFrom,
} from "@arcadeclub/core/friends";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Stack, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { returnAfterSignIn } from "../../../auth/return-target";
import { api } from "../../../convex/api";
import { fmt, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { CenteredState } from "../../../ui/centered-state";
import { Screen } from "../../../ui/screen";
import { AppText } from "../../../ui/text";
import { usePlayerIdentity } from "../../players/identity/use-player-identity";
import { Avatar } from "../../profile/avatar/avatar";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";
import { useSessionAction } from "../../sessions/use-session-action";

type Answer = "sent" | "friends" | "unknown" | "own" | "full";
type Preview = FunctionReturnType<typeof api.friends.previewLink>;
type Person = Extract<Preview, { state: "person" }>;

export function FriendLinkScreen({
	code,
	from,
}: {
	code: string | undefined;
	from?: string;
}) {
	const { t } = useI18n();
	const copy = t.profile.friends;
	const link = copy.link;
	const router = useRouter();
	const { isSignedIn, ready } = useBackendAuthReady();
	const { displayName } = usePlayerIdentity();
	const sendRequest = useMutation(api.friends.sendRequest);
	const previewLink = useMutation(api.friends.previewLink);
	const action = useSessionAction();
	const { run } = action;
	const [answer, setAnswer] = useState<Answer | null>(null);
	const [preview, setPreview] = useState<Preview | null>(null);
	// A link's code is exactly a code: one with more in it is incomplete.
	const linkCode = code === undefined ? null : friendLinkCode(code);
	const sharer = linkCode && from && isFriendLinkFrom(from) ? from : null;
	const headerOptions = useMemo(() => ({ title: link.title }), [link.title]);
	// Each look counts towards the hourly limit, so a screen looks once.
	const looked = useRef(false);

	useEffect(() => {
		if (!sharer || !linkCode || !ready || looked.current) return;
		looked.current = true;
		void run(() => previewLink({ code: linkCode, from: sharer })).then(
			(next) => {
				if (next) setPreview(next);
			},
		);
	}, [sharer, linkCode, ready, run, previewLink]);

	// Opening a link never sends it: the player chooses to.
	const send = () => {
		if (!linkCode) return;
		void run(() => sendRequest({ code: linkCode, displayName })).then(
			(next) => {
				if (next) setAnswer(next);
			},
		);
	};

	const toFriends = () => router.replace("/profile");
	const toFriendsAction = { label: link.toFriends, onPress: toFriends };
	const header = <Stack.Screen options={headerOptions} />;
	const state = (title: string) => (
		<>
			{header}
			<CenteredState title={title} action={toFriendsAction} />
		</>
	);

	if (!isSignedIn) {
		return (
			<>
				{header}
				<CenteredState
					title={link.signIn}
					action={{
						label: t.profile.me.signIn,
						onPress: () => {
							if (linkCode)
								returnAfterSignIn({
									pathname: "/friend",
									params: sharer
										? { code: linkCode, from: sharer }
										: { code: linkCode },
								});
							router.push("/sign-in");
						},
					}}
				/>
			</>
		);
	}
	if (!linkCode) return state(link.invalid);
	if (action.error)
		return state(gameErrorMessage(t, action.error, copy.failed));
	if (answer)
		return state(answer === "friends" ? link.nowFriends : link[answer]);
	if (action.busy || !ready) {
		return (
			<>
				{header}
				<CenteredState
					loading
					title={sharer && !preview ? link.checking : link.sending}
				/>
			</>
		);
	}
	if (!sharer) {
		return (
			<>
				{header}
				<Confirm
					question={fmt(link.confirm, { code: formatFriendCode(linkCode) })}
					send={link.send}
					cancel={link.cancel}
					onSend={send}
					onCancel={toFriends}
				/>
			</>
		);
	}
	if (!preview) {
		return (
			<>
				{header}
				<CenteredState loading title={link.checking} />
			</>
		);
	}
	if (preview.state !== "person") return state(link[preview.state]);
	if (preview.friends) {
		return state(fmt(link.alreadyFriends, { name: preview.name }));
	}
	return (
		<>
			{header}
			<Confirm
				person={preview}
				question={fmt(link.confirmPerson, { name: preview.name })}
				send={link.send}
				cancel={link.cancel}
				onSend={send}
				onCancel={toFriends}
			/>
		</>
	);
}

/**
 * Who the request goes to, and the explicit choice to send it or not. It
 * scrolls, so a long name at a large text size keeps both choices reachable.
 */
function Confirm({
	person,
	question,
	send,
	cancel,
	onSend,
	onCancel,
}: {
	person?: Person;
	question: string;
	send: string;
	cancel: string;
	onSend: () => void;
	onCancel: () => void;
}) {
	return (
		<Screen>
			{person ? (
				<View style={styles.person}>
					<Avatar
						name={person.name}
						avatar={person.avatar}
						hue={person.hue}
						size={72}
						testID="friend-link-avatar"
					/>
					<AppText variant="title" style={styles.center}>
						{person.name}
					</AppText>
				</View>
			) : null}
			<AppText variant="body" style={styles.center}>
				{question}
			</AppText>
			<View style={styles.actions}>
				<Button label={send} onPress={onSend} />
				<Button label={cancel} variant="secondary" onPress={onCancel} />
			</View>
		</Screen>
	);
}

const styles = StyleSheet.create({
	person: { alignItems: "center", gap: spacing.md, paddingTop: spacing.xl },
	center: { textAlign: "center" },
	actions: { gap: spacing.md },
});
