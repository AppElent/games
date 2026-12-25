import type { Rng } from "@arcadeclub/core/random";
import {
	buildWordLinkShareText,
	getSolvedTerms,
	resumeWordLinkAttempt,
	shuffleWordLinkOrder,
	sortGroupsByDifficulty,
	submitWordLinkGuess,
	type WordLinkAttempt,
	type WordLinkDifficulty,
	type WordLinkPuzzle,
} from "@arcadeclub/core/word-links";
import { useEffect, useState } from "react";
import { rememberFinished } from "#/lib/games/welcome";
import {
	loadWordLinkAttempt,
	recordDailyResult,
	saveWordLinkAttempt,
} from "#/lib/games/word-links-local";
import { useMessages } from "#/lib/i18n";
import { useSoundCues } from "#/lib/sound";
import { useCopyFeedback } from "#/lib/use-copy-feedback";

const GROUP_STYLES: Record<WordLinkDifficulty, string> = {
	easy: "bg-emerald-500/80 text-emerald-950",
	medium: "bg-yellow-400/80 text-yellow-950",
	hard: "bg-sky-400/80 text-sky-950",
	tricky: "bg-purple-400/80 text-purple-950",
};

type WordLinkGroup = WordLinkPuzzle["groups"][number];

/** A found (or, after a loss, revealed and dimmed) group with its four words. */
function GroupBlock({
	group,
	revealed = false,
}: {
	group: WordLinkGroup;
	revealed?: boolean;
}) {
	return (
		<div
			className={`rounded-md px-3 py-2 text-center ${revealed ? "opacity-70 " : ""}${GROUP_STYLES[group.difficulty]}`}
		>
			<p className="text-sm font-bold uppercase tracking-wide">{group.label}</p>
			<p className="text-sm">{group.terms.join(", ")}</p>
		</div>
	);
}

type Props = {
	puzzle: WordLinkPuzzle;
	mode: "daily" | "practice";
	/** Draws the starting order of a new attempt; the daily passes a seeded one. */
	startRng?: Rng;
};

