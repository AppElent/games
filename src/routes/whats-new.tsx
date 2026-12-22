import {
	listedReleases,
	runningRelease,
	WHATS_NEW_PAGE,
	type WhatsNewFeed,
} from "@arcadeclub/core/whats-new";
import { createFileRoute } from "@tanstack/react-router";
import { useI18n, useMessages } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";
import {
	ReleaseUpdates,
	releaseName,
} from "../components/whats-new/ReleaseView";
import { useWhatsNew, WEB_READER } from "../components/whats-new/use-whats-new";

export const Route = createFileRoute("/whats-new")({
	component: WhatsNewPage,
	head: ({ matches }) => pageHead(matches, (m) => m.whatsNew.title),
});

/** Arcade Club's releases from appelent.nl's feed, newest first (APP-1957). */
function WhatsNewPage() {
	const copy = useMessages().whatsNew;
	const { locale } = useI18n();
	const state = useWhatsNew();
	return (
		<main className="club-wrap py-10">
			<h1 className="club-title mb-6 text-4xl font-bold text-[var(--club-text)] sm:text-5xl">
				{copy.title}
			</h1>
			{state.status === "loading" ? (
				<p className="text-[var(--club-muted)]">{copy.loading}</p>
			) : state.status === "failed" ? (
				<div className="club-panel max-w-3xl rounded-2xl p-6">
					<h2 className="text-lg font-bold">{copy.unavailableTitle}</h2>
					<p className="mt-2 text-sm text-[var(--club-muted)]">
						{copy.unavailable}
					</p>
					<a
						href={WHATS_NEW_PAGE[locale]}
						className="mt-4 inline-flex rounded-md club-btn-outline px-4 py-2 font-bold text-[var(--club-text)] no-underline"
					>
						{copy.open}
					</a>
				</div>
			) : (
				<Releases feed={state.feed} />
			)}
		</main>
	);
}

function Releases({ feed }: { feed: WhatsNewFeed }) {
	const copy = useMessages().whatsNew;
	const { locale } = useI18n();
	const running = runningRelease(feed, WEB_READER);
	const releases = listedReleases(feed, WEB_READER);
	return (
		<div className="max-w-3xl space-y-8">
			{releases.length === 0 ? (
				<p className="text-[var(--club-muted)]">{copy.empty}</p>
			) : null}
			{releases.map((release) => (
				<section key={release.id} aria-labelledby={`release-${release.id}`}>
					<h2 id={`release-${release.id}`} className="club-kicker mb-3">
						{releaseName(release, copy)}
						{release === running ? ` · ${copy.current}` : ""}
					</h2>
					<div className="club-panel rounded-2xl p-6">
						<ReleaseUpdates release={release} />
					</div>
				</section>
			))}
			<p>
				<a
					href={feed.page[locale]}
					className="font-bold text-[var(--club-text)] underline"
				>
					{copy.everything}
				</a>
			</p>
		</div>
	);
}
