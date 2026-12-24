/**
 * A friend link (`/friend?code=…`, the web page or its app form): asks
 * before sending a friend request to the code's owner, then says how it
 * went. Someone signed out is asked to sign in first and comes back here.
 */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import {
	formatFriendCode,
	isFriendCode,
	normalizeFriendCode,
} from "@arcadeclub/core/friends";
import { useMutation } from "convex/react";
import { Stack, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { returnAfterSignIn } from "../../../auth/return-target";
import { api } from "../../../convex/api";
import { fmt, useI18n } from "../../../i18n";
import { CenteredState } from "../../../ui/centered-state";
import { usePlayerIdentity } from "../../players/identity/use-player-identity";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";
import { useSessionAction } from "../../sessions/use-session-action";

type Answer = "sent" | "friends" | "unknown" | "own" | "full";

export function FriendLinkScreen({ code }: { code: string | undefined }) {
	const { t } = useI18n();
	const copy = t.profile.friends;
	const link = copy.link;
	const router = useRouter();
	const { isSignedIn, ready } = useBackendAuthReady();
	const { displayName } = usePlayerIdentity();
	const sendRequest = useMutation(api.friends.sendRequest);
	const action = useSessionAction();
	const { run } = action;
	const [answer, setAnswer] = useState<Answer | null>(null);
	const valid = code !== undefined && isFriendCode(code);
	const headerOptions = useMemo(() => ({ title: link.title }), [link.title]);

	// Opening a link never sends it: the player chooses to.
	const send = () => {
		if (!valid) return;
		void run(() =>
			sendRequest({ code: normalizeFriendCode(code), displayName }),
		).then((next) => {
			if (next) setAnswer(next);
		});
	};

	const toFriends = {
		label: link.toFriends,
		onPress: () => router.replace("/profile"),
	};
	const header = <Stack.Screen options={headerOptions} />;

	if (!isSignedIn) {
		return (
			<>
				{header}
				<CenteredState
					title={link.signIn}
					action={{
						label: t.profile.me.signIn,
						onPress: () => {
							if (valid)
								returnAfterSignIn({ pathname: "/friend", params: { code } });
							router.push("/sign-in");
						},
					}}
				/>
			</>
		);
	}
	if (!valid) {
		return (
			<>
				{header}
				<CenteredState title={link.invalid} action={toFriends} />
			</>
		);
	}
	if (action.error) {
		return (
			<>
				{header}
				<CenteredState
					title={gameErrorMessage(t, action.error, copy.failed)}
					action={toFriends}
				/>
			</>
		);
	}
	return (
		<>
			{header}
			{answer ? (
				<CenteredState
					title={answer === "friends" ? link.nowFriends : link[answer]}
					action={toFriends}
				/>
			) : action.busy || !ready ? (
				<CenteredState loading title={link.sending} />
			) : (
				<CenteredState
					title={fmt(link.confirm, {
						code: formatFriendCode(code),
					})}
					action={{ label: link.send, onPress: send }}
				/>
			)}
		</>
	);
}
