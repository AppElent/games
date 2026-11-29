import type { Locale } from "./messages";

// The privacy policy and support page live on appelent.nl, one for every
// AppElent app (APP-630). The web's old /privacy and /support answer 301
// there (src/lib/legal-redirect.ts); the web and the phone link there directly.

export type LegalPage = "privacy" | "support";

const SITE = "https://appelent.nl";
/** Arcade Club's section in the shared policy. */
const APP_SECTION = "app-arcade";

/** appelent.nl's page in the given language: Dutch at the root, English under /en. */
export function legalPageUrl(page: LegalPage, locale: Locale): string {
	const prefix = locale === "nl" ? "" : "/en";
	const hash = page === "privacy" ? `#${APP_SECTION}` : "";
	return `${SITE}${prefix}/${page}${hash}`;
}
