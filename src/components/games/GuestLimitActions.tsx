import { useRouterState } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { authPageHref, returnTarget } from "#/lib/auth";
import { authConfig } from "#/lib/auth-config";
import { useGuestId } from "#/lib/games/sessions";
import { reloadIntoSession } from "#/lib/games/use-host-session";
import { useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";

type OpenRoom = NonNullable<FunctionReturnType<typeof api.guestRooms.openRoom>>;

/**
 * Whether a guest refused a second room (`guestRoomOpen`, APP-2218) is still
 * blocked. The room they host is watched live: once it closes, the refusal is
 * `stale`, so the screen hides it and offers Create again. While the room is
 * still loading the guest counts as blocked.
 */
export function useGuestRoomLimit(errorCode: string | null) {
	const guestId = useGuestId();
	const refused = errorCode === "guestRoomOpen";
	const room = useQuery(
		api.guestRooms.openRoom,
		refused && guestId ? { guestId } : "skip",
	);
	const stale = refused && room === null;
	return { blocked: refused && !stale, stale, room: room ?? null };
}

/**
 * What a guest refused a second room can do instead of trying again: go back
 * to the room they already host, or sign in to host more.
 */
export function GuestLimitActions({ room }: { room: OpenRoom | null }) {
	const gate = useMessages().common.hostGate;
	const here = useRouterState({ select: (s) => s.location.href });
	return (
		<div className="flex flex-wrap gap-3">
			{room ? (
				<button
					type="button"
					onClick={() => reloadIntoSession(room.gameType, room)}
					className="inline-flex min-h-11 items-center rounded-md bg-cyan-300 px-5 py-2.5 font-bold text-slate-950 hover:bg-cyan-200"
				>
					{gate.backToRoom}
				</button>
			) : null}
			<a
				href={authPageHref(authConfig.paths.signIn, returnTarget(here))}
				className="inline-flex min-h-11 items-center rounded-md club-btn-outline px-5 py-2.5 font-bold text-[var(--club-text)] no-underline hover:bg-[var(--club-panel-strong)]"
			>
				{gate.signIn}
			</a>
		</div>
	);
}
