/**
 * The visible remove button on every Continue card, and the question before
 * it acts. The host of an online game still in its waiting room calls it off
 * for everyone; any other online game only leaves this browser's list. A
 * puzzle leaves the puzzle list, and a backgammon save is deleted.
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
import type { Removal } from "./use-home-games";

export function RemoveContinueGame({
	removal,
	game,
	detail,
	onRemoved,
}: {
	removal: Removal;
	/** The game, for the button's label. */
	game: string;
	/** What sets this card apart from another of the same game, as it shows it. */
	detail?: string;
	onRemoved: (removal: Removal) => void;
}) {
	const { play, common } = useMessages();
	const guestId = useGuestId();
	const cancelGame = useMutation(api.sessions.cancel);
	const { error, setError, run } = useGameAction();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const seat = removal.kind === "online" ? removal.seat : null;
	const close = () => {
		setOpen(false);
		setError("");
	};
	async function confirm() {
		if (seat?.cancellable) {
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
		onRemoved(removal);
	}
	const question = seat?.cancellable
		? {
				title: play.cancelLobbyTitle,
				body: play.cancelLobbyBody,
				confirm: play.cancelLobby,
				cancel: play.keepLobby,
			}
		: {
				...(seat
					? { title: play.removeOnlineTitle, body: play.removeOnlineBody }
					: removal.kind === "puzzle"
						? { title: play.removePuzzleTitle, body: play.removePuzzleBody }
						: { title: play.removeSavedTitle, body: play.removeSavedBody }),
				confirm: play.remove,
				cancel: common.actions.cancel,
			};
	return (
		<>
			<button
				type="button"
				aria-label={
					detail && detail !== game
						? fmt(play.removeGameDetail, { game, detail })
						: fmt(play.removeGame, { game })
				}
				onClick={() => setOpen(true)}
				className="absolute top-1 right-1 inline-flex size-11 cursor-pointer items-center justify-center rounded-full text-[var(--club-muted)] hover:bg-[var(--club-surface-hover)] hover:text-[var(--club-text)] focus-visible:outline-2 focus-visible:outline-[var(--club-cyan)]"
			>
				<X aria-hidden="true" className="size-4" />
			</button>
			{open && (
				<ConfirmDialog
					{...question}
					busy={busy}
					error={error}
					onConfirm={() => void confirm()}
					onCancel={close}
				/>
			)}
		</>
	);
}
