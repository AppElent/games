import type { ReactNode } from "react";
import {
	BACKGAMMON_DESIGN_WIDTH,
	type BackgammonBoardCube,
} from "#/components/backgammon/BackgammonBoard";
import { BackgammonCubeAnswer } from "#/components/backgammon/BackgammonCubeAnswer";
import { RotateHint } from "#/components/games/FitScale";
import { MatchStage } from "#/components/games/match/MatchStage";

/**
 * The backgammon board scaled to fit, clear of the menu button in landscape.
 * `children` sit under the board, never over it; on a portrait screen the
 * cube's Take and Pass come first there, at full size.
 */
export function BackgammonStage({
	board,
	cube,
	align,
	children,
}: {
	board: ReactNode;
	/** The cube the board shows, so its answer can sit outside the scaled board. */
	cube?: BackgammonBoardCube;
	align?: "center" | "top";
	children?: ReactNode;
}) {
	return (
		<MatchStage
			designWidth={BACKGAMMON_DESIGN_WIDTH}
			align={align}
			insetClassName="landscape:pt-1 landscape:pl-14"
			board={board}
		>
			<BackgammonCubeAnswer cube={cube} />
			<RotateHint />
			{children}
		</MatchStage>
	);
}
