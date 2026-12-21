/** "What's new" on the Account page, which is the web's settings (APP-1957). */
import { Link } from "@tanstack/react-router";
import { useMessages } from "#/lib/i18n";

export function WhatsNewLink() {
	const copy = useMessages().whatsNew;
	return (
		<section className="rm-panel mt-6 p-4" aria-labelledby="whats-new-entry">
			<h2 id="whats-new-entry" className="rm-label">
				{copy.title}
			</h2>
			<Link
				to="/whats-new"
				className="mt-3 inline-flex items-center gap-2 rounded-md club-btn-outline px-4 py-2 font-bold text-[var(--club-text)] no-underline"
			>
				{copy.entry}
			</Link>
		</section>
	);
}
