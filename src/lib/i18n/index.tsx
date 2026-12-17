import { DEFAULT_LOCALE } from "@arcadeclub/core/i18n/format";
import {
	LOCALES,
	type Locale,
	type Messages,
	messages,
} from "@arcadeclub/core/messages";
import { createI18n } from "./react";

export { fmt, playerCount, plural } from "@arcadeclub/core/i18n/format";
export type { Locale, Messages };

export const SUPPORTED_LOCALES = LOCALES;

export const {
	LocaleProvider,
	useI18n,
	useMessages,
	readClientLocale,
	hasExplicitLocaleChoice,
} = createI18n<Locale, Messages>({
	locales: SUPPORTED_LOCALES,
	fallback: DEFAULT_LOCALE,
	messages,
});
