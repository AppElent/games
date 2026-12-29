/**
 * The host's way out of a room nobody has started yet (APP-2243): close it
 * for everyone, or, signed out, sign in and keep it. Signing in hands the
 * room to the account (`profile.claimGuest`), so the sign-in comes back here.
 */
import { Show } from "@clerk/react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { authPageHref, returnTarget } from "#/lib/auth";
import { authConfig } from "#/lib/auth-config";
import { forgetSeat } from "#/lib/games/seat";
import { useGuestId } from "#/lib/games/sessions";
import { useGameAction } from "#/lib/games/use-game-action";
import { useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ConfirmDialog } from "./ConfirmDialog";

export function LobbyExitActions({
	sessionId,
	sessionStatus,
	hostParticipantId,
}: {
	sessionId: Id<"gameSessions">;
	/**
	 * Only a session still in its lobby can be closed: a reopened room's game
	 * may show its lobby again while the session itself stays active.
	 */
	sessionStatus: string;
	/** The host's own seat. */
	hostParticipantId: Id<"sessionParticipants">;
}) {
	const { common } = useMessages();
	const copy = common.lobbyExit;
	const here = useRouterState({ select: (s) => s.location.href });
	const navigate = useNavigate();
	const guestId = useGuestId();
	const cancel = useMutation(api.sessions.cancel);
	const { error, setError, run } = useGameAction();
	const [confirming, setConfirming] = useState(false);
	const [busy, setBusy] = useState(false);
	// A tab can still hold a seat that is no longer the caller's, such as an
	// account's after signing out; offer nothing the server would refuse.
	const own = useQuery(api.sessions.ownSeat, {
		sessionId,
		participantId: hostParticipantId,
		guestId,
		supportsDoublingCube: true,
	});
	if (sessionStatus !== "lobby" || own !== hostParticipantId) return null;

	async function close() {
		setBusy(true);
		const ok = await run(
			() => cancel({ sessionId, hostParticipantId, guestId }),
			common.errors.somethingWentWrong,
		);
		setBusy(false);
		if (!ok) return;
		forgetSeat(sessionId);
		void navigate({ to: "/" });
	}

	return (
		<div className="flex flex-col gap-2">
			<Show when="signed-out">
				<a
					href={authPageHref(authConfig.paths.signIn, returnTarget(here))}
					className="inline-flex min-h-11 items-center justify-center rounded-full club-btn-outline px-5 font-bold text-[var(--club-text)] no-underline hover:bg-[var(--club-panel-strong)]"
				>
					{copy.signIn}
				</a>
				<p className="text-center text-sm text-[var(--club-muted)]">
					{copy.signInHint}
				</p>
			</Show>
			<button
				type="button"
				onClick={() => setConfirming(true)}
				className="inline-flex min-h-11 items-center justify-center rounded-full px-5 font-bold text-[var(--club-danger)] hover:bg-[var(--club-panel-strong)]"
			>
				{copy.close}
			</button>
			{confirming ? (
				<ConfirmDialog
					title={copy.closeTitle}
					body={copy.closeBody}
					confirm={copy.closeConfirm}
					cancel={copy.keep}
					busy={busy}
					error={error}
					onConfirm={() => void close()}
					onCancel={() => {
						if (busy) return;
						setConfirming(false);
						setError("");
					}}
				/>
			) : null}
		</div>
	);
}
