import type { ReactNode } from "react";

/**
 * The game tables' toast: a short message on a dark chip, the same in both
 * themes. An `alert` is a table's error; the table's `className` floats it
 * where it covers nothing the player needs. An `info` toast is calm and sits
 * in the page's flow, as the first-game coach's tips do, with `actions` for
 * its buttons. Its live region is the caller's, so it can stay mounted.
 */
export function Toast({
	tone = "alert",
	className = "",
	children,
	actions,
}: {
	tone?: "alert" | "info";
	className?: string;
	children: ReactNode;
	actions?: ReactNode;
}) {
	return (
		<div
			role={tone === "alert" ? "alert" : undefined}
			data-tone={tone}
			className={`game-toast ${actions ? "flex flex-wrap items-center gap-x-3 gap-y-2" : ""} ${className}`}
		>
			<p className="min-w-0 flex-1 leading-snug">{children}</p>
			{actions ? <div className="flex shrink-0 gap-2">{actions}</div> : null}
		</div>
	);
}
