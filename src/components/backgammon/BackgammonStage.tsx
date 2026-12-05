import type { ReactNode } from "react";
import { BACKGAMMON_DESIGN_WIDTH } from "#/components/backgammon/BackgammonBoard";
import { RotateHint } from "#/components/games/FitScale";
import { MatchStage } from "#/components/games/match/MatchStage";

/**
 * The backgammon board scaled to fit, clear of the menu button in landscape.
 * `children` sit under the board, never over it.
 */
export function BackgammonStage({
	board,
	align,
	children,
}: {
	board: ReactNode;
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
			<RotateHint />
			{children}
		</MatchStage>
	);
}
