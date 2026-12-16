import { fmt, useMessages } from "#/lib/i18n";

/** Names the players who went quiet; nothing while everyone is here. */
export function AwayLine({
	players,
}: {
	players: readonly { displayName: string }[];
}) {
	const { session } = useMessages().common;
	return (
		<p role="status" className="text-sm text-[var(--club-muted)] empty:hidden">
			{players.length > 0
				? fmt(session.awayPlayers, {
						names: players.map((player) => player.displayName).join(", "),
					})
				: null}
		</p>
	);
}
