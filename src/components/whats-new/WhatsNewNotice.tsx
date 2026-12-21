import {
	releaseToAnnounce,
	seenReleaseKey,
	type WhatsNewRelease,
} from "@arcadeclub/core/whats-new";
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMessages } from "#/lib/i18n";
import { ReleaseUpdates, releaseName } from "./ReleaseView";
import { loadWhatsNew, readSeen, WEB_READER, writeSeen } from "./use-whats-new";

/**
 * The release the web runs, shown once after it changes (APP-1957). It waits
 * while a game fills the screen and on /whats-new itself. Marked seen as it
 * opens, so a reload does not bring it back. Offline, or with storage
 * blocked, it shows nothing.
 */
export function WhatsNewNotice() {
	const copy = useMessages().whatsNew;
	const [release, setRelease] = useState<WhatsNewRelease | null>(null);
	const dialog = useRef<HTMLDialogElement>(null);
	const waiting = useRouterState({
		select: (state) =>
			state.location.pathname.startsWith("/whats-new") ||
			state.matches.some((m) => m.staticData.fullscreen === true),
	});

	useEffect(() => {
		if (waiting) return;
		let live = true;
		void loadWhatsNew().then((feed) => {
			if (!live || !feed) return;
			const next = releaseToAnnounce(feed, WEB_READER, readSeen());
			if (next && writeSeen(seenReleaseKey(next))) setRelease(next);
		});
		return () => {
			live = false;
		};
	}, [waiting]);

	useEffect(() => {
		const el = dialog.current;
		if (!release || !el || el.open) return;
		el.showModal?.();
		// showModal focuses the first button; start reading at the top.
		el.scrollTop = 0;
	}, [release]);

	if (!release) return null;
	const close = () => {
		dialog.current?.close();
		setRelease(null);
	};
	return (
		<dialog
			ref={dialog}
			aria-labelledby="whats-new-title"
			onClose={() => setRelease(null)}
			className="club-panel m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl p-6 text-[var(--club-text)] backdrop:bg-black/60"
		>
			<p className="club-kicker mb-1">{releaseName(release, copy)}</p>
			<h2 id="whats-new-title" className="mb-5 text-2xl font-bold">
				{copy.noticeTitle}
			</h2>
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
		</dialog>
	);
}
