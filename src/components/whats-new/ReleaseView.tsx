import {
	formatWhatsNewDate,
	type WhatsNewLocale,
	type WhatsNewRelease,
	type WhatsNewScreenshot,
} from "@arcadeclub/core/whats-new";
import { fmt, type Messages, useI18n, useMessages } from "#/lib/i18n";

/** "Version 1.1.0", or "On the web" for a web-only release. */
export function releaseName(
	release: WhatsNewRelease,
	copy: Messages["whatsNew"],
): string {
	return release.version
		? fmt(copy.version, { version: release.version })
		: copy.webRelease;
}

/** A release's updates, newest first, each under its date. */
export function ReleaseUpdates({ release }: { release: WhatsNewRelease }) {
	const copy = useMessages().whatsNew;
	const { locale } = useI18n();
	return (
		<div className="divide-y divide-[var(--club-line)]">
			{release.updates.map((update, i) => (
				<div
					// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
					key={i}
					className="space-y-4 py-5 first:pt-0 last:pb-0"
				>
					<h3 className="text-sm font-bold text-[var(--club-muted)]">
						<a
							href={release.page[locale]}
							className="text-inherit underline decoration-[var(--club-line)] underline-offset-4 hover:text-[var(--club-text)]"
						>
							{formatWhatsNewDate(update.date, locale)}
						</a>
					</h3>
					{update.new.map((item, j) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
						<div key={j}>
							<h4 className="font-bold text-[var(--club-text)]">
								{item.title[locale]}
							</h4>
							<p className="mt-1 text-sm leading-6 text-[var(--club-muted)]">
								{item.body[locale]}
							</p>
							{item.screenshots.length > 0 ? (
								<div className="mt-3 flex items-start gap-2">
									{item.screenshots.map((shot) => (
										<Screenshot key={shot.url} shot={shot} locale={locale} />
									))}
								</div>
							) : null}
						</div>
					))}
					{update.fixed.length > 0 ? (
						<div>
							<h4 className="font-bold text-[var(--club-text)]">
								{copy.fixedHeading}
							</h4>
							<ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-6 text-[var(--club-muted)]">
								{update.fixed.map((line, k) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
									<li key={k}>{line[locale]}</li>
								))}
							</ul>
						</div>
					) : null}
				</div>
			))}
		</div>
	);
}

/** The feed's width and height reserve the space before the image loads. */
function Screenshot({
	shot,
	locale,
}: {
	shot: WhatsNewScreenshot;
	locale: WhatsNewLocale;
}) {
	return (
		<img
			src={shot.url}
			width={shot.width}
			height={shot.height}
			alt={shot.alt[locale]}
			loading="lazy"
			decoding="async"
			className="h-auto min-w-0 max-w-full flex-1 rounded-xl border border-[var(--club-line)]"
			style={{ aspectRatio: `${shot.width} / ${shot.height}` }}
		/>
	);
}
