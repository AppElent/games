import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { type Locale, readClientLocale, useI18n } from "./index";

/**
 * The language the page shows, once it has hydrated. The root loader reads
 * this in the browser rather than the `lang` cookie, so a title always
 * matches the visible text, even when the cookie could not be written or
 * another tab changed it.
 */
let shownLocale: Locale | undefined;

/** The root loader's locale in the browser: the shown one, else the cookie. */
export function clientLoaderLocale(): Locale {
	return shownLocale ?? readClientLocale();
}

/**
 * Re-run every route's `head()` when the language changes without a
 * navigation (the language toggle, or the saved Clerk choice after sign-in),
 * so the document title follows.
 */
export function TitleSync() {
	const { locale } = useI18n();
	const router = useRouter();

	useEffect(() => {
		const changed = shownLocale !== undefined && shownLocale !== locale;
		shownLocale = locale;
		if (changed) void router.invalidate();
	}, [locale, router]);

	return null;
}

/** Test hook: forget the shown language between renders. */
export function resetShownLocale() {
	shownLocale = undefined;
}
