import { MAX_TITLE_LENGTH } from "@arcadeclub/core/sessions";
import type { SudokuDifficulty, SudokuVariant } from "@arcadeclub/core/sudoku";
import { Link } from "@tanstack/react-router";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Camera, X } from "lucide-react";
import { useEffect, useState } from "react";
import { FullscreenGamePage } from "#/components/games/FullscreenGamePage";
import type { LocalSudokuSession } from "#/lib/games/sudoku-local";
import {
	autoSessionTitle,
	forgetLocalSudokuSession,
	listLocalSudokuSessions,
	withAccountSudokuSessions,
} from "#/lib/games/sudoku-local";
import {
	createSudokuSession,
	generatedPuzzle,
} from "#/lib/games/sudoku-session";
import { useHostSession } from "#/lib/games/use-host-session";
import { fmt, useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import { DailyCard } from "./daily/DailyCard";
import { useAccountBoard } from "./daily/use-account-board";
import { SudokuHowToPlay } from "./SudokuHowToPlay";

/**
 * Pick a variant and difficulty for a new puzzle, or resume one: from this
 * device, or, signed in, from the account (the app's puzzles too).
 */
export function SudokuNewPage() {
	const messages = useMessages();
	const sudoku = messages.games.sudoku;
	const VARIANTS: { id: SudokuVariant; label: string; blurb: string }[] = [
		{
			id: "classic",
			label: sudoku.variant.classic,
			blurb: sudoku.newGame.variantBlurbs.classic,
		},
		{
			id: "killer",
			label: sudoku.variant.killer,
			blurb: sudoku.newGame.variantBlurbs.killer,
		},
		{
			id: "binary",
			label: sudoku.variant.binary,
			blurb: sudoku.newGame.variantBlurbs.binary,
		},
	];
	const DIFFICULTIES: {
		id: SudokuDifficulty;
		label: string;
		blurb: Record<SudokuVariant, string>;
	}[] = [
		{
			id: "easy",
			label: sudoku.difficulty.easy,
			blurb: sudoku.newGame.difficultyBlurbs.easy,
		},
		{
			id: "medium",
			label: sudoku.difficulty.medium,
			blurb: sudoku.newGame.difficultyBlurbs.medium,
		},
		{
			id: "hard",
			label: sudoku.difficulty.hard,
			blurb: sudoku.newGame.difficultyBlurbs.hard,
		},
		{
			id: "expert",
			label: sudoku.difficulty.expert,
			blurb: sudoku.newGame.difficultyBlurbs.expert,
		},
	];
	const create = useMutation(api.sudoku.create);
	const { busy: hosting, error, host } = useHostSession("sudoku");
	const [variant, setVariant] = useState<SudokuVariant>("classic");
	const [pending, setPending] = useState<SudokuDifficulty | null>(null);
	const busy = hosting ? pending : null;
	const [name, setName] = useState("");
	const [local, setLocal] = useState<LocalSudokuSession[]>([]);
	const { isAuthenticated } = useConvexAuth();
	const participation = useQuery(
		api.sessions.listParticipation,
		isAuthenticated ? {} : "skip",
	);
	const accountBoard = useAccountBoard();
	const recent = withAccountSudokuSessions(
		// The account's own board is listed instead of the guest's it replaced.
		local.filter((entry) => !accountBoard(entry.sessionId)),
		participation ?? [],
	);

	useEffect(() => {
		setLocal(listLocalSudokuSessions());
	}, []);

	const start = (difficulty: SudokuDifficulty) => {
		setPending(difficulty);
		return host(async ({ displayName, guestId }) => {
			const title =
				name.trim() ||
				autoSessionTitle(difficulty, "generated", new Date(), variant);
			return createSudokuSession(create, {
				title,
				displayName,
				guestId,
				source: "generated",
				difficulty,
				...generatedPuzzle(variant, difficulty),
			});
		}, sudoku.newGame.couldNotStart);
	};

	return (
		<FullscreenGamePage
			title={messages.catalog.sudoku.title}
			kicker={messages.catalog.sudoku.title}
			heading={sudoku.newGame.heading}
		>
			<DailyCard />
			<p className="mb-4 max-w-2xl text-slate-300">{sudoku.newGame.intro}</p>
			<SudokuHowToPlay />
			{error ? <p className="mb-4 club-error">{error}</p> : null}

			<label className="mb-6 block max-w-md">
				<span className="mb-1 block text-sm font-semibold text-slate-300">
					{sudoku.newGame.nameLabel}
				</span>
				<input
					value={name}
					onChange={(event) => setName(event.target.value)}
					placeholder={sudoku.newGame.namePlaceholder}
					maxLength={MAX_TITLE_LENGTH}
					className="club-field w-full rounded-md px-3 py-2"
				/>
			</label>

			<fieldset className="mb-6 max-w-3xl">
				<legend className="mb-2 block text-sm font-semibold text-slate-300">
					{sudoku.newGame.gameTypeLegend}
				</legend>
				<div className="flex flex-wrap gap-2">
					{VARIANTS.map((entry) => (
						<button
							key={entry.id}
							type="button"
							aria-pressed={variant === entry.id}
							disabled={busy !== null}
							onClick={() => setVariant(entry.id)}
							title={entry.blurb}
							className={`min-h-11 rounded-md px-4 py-2 font-bold ${
								variant === entry.id
									? "bg-white text-slate-950"
									: "club-btn-outline bg-white/10 text-white"
							} disabled:cursor-not-allowed disabled:opacity-50`}
						>
							{entry.label}
						</button>
					))}
				</div>
				<p className="mt-2 text-sm text-slate-400">
					{VARIANTS.find((entry) => entry.id === variant)?.blurb}
				</p>
			</fieldset>

			<div className="mb-8 grid max-w-3xl gap-3 sm:grid-cols-2">
				{DIFFICULTIES.map((entry) => (
					<button
						key={entry.id}
						type="button"
						disabled={busy !== null}
						onClick={() => start(entry.id)}
						className="rounded-lg club-btn-outline bg-slate-800/60 px-5 py-4 text-left transition hover:border-sky-400/70 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span className="block text-lg font-bold text-white">
							{busy === entry.id ? sudoku.newGame.generating : entry.label}
						</span>
						<span className="text-sm text-slate-400">
							{entry.blurb[variant]}
						</span>
					</button>
				))}
			</div>

			<Link
				to="/sudoku/scan"
				className="mb-10 inline-flex items-center gap-2 rounded-md club-btn-outline bg-slate-800/60 px-4 py-3 font-semibold text-slate-200 transition hover:border-sky-400/70"
			>
				<Camera className="h-5 w-5" /> {sudoku.newGame.scanInstead}
			</Link>

			{recent.length > 0 ? (
				<section className="max-w-3xl">
					<h2 className="mb-3 text-xl font-bold text-white">
						{sudoku.newGame.yourPuzzles}
					</h2>
					<ul className="space-y-2">
						{recent.map((entry) => (
							<li
								key={entry.sessionId}
								className="flex items-center justify-between gap-3 rounded-md border border-slate-700/70 bg-slate-800/40 px-4 py-2"
							>
								<Link
									to="/sudoku/$sessionId"
									params={{ sessionId: entry.sessionId }}
									className="min-w-0 flex-1 truncate font-semibold text-slate-200 hover:text-sky-300"
								>
									{entry.title}
								</Link>
								<span className="text-xs text-slate-500">
									{new Date(entry.createdAt).toLocaleDateString()}
								</span>
								<button
									type="button"
									aria-label={fmt(sudoku.newGame.removeFromList, {
										title: entry.title,
									})}
									onClick={() => {
										forgetLocalSudokuSession(entry.sessionId);
										setLocal(listLocalSudokuSessions());
									}}
									className="text-slate-500 hover:text-orange-300"
								>
									<X className="h-4 w-4" />
								</button>
							</li>
						))}
					</ul>
				</section>
			) : null}
		</FullscreenGamePage>
	);
}
