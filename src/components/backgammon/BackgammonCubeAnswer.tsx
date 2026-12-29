import type { BackgammonBoardCube } from "#/components/backgammon/BackgammonBoard";
import { useMessages } from "#/lib/i18n";

/**
 * Take and Pass at full size under the board, on a portrait screen narrower
 * than `lg`, where the scaled board shrinks its own pair below a touch target.
 * The board hides its pair on the same screens, so only one pair shows.
 */
export function BackgammonCubeAnswer({ cube }: { cube?: BackgammonBoardCube }) {
	const { backgammon } = useMessages().games;
	if (!cube?.onTake || !cube.onPass) {
		return null;
	}
	return (
		<div
			data-testid="bg-cube-answer"
			className="hidden justify-center gap-6 px-3 pb-3 portrait:max-lg:flex"
		>
			<button
				type="button"
				onClick={() => void cube.onTake?.()}
				data-testid="bg-take-touch"
				disabled={cube.busy}
				className="min-h-12 min-w-32 club-btn-primary disabled:cursor-not-allowed disabled:opacity-50"
			>
				{backgammon.cube.takeButton}
			</button>
			<button
				type="button"
				onClick={() => void cube.onPass?.()}
				data-testid="bg-pass-touch"
				disabled={cube.busy}
				className="min-h-12 min-w-32 rounded-xl club-btn-outline bg-slate-900/70 px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
			>
				{backgammon.cube.passButton}
			</button>
		</div>
	);
}
