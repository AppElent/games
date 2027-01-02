import { HUE_FILL, PLAYER_HUES } from "@arcadeclub/core/avatars";
import {
	type GameResult,
	resultStat,
	resultSummary,
} from "@arcadeclub/core/game-result";
import { useQuery } from "convex/react";
import { type ReactNode, type Ref, useState } from "react";
import { Avatar } from "#/components/profile/Avatar";
import { useMessages } from "#/lib/i18n";
import { useCopyFeedback } from "#/lib/use-copy-feedback";
import { api } from "../../../convex/_generated/api";

/** Games supply their own score sheets and seat-aware controls. */
export function ResultScreen({
	result,
	headingId,
	headingRef,
	children,
}: {
	result: GameResult;
	headingId?: string;
	headingRef?: Ref<HTMLHeadingElement>;
	children?: ReactNode;
}) {
	const t = useMessages();
	const overview = useQuery(api.profile.overview, result.daily ? "skip" : {});
	const stat = resultStat(t, result.game, overview?.stats);
	const { copy, copied } = useCopyFeedback();
	const [manual, setManual] = useState(false);
	async function share() {
		setManual(false);
		const text = resultSummary(t, result);
		if (navigator.share) {
			try {
				await navigator.share({ text });
				return;
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") return;
			}
		}
		setManual(!(await copy(text)));
	}
	return (
		<div
			className="game-result grid min-w-0 gap-3"
			data-game={result.game}
			data-celebrate={result.celebrate}
		>
			<div className="result-head relative flex flex-wrap items-center justify-center gap-2 text-center">
				{result.celebrate && (
					<span aria-hidden="true" className="result-confetti">
						{PLAYER_HUES.map((hue, i) => (
							<i
								key={hue}
								style={{
									backgroundColor: HUE_FILL[hue],
									left: `${10 + i * 16}%`,
									animationDelay: `${(i % 3) * 80}ms`,
								}}
							/>
						))}
					</span>
				)}
				{result.winners?.map((player) => (
					<Avatar
						key={player.id ?? player.name}
						{...player}
						size={40}
						className="ring-2 ring-current"
					/>
				))}
				<h2
					id={headingId}
					ref={headingRef}
					tabIndex={headingRef ? -1 : undefined}
					className="club-title min-w-0 text-2xl font-bold wrap-anywhere"
				>
					{result.title}
				</h2>
			</div>
			{result.finalScore && (
				<p className="text-center font-bold tabular-nums">
					{result.finalScore}
				</p>
			)}
			{stat ? (
				<p className="text-center text-sm tabular-nums">
					{t.catalog[result.game].title} · {stat}
				</p>
			) : null}
			{children}
			{!result.daily && (
				<button
					type="button"
					className="club-btn-outline min-h-11 justify-self-center rounded-full px-5 font-bold"
					onClick={() => void share()}
				>
					{copied ? t.common.actions.copied : t.common.endScreen.shareResult}
				</button>
			)}
			{manual ? (
				<div role="status">
					<p>{t.games.sudoku.daily.copyFailed}</p>
					<p className="select-all whitespace-pre-line">
						{resultSummary(t, result)}
					</p>
				</div>
			) : null}
		</div>
	);
}
