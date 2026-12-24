import { Link } from "@tanstack/react-router";
import { Gamepad2 } from "lucide-react";
import { HeaderUser } from "#/lib/auth";
import { useMessages } from "#/lib/i18n";
import LanguageToggle from "./LanguageToggle";
import { InvitesBadge } from "./profile/InvitesBadge";
import ThemeToggle from "./ThemeToggle";

export default function Header() {
	const messages = useMessages();

	return (
		<header className="club-header sticky top-0 z-50">
			<nav className="club-wrap flex flex-wrap items-center gap-x-4 gap-y-0 py-1.5 sm:py-2.5">
				<Link
					to="/"
					className="inline-flex min-h-11 items-center gap-2 text-[17px] font-extrabold no-underline"
				>
					<span className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--club-cyan)] text-[var(--club-on-accent)]">
						<Gamepad2 className="h-4 w-4" />
					</span>
					Arcade Club
				</Link>

				<div className="order-3 flex w-full items-center gap-4 text-sm font-bold sm:order-none sm:w-auto">
					{/*
					 * "Games" and the logo both point to "/" on purpose: the logo is the
					 * brand mark, while "Games" is the labeled catalog nav item that also
					 * carries the active-state highlight (via activeProps). Home is the
					 * game catalog, so there is no separate games-index route to link to.
					 */}
					<Link
						to="/"
						className="club-nav-link"
						activeProps={{ className: "club-nav-link is-active" }}
					>
						{messages.common.header.games}
					</Link>
					<Link
						to="/join"
						className="club-nav-link"
						activeProps={{ className: "club-nav-link is-active" }}
					>
						{messages.common.header.join}
					</Link>
					<Link
						to="/dashboard"
						className="club-nav-link"
						activeProps={{ className: "club-nav-link is-active" }}
					>
						{messages.common.header.dashboard}
						<InvitesBadge />
					</Link>
				</div>

				<div className="ml-auto flex items-center gap-2">
					<HeaderUser />
					<LanguageToggle />
					<ThemeToggle />
				</div>
			</nav>
		</header>
	);
}
