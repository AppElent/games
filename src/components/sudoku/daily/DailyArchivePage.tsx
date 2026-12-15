import {
	type DailyCell,
	dailyCalendar,
	dailyDayCard,
} from "@arcadeclub/core/sudoku-daily-view";
import { useNavigate } from "@tanstack/react-router";
import { Check, Contrast } from "lucide-react";
import { useState } from "react";
import { CARD, DailyPage, GREEN, PrimaryButton } from "./parts";
import {
	type SudokuDaily,
	useDailyBoard,
	useDailyCopy,
	usePlayDaily,
	useSudokuDaily,
} from "./use-sudoku-daily";

/** The last 30 dailies on a calendar, with the chosen day's card below. */
export function DailyArchivePage() {
	const { daily } = useDailyCopy().sudoku;
	const loaded = useSudokuDaily();
	return (
		<DailyPage title={daily.archiveTitle}>
			<p className="m-0 text-[15px] leading-snug text-slate-300">
				{daily.archiveIntro}
			</p>
			{loaded ? (
				<Archive daily={loaded} />
			) : (
				<p className="m-0 text-slate-300">{daily.loading}</p>
			)}
		</DailyPage>
	);
}

const FILL: Record<DailyCell["status"], string> = {
	solved: GREEN,
	progress: "bg-cyan-400/15 text-cyan-300",
	open: "text-white",
};

function Archive({ daily }: { daily: SudokuDaily }) {
	const copy = useDailyCopy();
	const { daily: words } = copy.sudoku;
	const { history, today, boardOf } = daily;
	const calendar = dailyCalendar(
		copy,
		history,
		today,
		(date) => boardOf(date) !== null,
	);
	const [picked, setPicked] = useState<string | null>(null);
	// A picked day can drop off the list when midnight passes.
	const selected =
		calendar.cells.find((cell) => cell.date === picked)?.date ?? today;
	return (
		<>
			<section
				aria-label={words.archiveTitle}
				className={`${CARD} px-2 py-3 sm:px-3`}
			>
				<h2 className="m-0 px-1 text-[15px] font-bold text-white">
					{calendar.range}
				</h2>
				<div aria-hidden="true" className="grid grid-cols-7 gap-0.5">
					{words.weekdayLetters.map((letter, column) => (
						<span
							// biome-ignore lint/suspicious/noArrayIndexKey: two weekdays share a letter; the columns never move.
							key={column}
							className="text-center text-xs font-semibold text-slate-400"
						>
							{letter}
						</span>
					))}
				</div>
				<div className="grid grid-cols-7 gap-0.5">
					{calendar.cells.map((cell, index) => (
						<button
							key={cell.date}
							type="button"
							aria-label={cell.label}
							aria-pressed={cell.date === selected}
							onClick={() => setPicked(cell.date)}
							style={
								index === 0
									? { gridColumnStart: calendar.offset + 1 }
									: undefined
							}
							className={`flex h-11 cursor-pointer flex-col items-center justify-center gap-px rounded-[10px] p-0 text-[15px] font-semibold tabular-nums ${FILL[cell.status]} ${
								cell.today
									? "border-2 border-cyan-400"
									: cell.status === "open"
										? "club-btn-outline"
										: ""
							} ${
								cell.date === selected
									? "relative outline-2 outline-offset-2 outline-white"
									: "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
							}`}
						>
							{cell.day}
							{cell.status === "solved" ? (
								<Check
									className="size-3"
									strokeWidth={3.4}
									aria-hidden="true"
								/>
							) : cell.status === "progress" ? (
								<Contrast
									className="size-3"
									strokeWidth={3}
									aria-hidden="true"
								/>
							) : null}
						</button>
					))}
				</div>
				<div className="flex flex-wrap gap-x-4 gap-y-1.5 px-1 text-[13px] text-slate-400">
					<span className="inline-flex items-center gap-1.5">
						<span
							className={`flex size-3.5 items-center justify-center rounded ${GREEN}`}
						>
							<Check className="size-2.5" strokeWidth={4} aria-hidden="true" />
						</span>
						{words.legendSolved}
					</span>
					<span className="inline-flex items-center gap-1.5">
						<Contrast
							className="size-3.5 text-cyan-300"
							strokeWidth={3}
							aria-hidden="true"
						/>
						{words.legendProgress}
					</span>
					<span className="inline-flex items-center gap-1.5">
						<span className="size-3 rounded border-2 border-cyan-400" />
						{words.legendToday}
					</span>
				</div>
			</section>
			<SelectedDay daily={daily} date={selected} />
		</>
	);
}

function SelectedDay({ daily, date }: { daily: SudokuDaily; date: string }) {
	const copy = useDailyCopy();
	const navigate = useNavigate();
	const board = useDailyBoard(daily, date);
	const { busy, error, play, open } = usePlayDaily(daily.signedIn);
	const card = dailyDayCard(
		copy,
		daily.history,
		daily.today,
		date,
		board?.seconds ?? null,
	);
	const act = () => {
		if (card.action === "result") {
			return navigate({ to: "/sudoku/daily/$date", params: { date } });
		}
		return board
			? open(board)
			: play(date, { replay: card.action === "replay" });
	};
	return (
		<section aria-live="polite" className={CARD}>
			<h2 className="m-0 text-lg font-bold text-white">{card.title}</h2>
			<p className="m-0 text-[15px] leading-snug text-slate-400">{card.line}</p>
			{error ? <p className="m-0 club-error">{error}</p> : null}
			<PrimaryButton onClick={act} disabled={busy || board === undefined}>
				{card.button}
			</PrimaryButton>
		</section>
	);
}
