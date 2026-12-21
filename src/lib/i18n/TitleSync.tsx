import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useI18n } from "./index";

/**
 * Re-run every route's `head()` when the language changes without a
 * navigation (the language toggle, or the saved Clerk choice after sign-in),
 * so the document title follows. `setLocale` has already written the `lang`
 * cookie, which the root loader reads back as the new locale.
 */
export function TitleSync() {
	const { locale } = useI18n();
	const router = useRouter();
	const shown = useRef(locale);

	useEffect(() => {
		if (shown.current === locale) return;
		shown.current = locale;
		void router.invalidate();
	}, [locale, router]);

	return null;
}
