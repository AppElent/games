/**
 * A party room with reactions: the room above, its bubbles floating over it,
 * and the tray pinned below. Off (`enabled` false, as in the lobby), it is
 * just the room; without the `tray`, bubbles still arrive but nobody sends.
 */
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import type { SeatArgs } from "../../sessions/use-seated-session";
import type { RoomPlayer } from "../components/room-header";
import { ReactionBubbles } from "./reaction-bubbles";
import { ReactionTray } from "./reaction-tray";
import { usePartyReactions } from "./use-party-reactions";

export function ReactionsFrame({
	sessionId,
	seat,
	enabled,
	tray = true,
	secret,
	participants,
	children,
}: {
	sessionId: string;
	seat: SeatArgs | null;
	enabled: boolean;
	/** The send tray; off, this phone only sees the room's reactions. */
	tray?: boolean;
	/** This phone sees something the room may not yet, so it can't react. */
	secret: boolean;
	participants: readonly (RoomPlayer & { _id: string })[];
	children: ReactNode;
}) {
	const { t } = useI18n();
	const copy = t.party.reactions;
	const playerOf = (id: string) => participants.find((p) => p._id === id);
	const nameOf = (id: string) => playerOf(id)?.displayName ?? "?";
	const senderOf = (participantId: string) => {
		const player = playerOf(participantId);
		const name = player?.displayName ?? "?";
		return {
			avatar: player?.avatar,
			hue: player?.hue,
			label: participantId === seat?.participantId ? copy.you : name,
			name,
		};
	};
	const reactions = usePartyReactions({
		sessionId,
		seat,
		enabled,
		announce: (row) =>
			fmt(copy.reacted, { name: nameOf(row.participantId), emoji: row.emoji }),
	});
	// The same tree with the tray on or off, so the room keeps its scroll.
	return (
		<View style={styles.root}>
			<View style={styles.root}>
				{children}
				{enabled ? (
					<ReactionBubbles bubbles={reactions.bubbles} senderOf={senderOf} />
				) : null}
			</View>
			{enabled && tray ? (
				<ReactionTray
					secret={secret}
					cooling={reactions.cooling}
					onSend={reactions.send}
				/>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	root: { flex: 1 },
});
