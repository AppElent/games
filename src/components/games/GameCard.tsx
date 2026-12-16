import { gameArt, type IllustratedGame } from "@arcadeclub/core/game-art";
import type { GameType } from "@arcadeclub/core/games";
import { ChevronRight } from "lucide-react";
import type { CSSProperties } from "react";
import { getVisibleGames } from "#/lib/games/catalog";
import { useMessages } from "#/lib/i18n";

type Props = {
	id: GameType;
	href?: string;
	title?: string;
	detail?: string;
	chip?: string;
	wide?: boolean;
	action?: () => void;
	disabled?: boolean;
	button?: string;
};

export function GameCard({
	id,
	href,
	title,
	detail,
	chip,
	wide,
	action,
	disabled,
	button,
}: Props) {
	const {
		catalog,
		common: { home },
	} = useMessages();
	const game = getVisibleGames().find((g) => g.type === id);
	if (!game) return null;
	const art = id in gameArt ? (id as IllustratedGame) : null;
	const Icon = game.icon;
	const text = catalog[id];
	const props = {
		"data-game": id,
		className: `club-catalog-card${wide ? " club-starter" : ""}`,
		style: { "--game-hue": `var(--club-${game.accent})` } as CSSProperties,
	};
	const content = (
		<>
			<span className="club-game-icon" aria-hidden="true">
				{art ? (
					<img
						alt=""
						width={wide ? 120 : 64}
						height={wide ? 120 : 64}
						src={`data:image/svg+xml,${encodeURIComponent(gameArt[art])}`}
					/>
				) : (
					<Icon className="size-7" />
				)}
			</span>
			<span className="min-w-0 flex-1">
				<strong className="club-title block text-lg font-extrabold leading-tight">
					{title ?? text.title}
				</strong>
				<span className="mt-1 block text-sm text-[var(--club-muted)]">
					{detail ?? (art ? home.taglines[art] : text.tagline)}
				</span>
				{!wide && (
					<span className="mt-2 flex flex-wrap gap-1 text-xs font-bold text-[var(--club-muted)]">
						<span className="club-chip">
							{chip ?? (art ? home.players[art] : text.stats)}
						</span>
						{!chip && id !== "backgammon" && (
							<span className="club-chip">
								{!art ? "Web" : id === "sudoku" ? home.offline : home.online}
							</span>
						)}
					</span>
				)}
			</span>
			{button ? (
				<span className="club-chip text-sm font-bold">{button}</span>
			) : (
				<ChevronRight
					aria-hidden="true"
					className="size-4 shrink-0 text-[var(--club-muted)]"
				/>
			)}
		</>
	);
	return action ? (
		<button {...props} type="button" disabled={disabled} onClick={action}>
			{content}
		</button>
	) : (
		<a {...props} href={href ?? game.route}>
			{content}
		</a>
	);
}
