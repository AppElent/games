/**
 * A party room with reactions: the room above, its bubbles floating over it,
 * and the tray pinned below. Off (`enabled` false, as in the lobby), it is
 * just the room.
 */
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import type { SeatArgs } from "../../sessions/use-seated-session";
import { ReactionBubbles } from "./reaction-bubbles";
import { ReactionTray } from "./reaction-tray";
import { usePartyReactions } from "./use-party-reactions";

export function ReactionsFrame({
	sessionId,
	seat,
	enabled,
	secret,
	names,
	children,
}: {
	sessionId: string;
	seat: SeatArgs | null;
	enabled: boolean;
	/** This phone sees something the room may not yet, so it can't react. */
	secret: boolean;
	/** Display names by participant id. */
	names: ReadonlyMap<string, string>;
	children: ReactNode;
}) {
	const { t } = useI18n();
	const copy = t.party.reactions;
	const nameOf = (participantId: string) => names.get(participantId) ?? "?";
	const senderOf = (participantId: string) => ({
		label:
			participantId === seat?.participantId ? copy.you : nameOf(participantId),
		name: nameOf(participantId),
	});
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
			{enabled ? (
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
