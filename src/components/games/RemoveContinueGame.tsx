/**
 * The visible remove button on an online game under Continue, and the
 * question before it acts. The host of a game still in its waiting room calls
 * it off for everyone; anyone else only takes it off this browser's list.
 */
import { fmt } from "@arcadeclub/core/i18n/format";
import { useMutation } from "convex/react";
import { X } from "lucide-react";
import { useState } from "react";
import { useGuestId } from "#/lib/games/sessions";
import { useGameAction } from "#/lib/games/use-game-action";
import { useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import { ConfirmDialog } from "./ConfirmDialog";
import type { ContinueSeat } from "./use-home-games";

export function RemoveContinueGame({
	seat,
	name,
	onRemoved,
}: {
	seat: ContinueSeat;
	/** The game as the card names it, for the button's label. */
	name: string;
	onRemoved: (sessionId: string) => void;
}) {
	const { play, common } = useMessages();
	const guestId = useGuestId();
	const cancelGame = useMutation(api.sessions.cancel);
	const { error, setError, run } = useGameAction();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const close = () => {
		setOpen(false);
		setError("");
	};
	async function confirm() {
		if (seat.cancellable) {
			setBusy(true);
			const ok = await run(
				() =>
					cancelGame({
						sessionId: seat.sessionId,
						hostParticipantId: seat.participantId,
						guestId,
					}),
				common.errors.somethingWentWrong,
			);
			setBusy(false);
			if (!ok) return;
		}
		close();
		onRemoved(seat.sessionId);
	}
	return (
		<>
			<button
				type="button"
				aria-label={fmt(play.removeGame, { game: name })}
				onClick={() => setOpen(true)}
				className="absolute top-1 right-1 inline-flex size-11 cursor-pointer items-center justify-center rounded-full text-[var(--club-muted)] hover:bg-[var(--club-surface-hover)] hover:text-[var(--club-text)] focus-visible:outline-2 focus-visible:outline-[var(--club-cyan)]"
			>
				<X aria-hidden="true" className="size-4" />
			</button>
			{open &&
				(seat.cancellable ? (
					<ConfirmDialog
						title={play.cancelLobbyTitle}
						body={play.cancelLobbyBody}
						confirm={play.cancelLobby}
						cancel={play.keepLobby}
						busy={busy}
						error={error}
						onConfirm={() => void confirm()}
						onCancel={close}
					/>
				) : (
					<ConfirmDialog
						title={play.removeOnlineTitle}
						body={play.removeOnlineBody}
						confirm={play.remove}
						cancel={common.actions.cancel}
						busy={false}
						error=""
						onConfirm={() => void confirm()}
						onCancel={close}
					/>
				))}
		</>
	);
}
