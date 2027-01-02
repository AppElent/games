import { ShowTipsAgain } from "#/components/games/CoachTip";
import { Sheet } from "#/components/table/Chrome";
import { useMessages } from "#/lib/i18n";

function Section({
	heading,
	children,
}: {
	heading: string;
	children: React.ReactNode;
}) {
	return (
		<section className="mb-5 last:mb-0">
			<h3 className="cards-kicker mb-2">{heading}</h3>
			{children}
		</section>
	);
}

function Lines({ lines }: { lines: readonly string[] }) {
	return (
		<ul className="flex flex-col gap-1.5 text-sm leading-snug">
			{lines.map((line) => (
				<li key={line}>{line}</li>
			))}
		</ul>
	);
}

/** How backgammon is played here, laid out like the card and dice rules sheets. */
export function BackgammonRulesSheet({
	open,
	onClose,
}: {
	open: boolean;
	onClose: () => void;
}) {
	const rules = useMessages().games.backgammon.rules;
	return (
		<Sheet open={open} onClose={onClose} title={rules.heading}>
			<Section heading={rules.goalHeading}>
				<p className="text-sm leading-snug">{rules.goal}</p>
			</Section>
			<Section heading={rules.boardHeading}>
				<Lines lines={rules.board} />
			</Section>
			<Section heading={rules.turnHeading}>
				<Lines lines={rules.turn} />
			</Section>
			<Section heading={rules.hittingHeading}>
				<Lines lines={rules.hitting} />
			</Section>
			<Section heading={rules.bearingOffHeading}>
				<Lines lines={rules.bearingOff} />
			</Section>
			<Section heading={rules.cubeHeading}>
				<Lines lines={rules.cube} />
			</Section>
			<ShowTipsAgain game="backgammon" />
		</Sheet>
	);
}