export function WordLinksGame({ puzzle, mode, startRng }: Props) {
	const messages = useMessages();
	const wordLinks = messages.games.wordLinks;
	const [attempt, setAttempt] = useState<WordLinkAttempt>(() =>
		resumeWordLinkAttempt(puzzle, loadWordLinkAttempt(puzzle.id), startRng),
	);
	const [selected, setSelected] = useState<string[]>([]);
	const [message, setMessage] = useState("");
	const { copied, copy } = useCopyFeedback();

	const solvedTerms = getSolvedTerms(puzzle, attempt);
	const remaining = attempt.order.filter(
		(term) => !solvedTerms.has(term.toUpperCase()),
	);

	useEffect(() => {
		saveWordLinkAttempt(attempt);
	}, [attempt]);

	const finished = attempt.status !== "playing";
	useSoundCues({
		guessed: attempt.solvedGroupIds.length,
		won: attempt.status === "won",
	});
	useEffect(() => {
		if (finished) rememberFinished([`word-links:${puzzle.id}`]);
	}, [finished, puzzle.id]);

	function toggle(term: string) {
		if (finished) {
			return;
		}
		setMessage("");
		setSelected((current) =>
			current.includes(term)
				? current.filter((candidate) => candidate !== term)
				: current.length < 4
					? [...current, term]
					: current,
		);
	}

	function submit() {
		const { result, attempt: next } = submitWordLinkGuess(
			puzzle,
			attempt,
			selected,
		);
		setAttempt(next);
		if (result.type === "correct") {
			setSelected([]);
			setMessage(result.won ? wordLinks.game.solved : wordLinks.game.correct);
			if (result.won && mode === "daily") {
				recordDailyResult(true);
			}
		} else if (result.type === "oneAway") {
			setMessage(wordLinks.game.oneAway);
		} else if (result.type === "wrong") {
			setMessage(wordLinks.game.notAGroup);
		} else if (result.type === "duplicateGuess") {
			setMessage(wordLinks.game.duplicateGuess);
		} else {
			setMessage(result.reason);
		}
		if ((result.type === "oneAway" || result.type === "wrong") && result.lost) {
			setMessage(wordLinks.game.outOfGuesses);
			setSelected([]);
			if (mode === "daily") {
				recordDailyResult(false);
			}
		}
	}

	async function share() {
		if (!(await copy(buildWordLinkShareText(puzzle, attempt)))) {
			setMessage(wordLinks.game.copyError);
		}
	}

	const solvedGroups = attempt.solvedGroupIds
		.map((id) => puzzle.groups.find((group) => group.id === id))
		.filter((group) => group !== undefined);
	const revealGroups =
		attempt.status === "lost"
			? sortGroupsByDifficulty(
					puzzle.groups.filter(
						(group) => !attempt.solvedGroupIds.includes(group.id),
					),
				)
			: [];

	return (
		<div className="mx-auto w-full max-w-xl">
			<div className="mb-3 flex items-center justify-between">
				<p className="text-sm text-slate-300">
					{wordLinks.game.intro}{" "}
					{mode === "daily"
						? wordLinks.game.dailyNotice
						: wordLinks.game.practiceNotice}
				</p>
				<p className="text-sm text-slate-300">
					<span className="sr-only">{wordLinks.game.mistakesRemainingSr}</span>
					{"●".repeat(Math.max(0, attempt.mistakeLimit - attempt.mistakes))}
					{"○".repeat(attempt.mistakes)}
				</p>
			</div>

			<div className="space-y-2">
				{solvedGroups.map((group) => (
					<GroupBlock key={group.id} group={group} />
				))}
			</div>

			{remaining.length > 0 && attempt.status !== "lost" ? (
				<div className="mt-2 grid grid-cols-4 gap-2">
					{remaining.map((term) => {
						const isSelected = selected.includes(term);
						return (
							<button
								key={term}
								type="button"
								onClick={() => toggle(term)}
								aria-pressed={isSelected}
								className={`min-h-11 rounded-md px-1 py-2 text-xs font-bold uppercase sm:text-sm ${
									isSelected
										? "bg-white text-slate-950"
										: "bg-white/10 text-white hover:bg-white/20"
								}`}
							>
								{term}
							</button>
						);
					})}
				</div>
			) : null}

			{revealGroups.length > 0 ? (
				<div className="mt-2 space-y-2">
					{revealGroups.map((group) => (
						<GroupBlock key={group.id} group={group} revealed />
					))}
				</div>
			) : null}

			{message ? (
				<output className="mt-3 block text-center club-error">{message}</output>
			) : null}

			<div className="mt-4 flex flex-wrap justify-center gap-3">
				{!finished ? (
					<>
						<button
							type="button"
							disabled={selected.length !== 4}
							onClick={submit}
							className="min-h-11 club-btn-primary disabled:cursor-not-allowed disabled:opacity-50"
						>
							{wordLinks.game.submit}
						</button>
						<button
							type="button"
							onClick={() =>
								setAttempt((current) => shuffleWordLinkOrder(current))
							}
							className="min-h-11 rounded-md club-btn-outline bg-white/10 px-5 py-2 font-bold text-white"
						>
							{wordLinks.game.shuffle}
						</button>
						<button
							type="button"
							disabled={selected.length === 0}
							onClick={() => setSelected([])}
							className="min-h-11 rounded-md club-btn-outline bg-white/10 px-5 py-2 font-bold text-white disabled:opacity-50"
						>
							{wordLinks.game.deselect}
						</button>
					</>
				) : (
					<button
						type="button"
						onClick={share}
						className="min-h-11 club-btn-primary"
					>
						{copied
							? messages.common.actions.copied
							: messages.common.endScreen.shareResult}
					</button>
				)}
			</div>
		</div>
	);
}
