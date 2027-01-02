import { AwayLine } from "#/components/games/AwayLine";
import { FullscreenGamePage } from "#/components/games/FullscreenGamePage";
import { LobbyExitActions } from "#/components/games/LobbyExitActions";
import { ReconnectingBanner } from "#/components/games/ReconnectingBanner";
import { RoomClosedPage } from "#/components/games/RoomClosedPage";
import { RoomReactions } from "#/components/party/RoomReactions";
import { useGuestId } from "#/lib/games/sessions";
import { useAwayPlayers, useRoomPresence } from "#/lib/games/use-room-presence";
import { useMessages } from "#/lib/i18n";
import type { Id } from "../../../convex/_generated/dataModel";
import type { HitsterBundle } from "./HitsterBits";
import { HitsterHostView } from "./HitsterHostView";
import { HitsterStage } from "./HitsterStage";

/**
 * A Music Timeline room from this tab's seat. Hosting can move to another
 * player mid-game, so the view follows the seat and not the route.
 */
export function HitsterRoom({
	bundle,
	participantId,
	refused,
}: {
	bundle: HitsterBundle;
	participantId: Id<"sessionParticipants">;
	/** The server says the seat is not this caller's (`useSeat`). */
	refused: boolean;
}) {
	const messages = useMessages();
	const title = messages.catalog.hitster.title;
	const { removed } = useRoomPresence(bundle.participants, participantId, {
		refused,
	});
	const away = useAwayPlayers(bundle.participants, participantId);
	const guestId = useGuestId();
	if (removed) {
		return <RoomClosedPage title={title} reason="removed" />;
	}
	const isHost = bundle.session.hostParticipantId === participantId;
	const seat = guestId
		? { sessionId: bundle.session._id, participantId, guestId }
		: undefined;
	return (
		<FullscreenGamePage
			title={title}
			kicker={isHost ? undefined : messages.games.hitster.musicTimelineKicker}
			maxWidthClassName="max-w-5xl"
			menuActions={
				isHost ? (
					<LobbyExitActions
						sessionId={bundle.session._id}
						sessionStatus={bundle.session.status}
						hostParticipantId={participantId}
					/>
				) : undefined
			}
		>
			<ReconnectingBanner />
			{isHost ? (
				<HitsterHostView
					bundle={bundle}
					participantId={participantId}
					awayIds={new Set(away.map((player) => player._id))}
				/>
			) : (
				<>
					<AwayLine players={away} />
					<HitsterStage bundle={bundle} participantId={participantId} />
				</>
			)}
			<div className="sticky bottom-0 z-10 -mx-4 mt-6 bg-slate-950/90 px-4 py-3 backdrop-blur-sm sm:-mx-6 sm:px-6">
				<RoomReactions
					sessionId={bundle.session._id}
					seat={seat}
					participants={bundle.participants}
					// The DJ hears the song before anyone can place it.
					secret={isHost && bundle.state?.phase === "nowPlaying"}
				/>
			</div>
		</FullscreenGamePage>
	);
}
