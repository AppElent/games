import {
	releaseToAnnounce,
	seenReleaseKey,
	type WhatsNewRelease,
} from "@arcadeclub/core/whats-new";
import { Link, useRouterState } from "@tanstack/react-router";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useMessages } from "#/lib/i18n";
import { ReleaseUpdates, releaseName } from "./ReleaseView";
import { loadWhatsNew, readSeen, WEB_READER, writeSeen } from "./use-whats-new";

/**
 * The release the web runs, shown once after it changes (APP-1957). It waits
 * while a game fills the screen, while someone joins or signs in, and on
 * /whats-new itself; an open notice steps aside when the page becomes one of
 * those and comes back after. Marked seen as it opens, so a reload does not
 * bring it back. Offline, or with storage blocked, it shows nothing.
 */
const WAIT_ROUTES: ReadonlySet<string> = new Set([
	"/whats-new",
	"/join",
	"/sign-in",
	"/sign-up",
	"/forgot-password",
]);

/** Someone is typing, such as a room code on the home page. */
function editing(): boolean {
	const el = document.activeElement;
	return (
		el instanceof HTMLElement &&
		(el.isContentEditable ||
			el.tagName === "INPUT" ||
			el.tagName === "TEXTAREA" ||
			el.tagName === "SELECT")
	);
}

/** Resolves once nobody is typing; focus moving between fields keeps waiting. */
function whenIdle(signal: { live: boolean }): Promise<void> {
	return new Promise((resolve) => {
		if (!editing()) return resolve();
		const check = () =>
			setTimeout(() => {
				if (signal.live && editing()) return;
				document.removeEventListener("focusout", check);
				// A notice no longer wanted stays unseen.
				if (signal.live) resolve();
			}, 0);
		document.addEventListener("focusout", check);
	});
}

export function WhatsNewNotice() {
	const messages = useMessages();
	const copy = messages.whatsNew;
	const [release, setRelease] = useState<WhatsNewRelease | null>(null);
	const dialog = useRef<HTMLDialogElement>(null);
	const waiting = useRouterState({
		select: (state) =>
			state.matches.some(
				(m) => WAIT_ROUTES.has(m.routeId) || m.staticData.fullscreen === true,
			),
	});

	useEffect(() => {
		if (waiting) return;
		const signal = { live: true };
		void loadWhatsNew().then(async (feed) => {
			if (!signal.live || !feed) return;
			const next = releaseToAnnounce(feed, WEB_READER, readSeen());
			if (!next) return;
			// Never take focus from a field someone is typing in.
			await whenIdle(signal);
			if (signal.live && writeSeen(seenReleaseKey(next))) setRelease(next);
		});
		return () => {
			signal.live = false;
		};
	}, [waiting]);

	useEffect(() => {
		const el = dialog.current;
		if (!release || waiting || !el || el.open) return;
		// showModal focuses the close button, which stays at the top.
		el.showModal?.();
	}, [release, waiting]);

	if (!release || waiting) return null;
	const close = () => {
		dialog.current?.close();
		setRelease(null);
	};
	return (
		<dialog
			ref={dialog}
			aria-labelledby="whats-new-title"
			onClose={() => setRelease(null)}
			className="club-panel m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl p-0 text-[var(--club-text)] backdrop:bg-black/60"
		>
			<div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[var(--club-line)] bg-[var(--club-panel-strong)] px-6 pt-5 pb-4">
				<div>
					<p className="club-kicker mb-1">{releaseName(release, copy)}</p>
					<h2 id="whats-new-title" className="text-2xl font-bold">
						{copy.noticeTitle}
					</h2>
				</div>
				<button
					type="button"
					// biome-ignore lint/a11y/noAutofocus: a modal dialog moves focus to its close button
					autoFocus
					onClick={close}
					aria-label={messages.common.actions.close}
					className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-[var(--club-muted)] hover:text-[var(--club-text)]"
				>
					<X aria-hidden="true" className="size-5" />
				</button>
			</div>
			<div className="p-6">
				<ReleaseUpdates release={release} />
				<div className="mt-6 flex flex-wrap items-center justify-end gap-3">
					<Link
						to="/whats-new"
						onClick={close}
						className="rounded-md px-4 py-2 font-bold text-[var(--club-muted)] no-underline hover:text-[var(--club-text)]"
					>
						{copy.allReleases}
					</Link>
					<button
						type="button"
						onClick={close}
						className="rounded-md bg-cyan-300 px-4 py-2 font-bold text-slate-950"
					>
						{copy.gotIt}
					</button>
				</div>
			</div>
		</dialog>
	);
}
