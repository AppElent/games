import { DEFAULT_LOCALE, fmt, isLocale } from "@arcadeclub/core/i18n/format";
import {
	LOCALES,
	type Locale,
	type Messages,
	messages,
} from "@arcadeclub/core/messages";

/** The slice of a route match that `pageHead` reads: the root's loader data. */
type HeadMatch = { loaderData?: unknown };

/**
 * The locale the root loader resolved for this load: the `lang` cookie or
 * Accept-Language on the server, the language the page shows (`TitleSync`)
 * in the browser. Child
 * `head()` runs after every loader in the lane, so the root's data is ready.
 */
export function headLocale(matches: readonly HeadMatch[]): Locale {
	const data = matches[0]?.loaderData;
	const locale =
		data && typeof data === "object" && "locale" in data
			? data.locale
			: undefined;
	return isLocale(LOCALES, locale) ? locale : DEFAULT_LOCALE;
}

/** "Wat is er nieuw · Arcade Club": the page's own name, then the brand. */
export function pageTitle(
	locale: Locale,
	pick: (messages: Messages) => string,
): string {
	const text = messages[locale];
	return fmt(text.common.pageTitles.format, {
		page: pick(text),
		brand: text.common.pageTitles.brand,
	});
}

/**
 * A route's `head()` result with a localized document title, so tabs, history
 * and screen readers can tell pages apart (web-design standard).
 *
 * ```ts
 * head: ({ matches }) => pageHead(matches, (m) => m.common.pageTitles.account),
 * ```
 */
export function pageHead(
	matches: readonly HeadMatch[],
	pick: (messages: Messages) => string,
) {
	return { meta: [{ title: pageTitle(headLocale(matches), pick) }] };
}
