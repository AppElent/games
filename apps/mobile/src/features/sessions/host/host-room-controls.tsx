/**
 * The host's hold on a room, inside its menu sheet: lock it, rename it, remove
 * a player or hand over hosting. Removing and handing over confirm with a
 * native alert first. Errors show here, because the sheet covers the screen.
 */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import { MAX_TITLE_LENGTH } from "@arcadeclub/core/sessions";
import { useMutation } from "convex/react";
import { useState } from "react";
import { Alert, Keyboard, StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { fmt, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { Notice } from "../../../ui/notice";
import { SwitchRow } from "../../../ui/switch-row";
import { AppText } from "../../../ui/text";
import { TextField } from "../../../ui/text-field";
import { useAwayIds } from "../room/away-line";
import type { SeatArgs } from "../use-seated-session";
import { useSessionAction } from "../use-session-action";

type Participant = {
	_id: Id<"sessionParticipants">;
	displayName: string;
	role: "host" | "player" | "watcher";
	lastSeen: number;
	kickedAt?: number;
};

export function HostRoomControls({
	seat,
	session,
	participants,
}: {
	/** The host's own seat. */
	seat: SeatArgs;
	session: { title: string; locked?: boolean };
	participants: readonly Participant[];
}) {
	const { t } = useI18n();
	const copy = t.common.roomControls;
	const away = useAwayIds(participants, seat.participantId);
	const { run, busy, error } = useSessionAction();
	const [name, setName] = useState(session.title);
	const setLocked = useMutation(api.sessions.setLocked);
	const rename = useMutation(api.sessions.rename);
	const kick = useMutation(api.sessions.kickParticipant);
	const transfer = useMutation(api.sessions.transferHost);

	const host = {
		sessionId: seat.sessionId,
		hostParticipantId: seat.participantId,
		guestId: seat.guestId,
	};
	const others = participants.filter(
		(row) => row._id !== seat.participantId && !row.kickedAt,
	);
	const title = name.trim();

	const confirmRemove = (player: Participant) => {
		const who = { name: player.displayName };
		Alert.alert(fmt(copy.removeTitle, who), fmt(copy.removeBody, who), [
			{ text: t.common.actions.cancel, style: "cancel" },
			{
				text: copy.removeConfirm,
				style: "destructive",
				onPress: () =>
					void run(() => kick({ ...host, targetParticipantId: player._id })),
			},
		]);
	};
	const confirmTransfer = (player: Participant) => {
		const who = { name: player.displayName };
		Alert.alert(fmt(copy.makeHostTitle, who), fmt(copy.makeHostBody, who), [
			{ text: t.common.actions.cancel, style: "cancel" },
			{
				text: copy.makeHostConfirm,
				onPress: () =>
					void run(() =>
						transfer({ ...host, targetParticipantId: player._id }),
					),
			},
		]);
	};

	return (
		<View style={styles.root}>
			<AppText variant="label" accessibilityRole="header">
				{copy.heading.toUpperCase()}
			</AppText>
			<Notice
				message={
					error
						? gameErrorMessage(t, error, t.common.errors.somethingWentWrong)
						: null
				}
			/>
			<Card>
				<SwitchRow
					label={copy.lock}
					hint={copy.lockHint}
					value={session.locked ?? false}
					disabled={busy}
					onChange={(locked) => void run(() => setLocked({ ...host, locked }))}
					testID="room-lock"
				/>
			</Card>
			<Card>
				<TextField
					label={copy.nameLabel}
					value={name}
					onChangeText={setName}
					maxLength={MAX_TITLE_LENGTH}
					returnKeyType="done"
					testID="room-name"
				/>
				<Button
					variant="secondary"
					label={copy.rename}
					disabled={busy || !title || title === session.title}
					onPress={() => {
						// The keyboard would stay over the players below.
						Keyboard.dismiss();
						void run(() => rename({ ...host, title }));
					}}
					testID="room-rename"
				/>
			</Card>
			{others.length > 0 ? (
				<Card>
					<AppText variant="label" accessibilityRole="header">
						{t.common.participants.heading.toUpperCase()}
					</AppText>
					{others.map((player) => {
						const who = { name: player.displayName };
						return (
							<View key={player._id} style={styles.player}>
								<View style={styles.who}>
									<AppText variant="body">{player.displayName}</AppText>
									<AppText variant="caption">
										{[
											player.role === "watcher"
												? t.common.participants.watcher
												: t.common.participants.player,
											away.has(player._id) ? t.common.session.away : null,
										]
											.filter(Boolean)
											.join(" · ")}
									</AppText>
								</View>
								<View style={styles.actions}>
									{player.role === "watcher" ? null : (
										<Button
											variant="plain"
											compact
											label={copy.makeHostConfirm}
											accessibilityHint={fmt(
												t.common.participants.makeHost,
												who,
											)}
											disabled={busy}
											onPress={() => confirmTransfer(player)}
											testID={`room-make-host-${player._id}`}
										/>
									)}
									<Button
										variant="plain"
										compact
										label={copy.removeConfirm}
										accessibilityHint={fmt(t.common.participants.remove, who)}
										disabled={busy}
										onPress={() => confirmRemove(player)}
										testID={`room-remove-${player._id}`}
									/>
								</View>
							</View>
						);
					})}
				</Card>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	root: { gap: spacing.md },
	player: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignItems: "center",
		columnGap: spacing.md,
	},
	who: { flexGrow: 1, flexShrink: 1, minWidth: 120 },
	actions: { flexDirection: "row", marginRight: -spacing.sm },
});
