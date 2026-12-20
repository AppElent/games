import { dailyPuzzle } from "@arcadeclub/core/sudoku-daily";
import { dailyCard } from "@arcadeclub/core/sudoku-daily-view";
import { sections } from "@arcadeclub/core/today";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useMessages } from "#/lib/i18n";
import {
	type SudokuDaily,
	useDailyBoard,
	useDailyCopy,
	usePlayDaily,
	useSudokuDaily,
} from "../sudoku/daily/use-sudoku-daily";
import { GameCard } from "./GameCard";
import { RemoveContinueGame } from "./RemoveContinueGame";
import { useHomeGames } from "./use-home-games";

function Section({
	title,
	action,
	children,
}: {
	title: string;
	action?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section>
			<div className="mb-3 flex items-center justify-between gap-2">
				<h2 className="club-title text-2xl font-extrabold">{title}</h2>
				{action}
			</div>
			<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{children}</div>
		</section>
	);
}

function Daily({
	daily,
	wide = false,
}: {
	daily: SudokuDaily;
	wide?: boolean;
}) {
	const { today, history } = daily;
	const home = useMessages().common.home;
	const navigate = useNavigate();
	const board = useDailyBoard(daily, today);
	const { busy, error, play, open } = usePlayDaily(daily.signedIn);
	const card = dailyCard(
		useDailyCopy(),
		history,
		today,
		board?.seconds ?? null,
	);
	function start() {
		if (card.action === "result")
			return navigate({ to: "/sudoku/daily/$date", params: { date: today } });
		return board ? open(board) : play(today);
	}
	return (
		<>
			<GameCard
				id="sudoku"
				wide={wide}
				title={wide ? home.quiet : home.daily}
				detail={wide ? home.daily : card.title}
				chip={card.streakLabel}
				button={wide ? undefined : card.button}
				disabled={busy || board === undefined}
				action={start}
			/>
			{error && (
				<p role="alert" className="club-error">
					{error}
				</p>
			)}
		</>
	);
}

const extra = {
	party: ["live-quiz", "signal-words"],
	table: [],
	solo: ["chess", "connect-four", "squad-surge"],
} as const;
export function GameCatalog() {
	const {
		common: { home },
		catalog,
		play,
	} = useMessages();
	const daily = useSudokuDaily();
	const { welcome, hide, items, removeGame } = useHomeGames();
	const [all, setAll] = useState(false);
	const available = daily && dailyPuzzle(daily.today);
	const link =
		"min-h-11 cursor-pointer text-sm font-bold text-[var(--club-cyan)]";
	return (
		<div className="grid min-w-0 gap-8">
			{welcome ? (
				<Section
					title={home.welcome}
					action={
						<button type="button" className={link} onClick={hide}>
							{home.hide} ×
						</button>
					}
				>
					<GameCard
						wide
						id="hitster"
						title={home.friends}
						detail={catalog.hitster.title}
					/>
					{available ? (
						<Daily daily={daily} wide />
					) : !daily ? (
						<Placeholder />
					) : null}
					<GameCard
						wide
						id="backgammon"
						title={home.two}
						detail={catalog.backgammon.title}
					/>
				</Section>
			) : items.length > 0 ? (
				<Section
					title={home.resume}
					action={
						!all &&
						items.length > 3 && (
							<button
								type="button"
								className={link}
								onClick={() => setAll(true)}
							>
								{home.all}
							</button>
						)
					}
				>
					{items.slice(0, all ? undefined : 3).map(({ removal, ...item }) => {
						// Both backgammon saves are the same game: their mode tells them apart.
						const detail =
							removal?.kind === "saved"
								? removal.mode === "computer"
									? play.againstComputer
									: play.passAndPlay
								: item.detail;
						return removal ? (
							<div
								key={item.href}
								className="relative grid [&>.club-catalog-card]:pr-14"
							>
								<GameCard {...item} detail={detail} chip={home.resume} />
								<RemoveContinueGame
									removal={removal}
									game={catalog[item.id].title}
									detail={detail}
									onRemoved={removeGame}
								/>
							</div>
						) : (
							<GameCard key={item.href} {...item} chip={home.resume} />
						);
					})}
				</Section>
			) : null}
			<Section title={home.today}>
				{available ? <Daily daily={daily} /> : !daily ? <Placeholder /> : null}
				<GameCard id="word-links" />
			</Section>
			{(["party", "table", "solo"] as const).map((key) => (
				<Section key={key} title={home[key]}>
					{[...sections[key], ...extra[key]].map((id) => (
						<GameCard key={id} id={id} />
					))}
				</Section>
			))}
		</div>
	);
}
function Placeholder() {
	return (
		<div
			aria-hidden="true"
			className="min-h-28 rounded-[18px] bg-[var(--club-surface)]"
		/>
	);
}
