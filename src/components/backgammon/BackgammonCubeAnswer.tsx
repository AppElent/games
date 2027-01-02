import type { BackgammonBoardCube } from "#/components/backgammon/BackgammonBoard";
import { useMessages } from "#/lib/i18n";

/**
 * Screens where the scaled board shrinks its own Take and Pass below a touch
 * target: portrait below `lg`, and a touch screen in landscape below `lg`.
 * There the board hides its pair (`CUBE_ANSWER_IN_BOARD`) and
 * `BackgammonCubeAnswer` shows a full-size pair under it, so only one shows.
 */
const CUBE_ANSWER_UNDER_BOARD =
	"portrait:max-lg:flex landscape:max-lg:pointer-coarse:flex";
export const CUBE_ANSWER_IN_BOARD =
	"portrait:max-lg:hidden landscape:max-lg:pointer-coarse:hidden";

/** Take and Pass at full size under the board, on the screens above. */
export function BackgammonCubeAnswer({ cube }: { cube?: BackgammonBoardCube }) {
	const { backgammon } = useMessages().games;
	if (!cube?.onTake || !cube.onPass) {
		return null;
	}
	return (
		<div
			data-testid="bg-cube-answer"
			className={`hidden justify-center gap-6 px-3 pb-3 landscape:pb-1 ${CUBE_ANSWER_UNDER_BOARD}`}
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
