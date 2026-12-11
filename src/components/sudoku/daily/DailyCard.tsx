import { dailyPuzzle } from "@arcadeclub/core/sudoku-daily";
import { dailyCard } from "@arcadeclub/core/sudoku-daily-view";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { useEffect } from "react";
import {
	dismissMovedNotice,
	useLocalDailies,
} from "#/lib/games/sudoku-daily-local";
import { plural } from "#/lib/i18n";
import {
	CARD,
	DailyStrip,
	LABEL,
	NOTICE,
	NOTICE_ACTION,
	PrimaryButton,
	StreakFlame,
} from "./parts";
import {
	type SudokuDaily,
	useDailyBoard,
	useDailyCopy,
	usePlayDaily,
	useSudokuDaily,
} from "./use-sudoku-daily";

/** Today's daily on the Sudoku page; nothing once the stock has run out. */
export function DailyCard() {
	const copy = useDailyCopy();
	const { daily } = copy.sudoku;
	const loaded = useSudokuDaily();
	if (loaded && !dailyPuzzle(loaded.today)) {
		return null;
	}
	return (
		<div className="mb-8 flex max-w-xl flex-col gap-4">
			{loaded?.signedIn ? (
				<MovedNotice streak={loaded.history.current} />
			) : null}
			<section aria-label={daily.navTitle} className={CARD}>
				<div className="flex items-center justify-between gap-2">
					<span className={LABEL}>{daily.label}</span>
					<Link
						to="/sudoku/daily"
						className="-my-3 -mr-2 inline-flex min-h-11 items-center gap-1 px-2 text-[15px] font-semibold text-cyan-300 no-underline hover:text-white"
					>
						{daily.archiveTitle}
						<span aria-hidden="true">›</span>
					</Link>
				</div>
				{loaded ? (
					<Today daily={loaded} />
				) : (
					// As tall as the card it becomes, so the picker below stays put.
					<p className="m-0 min-h-60 text-slate-400">{daily.loading}</p>
				)}
			</section>
		</div>
	);
}

function Today({ daily }: { daily: SudokuDaily }) {
	const copy = useDailyCopy();
	const navigate = useNavigate();
	const { today, history } = daily;
	const board = useDailyBoard(daily, today);
	const { busy, error, play, open } = usePlayDaily(daily.signedIn);
	const card = dailyCard(copy, history, today, board?.seconds ?? null);

	const act = () => {
		if (card.action === "result") {
			return navigate({ to: "/sudoku/daily/$date", params: { date: today } });
		}
		return board ? open(board) : play(today);
	};

	return (
		<>
			<h2 className="m-0 text-[22px] font-bold text-white">{card.title}</h2>
			<div className="flex items-center gap-2">
				<span
					className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[15px] font-bold ${
						card.streak > 0
							? "bg-orange-400/15 text-[var(--club-orange)]"
							: "bg-slate-800 text-slate-400"
					}`}
				>
					<StreakFlame className="size-4" />
					{card.streakLabel}
				</span>
				{card.bestLabel ? (
					<span className="text-sm text-slate-400">{card.bestLabel}</span>
				) : null}
			</div>
			<DailyStrip strip={card.strip} />
			<p className="m-0 text-[15px] leading-snug text-slate-400">{card.line}</p>
			{error ? (
				<p role="alert" className="m-0 club-error">
					{error}
				</p>
			) : null}
			<PrimaryButton onClick={act} disabled={busy || board === undefined}>
				{card.button}
			</PrimaryButton>
		</>
	);
}

/** Says once that the days played as a guest are in the account now. */
function MovedNotice({ streak }: { streak: number }) {
	const { sudoku, locale } = useDailyCopy();
	const { moved } = useLocalDailies();
	// Leaving the page is an answer too.
	useEffect(() => {
		if (!moved) return;
		return () => {
			// Not when React runs the effect twice in development: it is
			// still on the page then.
			setTimeout(() => {
				if (!document.querySelector("[data-moved-notice]")) {
					dismissMovedNotice();
				}
			});
		};
	}, [moved]);
	return (
		<div role="status" data-moved-notice>
			{moved && streak > 0 ? (
				<div className={NOTICE}>
					<Check
						className="mt-0.5 size-5 shrink-0 text-cyan-300"
						aria-hidden="true"
					/>
					<div className="min-w-0 flex-1">
						<p className="m-0 text-[15px] font-bold">
							{sudoku.daily.mergedTitle}
						</p>
						<p className="m-0 text-sm leading-snug">
							{plural(locale, streak, sudoku.daily.mergedWeb)}
						</p>
					</div>
					<button
						type="button"
						onClick={dismissMovedNotice}
						className={NOTICE_ACTION}
					>
						{sudoku.daily.ok}
					</button>
				</div>
			) : null}
		</div>
	);
}
