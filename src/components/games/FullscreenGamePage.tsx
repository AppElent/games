import type { ReactNode } from "react";
import {
	FullscreenGameShell,
	SHELL_SCROLL_AIR,
	SHELL_SCROLL_TOP,
} from "#/components/games/FullscreenGameShell";

type FullscreenGamePageProps = {
	title: string;
	/** Small line above `heading`, usually the game's name. */
	kicker?: string;
	/** The page's h1. */
	heading?: string;
	children: ReactNode;
	/** Tailwind max-width class for the content column. */
	maxWidthClassName?: string;
	/** Extra classes for the content column. */
	className?: string;
	/** The game's own header control; see `FullscreenGameShell`. */
	menu?: ReactNode;
	/** Extra choices in the default menu; see `FullscreenGameShell`. */
	menuActions?: ReactNode;
};

/**
 * Fullscreen surface for page-style game screens (lobbies, setup forms,
 * waiting rooms). The shell disables touch gestures globally, so this wrapper
 * restores vertical touch scrolling for its content, which scrolls below the
 * floating menu button rather than under it.
 */
export function FullscreenGamePage({
	title,
	kicker,
	heading,
	children,
	maxWidthClassName = "max-w-3xl",
	className,
	menu,
	menuActions,
}: FullscreenGamePageProps) {
	return (
		<FullscreenGameShell title={title} menu={menu} menuActions={menuActions}>
			<div
				className={`touch-pan-y overflow-y-auto overscroll-contain ${
					menu === undefined
						? `absolute inset-x-0 bottom-0 ${SHELL_SCROLL_TOP}`
						: "h-full"
				}`}
			>
				<div
					className={`mx-auto w-full px-4 ${menu === undefined ? SHELL_SCROLL_AIR : "pt-4"} pb-8 sm:px-6 ${maxWidthClassName} ${className ?? ""}`}
				>
					{kicker !== undefined ? (
						<p className="club-kicker mb-2">{kicker}</p>
					) : null}
					{heading !== undefined ? (
						<h1 className="club-title mb-4 text-4xl font-bold text-white">
							{heading}
						</h1>
					) : null}
					{children}
				</div>
			</div>
		</FullscreenGameShell>
	);
}
