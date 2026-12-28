import type { GuestLimitError } from "@arcadeclub/core/guest-hosting";
import { useRouterState } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { authPageHref, returnTarget } from "#/lib/auth";
import { authConfig } from "#/lib/auth-config";
import { useGuestId } from "#/lib/games/sessions";
import { reloadIntoSession } from "#/lib/games/use-host-session";
import { useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";

/**
 * What a guest refused by a guest limit (APP-2218) can do instead of trying
 * again: go back to the room they already host, and sign in to host more.
 */
export function GuestLimitActions({ code }: { code: GuestLimitError }) {
	const messages = useMessages();
	const gate = messages.common.hostGate;
	const here = useRouterState({ select: (s) => s.location.href });
	const guestId = useGuestId();
	const room = useQuery(
		api.guestRooms.openRoom,
		code === "guestRoomOpen" && guestId ? { guestId } : "skip",
	);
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
				className={
					room
						? "inline-flex min-h-11 items-center rounded-md border border-[var(--club-line)] px-5 py-2.5 font-bold text-[var(--club-text)] no-underline hover:bg-[var(--club-panel-strong)]"
						: "inline-flex min-h-11 items-center rounded-md bg-cyan-300 px-5 py-2.5 font-bold text-slate-950 no-underline hover:bg-cyan-200"
				}
			>
				{gate.signIn}
			</a>
		</div>
	);
}
