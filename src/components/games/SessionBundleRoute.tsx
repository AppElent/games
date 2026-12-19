import type { SESSION_STATUSES } from "@arcadeclub/core/sessions";
import type { ReactNode } from "react";
import { FullscreenGamePage } from "#/components/games/FullscreenGamePage";
import { MatchStatus } from "#/components/games/match/MatchStage";
import { RoomClosedPage } from "#/components/games/RoomClosedPage";

type BundleStatus = "loading" | "notFound";

/** How a game screen shows a status line while it has no bundle to render. */
type StatusShell = (text: string, status: BundleStatus) => ReactNode;

/** Every `getBundle` names its session's status. */
type SessionBundle = {
	session: { status: (typeof SESSION_STATUSES)[number] };
};

/**
 * A session screen's four states: loading (`undefined`), gone (`null`),
 * cancelled by its host while waiting, and the game itself. The bundle is a
 * live query, so an open waiting room turns into the cancelled page the moment
 * the host calls the game off.
 */
export function SessionBundleRoute<Bundle extends SessionBundle>({
	bundle,
	title,
	shell,
	loading,
	notFound,
	children,
}: {
	bundle: Bundle | null | undefined;
	/** The game's name, for the cancelled page. */
	title: string;
	shell: StatusShell;
	loading: string;
	notFound: string;
	children: (bundle: Bundle) => ReactNode;
}) {
	if (bundle === undefined) {
		return shell(loading, "loading");
	}
	if (bundle === null) {
		return shell(notFound, "notFound");
	}
	if (bundle.session.status === "cancelled") {
		return <RoomClosedPage title={title} reason="cancelled" />;
	}
	return children(bundle);
}

/** The status line centered in a full-screen board shell. */
export function boardShell(title: string): StatusShell {
	return (text, status) => (
		<MatchStatus title={title} text={text} notFound={status === "notFound"} />
	);
}

/** The status line as the text of a game page. */
export function pageShell(
	title: string,
	classNames: Record<BundleStatus, string> = {
		loading: "text-slate-300",
		notFound: "text-orange-200",
	},
): StatusShell {
	return (text, status) => (
		<FullscreenGamePage title={title} className={classNames[status]}>
			{text}
		</FullscreenGamePage>
	);
}
