/**
 * /room/$code/screen: the read-only TV view of a party room. It finds the room
 * by its code, keeps the screen awake, and hands over to the game's view.
 */
import { normalizeJoinCode } from "@arcadeclub/core/sessions";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { TvClock } from "./TvClock";
import { TvHitster } from "./TvHitster";
import { TvClosed, TvLoading } from "./TvParts";
import { useScreenHeartbeat } from "./use-screen-heartbeat";
import { useWakeLock } from "./use-wake-lock";

export function TvScreen({ code: raw }: { code: string }) {
	const code = normalizeJoinCode(raw);
	const wakeRefused = useWakeLock();
	const found = useQuery(api.sessions.screenByCode, { joinCode: code });
	useScreenHeartbeat(found?.sessionId);
	if (found === undefined) return <TvLoading code={code} />;
	if (found === null) return <TvClosed />;
	if (found.gameType === "hitster") {
		return (
			<TvHitster
				sessionId={found.sessionId}
				code={code}
				wakeRefused={wakeRefused}
			/>
		);
	}
	if (found.gameType === "beat-the-clock") {
		return (
			<TvClock
				sessionId={found.sessionId}
				code={code}
				wakeRefused={wakeRefused}
			/>
		);
	}
	return <TvClosed />;
}
