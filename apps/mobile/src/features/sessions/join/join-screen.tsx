/**
 * Join an online game: by room code typed from the host's screen, a scanned
 * invite QR code, or an invite link (`https://arcade-club.appelent.nl/join?token=…`
 * or its `arcadeclub://` form, routed here by `app/+native-intent.tsx`).
 * A game the app cannot play yet points to the web instead.
 *
 * `invitee` (a tapped invite push, APP-2326) joins as soon as sign-in has
 * settled, under the player's name, when the phone is signed in as that
 * account; a code no longer valid stays on the form with the reason. Signed
 * out or as someone else since, the form waits for a press.
 */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import type { GameType } from "@arcadeclub/core/games";
import {
	FORMATTED_JOIN_CODE_MAX_LENGTH,
	formatJoinCode,
	isJoinCodeLike,
	MAX_PLAYER_NAME_LENGTH,
	normalizeJoinCode,
} from "@arcadeclub/core/sessions";
import { useAuth } from "@clerk/expo";
import { useConvex } from "convex/react";
import { useRouter } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { api } from "../../../convex/api";
import { fmt, useI18n } from "../../../i18n";
import { useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { Icon } from "../../../ui/icon";
import { Notice } from "../../../ui/notice";
import { Screen } from "../../../ui/screen";
import { SwitchRow } from "../../../ui/switch-row";
import { AppText } from "../../../ui/text";
import { TextField } from "../../../ui/text-field";
import { isOnlineAppGame, onlineSessionHref } from "../../play/app-games";
import { usePlayerIdentity } from "../../players/identity/use-player-identity";
import { openWebPage, webJoinUrl } from "../session-links";
import { useJoinSession } from "../use-join-session";

type Props = {
	shareToken?: string;
	initialCode?: string;
	/** The account an invite push was for: signed in as it, join on opening. */
	invitee?: string;
};

export function JoinScreen({ shareToken, initialCode, invitee }: Props) {
	const router = useRouter();
	const convex = useConvex();
	const { t } = useI18n();
	const copy = t.common.joinPanel;
	const colors = useTokens();
	const identity = usePlayerIdentity();
	const { join, busy, error } = useJoinSession();
	const [code, setCode] = useState(
		initialCode ? formatJoinCode(initialCode) : "",
	);
	const [name, setName] = useState(identity.displayName);
	const [watchOnly, setWatchOnly] = useState(false);
	const [unsupported, setUnsupported] = useState<{
		gameType: GameType;
		url: string | null;
	} | null>(null);

	const ready = shareToken ? true : isJoinCodeLike(code);
	// Clerk first, so only the invited account joins, as itself; `busy`
	// covers Convex's token.
	const auth = useAuth();
	const asInvitee =
		!!invitee && auth.isLoaded && auth.isSignedIn && auth.userId === invitee;
	// Read after the game check: signed out or switched since, it stops there.
	const stillInvitee = useRef(asInvitee);
	stillInvitee.current = asInvitee;
	// One join at a time, the game check before it included: a press during an
	// automatic join (or a double press) waits for it.
	const inFlight = useRef(false);
	const [submitting, setSubmitting] = useState(false);

	async function submit(joinName = name, auto = false) {
		if (!ready || busy || inFlight.current) return;
		inFlight.current = true;
		setSubmitting(true);
		try {
			await joinWith(joinName, auto);
		} finally {
			inFlight.current = false;
			setSubmitting(false);
		}
	}

	async function joinWith(joinName: string, auto: boolean) {
		setUnsupported(null);
		const invite = shareToken
			? { token: shareToken }
			: { code: normalizeJoinCode(code) };
		const showUnsupported = (gameType: GameType) =>
			setUnsupported({ gameType, url: webJoinUrl(invite) });
		// Check the game first: joining claims a seat, and the web would then
		// join again under its own guest identity.
		const gameType = await convex
			.query(
				api.sessions.inviteGameType,
				"token" in invite
					? { shareToken: invite.token }
					: { joinCode: invite.code },
			)
			.catch(() => null);
		if (gameType && !isOnlineAppGame(gameType)) {
			showUnsupported(gameType);
			return;
		}
		if (auto && !stillInvitee.current) return;
		const result = await join(invite, joinName, watchOnly);
		if (!result) return;
		if (!isOnlineAppGame(result.gameType)) {
			showUnsupported(result.gameType);
			return;
		}
		setCode("");
		router.push(onlineSessionHref(result.gameType, result.sessionId));
	}

	const autoJoined = useRef(false);
	// The name is read when it joins: Clerk's first name may load after mount.
	const joinNow = useEffectEvent(() => submit(identity.displayName, true));
	useEffect(() => {
		if (!asInvitee || autoJoined.current || busy || !ready) return;
		autoJoined.current = true;
		void joinNow();
	}, [asInvitee, busy, ready]);

	const gameName = unsupported ? t.catalog[unsupported.gameType].title : "";

	return (
		<Screen inTabs>
			{shareToken ? (
				<Card>
					<AppText variant="heading">{copy.inviteTitle}</AppText>
					<AppText variant="secondary">{copy.inviteBody}</AppText>
				</Card>
			) : (
				<AppText variant="secondary">{copy.subtitle}</AppText>
			)}
			{shareToken ? null : (
				<TextField
					label={t.common.session.roomCode}
					value={code}
					onChangeText={(next) => {
						// A code the player typed is theirs to join with a press.
						autoJoined.current = true;
						setCode(
							formatJoinCode(next).slice(0, FORMATTED_JOIN_CODE_MAX_LENGTH),
						);
					}}
					placeholder={copy.codePlaceholder}
					autoCapitalize="characters"
					autoCorrect={false}
					autoComplete="off"
					returnKeyType="join"
					onSubmitEditing={() => submit()}
					style={{ letterSpacing: 4 }}
					testID="join-code"
				/>
			)}
			{shareToken ? null : (
				<Button
					variant="secondary"
					label={copy.scan}
					icon={
						<Icon
							ios="qrcode.viewfinder"
							android="qr_code_scanner"
							color={colors.accent}
						/>
					}
					onPress={() => router.push("/scan")}
					testID="join-scan"
				/>
			)}
			<TextField
				label={copy.displayName}
				value={name}
				onChangeText={setName}
				maxLength={MAX_PLAYER_NAME_LENGTH}
				autoComplete="nickname"
				returnKeyType="join"
				onSubmitEditing={() => submit()}
				testID="join-name"
			/>
			<SwitchRow
				label={copy.watchOnly}
				value={watchOnly}
				onChange={setWatchOnly}
				testID="join-watch"
			/>
			<Notice
				message={error ? gameErrorMessage(t, error, copy.joinError) : null}
			/>
			{unsupported ? (
				<Card>
					<AppText variant="secondary" tone="default">
						{fmt(copy.unsupportedGame, { game: gameName })}
					</AppText>
					{unsupported.url ? (
						<Button
							variant="secondary"
							label={copy.openOnWeb}
							onPress={() => {
								if (unsupported.url) void openWebPage(unsupported.url);
							}}
						/>
					) : null}
				</Card>
			) : null}
			<Button
				label={copy.submit}
				busy={busy || submitting}
				disabled={!ready}
				onPress={() => submit()}
				testID="join-submit"
			/>
		</Screen>
	);
}
