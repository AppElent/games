import { legalPageUrl } from "@arcadeclub/core/legal";
import { Link } from "@tanstack/react-router";
import { fmt, useI18n, useMessages } from "#/lib/i18n";

export default function Footer() {
	const year = new Date().getFullYear();
	const messages = useMessages();
	const { locale } = useI18n();

	return (
		<footer className="mt-16 border-t border-[var(--club-line)] px-4 py-8 text-sm text-[var(--club-muted)]">
			<div className="club-wrap flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
				<p className="m-0">{fmt(messages.common.footer.copyright, { year })}</p>
				<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
					<Link
						to="/about"
						className="whitespace-nowrap text-[var(--club-muted)] no-underline hover:text-[var(--club-text)] hover:underline"
						activeProps={{ className: "text-[var(--club-text)] underline" }}
					>
						{messages.common.footer.about}
					</Link>
					<Link
						to="/whats-new"
						className="whitespace-nowrap text-[var(--club-muted)] no-underline hover:text-[var(--club-text)] hover:underline"
						activeProps={{ className: "text-[var(--club-text)] underline" }}
					>
						{messages.whatsNew.title}
					</Link>
					<a
						href={legalPageUrl("privacy", locale)}
						className="whitespace-nowrap text-[var(--club-muted)] no-underline hover:text-[var(--club-text)] hover:underline"
					>
						{messages.common.footer.privacy}
					</a>
					<span className="m-0">{messages.common.footer.tagline}</span>
				</div>
			</div>
		</footer>
	);
}
