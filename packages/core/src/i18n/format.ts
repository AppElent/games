/** The locale used when nothing better is known. */
export const DEFAULT_LOCALE = "en";

export function isLocale<L extends string>(
	locales: readonly L[],
	value: unknown,
): value is L {
	return (locales as readonly unknown[]).includes(value);
}

/**
 * Resolve the active locale: explicit cookie choice first, then the first
 * Accept-Language entry matching a supported locale, then the fallback.
 */
export function resolveLocale<L extends string>(
	locales: readonly L[],
	fallback: L,
	cookieValue: string | undefined,
	acceptLanguage: string | undefined,
): L {
	if (isLocale(locales, cookieValue)) {
		return cookieValue;
	}
	if (acceptLanguage) {
		for (const part of acceptLanguage.split(",")) {
			const tag = part.split(";")[0]?.trim().toLowerCase();
			if (!tag) {
				continue;
			}
			for (const locale of locales) {
				if (tag === locale || tag.startsWith(`${locale}-`)) {
					return locale;
				}
			}
		}
	}
	return fallback;
}

/** Interpolate {name} placeholders. Unknown placeholders are left as-is. */
export function fmt(
	template: string,
	params: Record<string, string | number>,
): string {
	return template.replace(/\{(\w+)\}/g, (match, key: string) =>
		key in params ? String(params[key]) : match,
	);
}

/**
 * Pick a plural form and fill {count}. Assumes one/other CLDR categories.
 *
 * Falls back to `count === 1 ? "one" : "other"` when `Intl.PluralRules` is
 * unavailable (e.g. Hermes/React Native — see appelent-packages#16). That
 * fallback is exact for any locale whose CLDR `one` category is `i = 1 and
 * v = 0` (English and Dutch both are).
 */
export function plural<L extends string>(
	locale: L,
	count: number,
	forms: { one: string; other: string },
): string {
	const category =
		typeof Intl?.PluralRules === "function"
			? new Intl.PluralRules(locale).select(count)
			: count === 1
				? "one"
				: "other";
	const template = category === "one" ? forms.one : forms.other;
	return fmt(template, { count });
}

/** How many can play: "2-5 players", or "4 players" when the number is fixed. */
export function playerCount(
	forms: { fixed: string; range: string },
	players: { min: number; max: number },
): string {
	return fmt(players.min === players.max ? forms.fixed : forms.range, players);
}

/**
 * Join names as a sentence list: "Noor", "Noor and Lotte", "Noor, Lotte and
 * Sam". `and` is the language's word. Hermes has no `Intl.ListFormat`, so
 * both apps use this.
 */
export function joinNames(names: readonly string[], and: string): string {
	if (names.length <= 1) return names[0] ?? "";
	return `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`;
}
