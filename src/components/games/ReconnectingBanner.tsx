import { Toast } from "#/components/games/Toast";
import { useReconnecting } from "#/lib/games/use-reconnecting";
import { useMessages } from "#/lib/i18n";

/**
 * "Reconnecting…" over the top of an online screen while the connection to the
 * game server is down. It floats, so the game does not jump when it comes and
 * goes, and lets every click through.
 */
export function ReconnectingBanner() {
	const { session } = useMessages().common;
	const down = useReconnecting();
	return (
		<div
			role="status"
			className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.75rem)] z-40 flex justify-center px-4"
		>
			{down ? <Toast tone="info">{session.reconnecting}</Toast> : null}
		</div>
	);
}
