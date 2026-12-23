import { ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useMessages } from "#/lib/i18n";
import { Sheet } from "./Chrome";

export type ClubGuideCopy = {
	heading: string;
	kindHeading: string;
	kind: string;
	tableHeading: string;
	steps: { pick: string; opponents: string; seats: string; start: string };
	gamesHeading: string;
	gamesHint: string;
};

function Section({
	heading,
	children,
}: {
	heading: string;
	children: ReactNode;
}) {
	return (
		<section className="mb-5 last:mb-0">
			<h3 className="cards-kicker mb-2">{heading}</h3>
			{children}
		</section>
	);
}

/**
 * How to play from Card Club's or Dice Club's front door: what the club plays,
 * how a table works, and every game, each opening the rules sheet its setup
 * page shows. The game's sheet opens over this one, so closing it comes back.
 */
export function ClubGuide<Id extends string>({
	copy,
	games,
	rules,
}: {
	copy: ClubGuideCopy;
	games: readonly { id: Id; name: string; blurb: string }[];
	/** The game's own rules sheet, drawn while that game is picked. */
	rules: (id: Id, onClose: () => void) => ReactNode;
}) {
	const label = useMessages().common.home.rules;
	const [open, setOpen] = useState(false);
	const [picked, setPicked] = useState<Id | null>(null);
	const { pick, opponents, seats, start } = copy.steps;
	return (
		<>
			<button type="button" className="btn-ghost" onClick={() => setOpen(true)}>
				{label}
			</button>
			<Sheet
				open={open}
				title={copy.heading}
				onClose={() => {
					setPicked(null);
					setOpen(false);
				}}
			>
				<Section heading={copy.kindHeading}>
					<p className="text-sm leading-snug">{copy.kind}</p>
				</Section>
				<Section heading={copy.tableHeading}>
					<ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-snug">
						{[pick, opponents, seats, start].map((step) => (
							<li key={step}>{step}</li>
						))}
					</ol>
				</Section>
				<Section heading={copy.gamesHeading}>
					<p className="mb-2 text-sm text-[var(--ivory-muted)]">
						{copy.gamesHint}
					</p>
					<ul className="flex flex-col gap-2">
						{games.map((game) => (
							<li key={game.id}>
								<button
									type="button"
									onClick={() => setPicked(game.id)}
									className="cards-panel flex min-h-11 border-[var(--ivory-line)] w-full items-center gap-3 px-4 py-3 text-left"
								>
									<span className="min-w-0 flex-1">
										<span className="block font-bold">{game.name}</span>
										<span className="block text-sm leading-snug text-[var(--ivory-muted)]">
											{game.blurb}
										</span>
									</span>
									<ChevronRight
										className="h-4 w-4 shrink-0"
										aria-hidden="true"
									/>
								</button>
							</li>
						))}
					</ul>
				</Section>
			</Sheet>
			{picked === null ? null : rules(picked, () => setPicked(null))}
		</>
	);
}
