import { createFileRoute } from "@tanstack/react-router";
import { FullscreenGamePage } from "#/components/games/FullscreenGamePage";
import { HostGate } from "#/components/games/HostGate";
import { HitsterSetupForm } from "#/components/hitster/HitsterSetupForm";
import { useMessages } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/hitster/new")({
	component: HitsterNewPage,
	staticData: { fullscreen: true },
	head: ({ matches }) => pageHead(matches, (m) => m.catalog.hitster.title),
});

function HitsterNewPage() {
	const messages = useMessages();
	const hitster = messages.games.hitster;
	return (
		<FullscreenGamePage
			title={messages.catalog.hitster.title}
			kicker={hitster.musicTimelineKicker}
		>
			<h1 className="club-title mb-4 text-4xl font-bold text-[var(--club-text)]">
				{hitster.newGame.heading}
			</h1>
			<p className="mb-6 max-w-2xl text-[var(--club-muted)]">
				{hitster.newGame.intro}
			</p>
			<HostGate game="hitster">
				<HitsterSetupForm />
			</HostGate>
		</FullscreenGamePage>
	);
}
