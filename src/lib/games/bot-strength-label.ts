import { tableBotStrength } from "@arcadeclub/core/bot-strength";
import { fmt, useMessages } from "#/lib/i18n";

/**
 * "Computer: Easy" for a table with computer players at a game that offers
 * a strength; null otherwise. A table that names none plays at Hard.
 */
export function useBotStrengthLabel(
	offersStrength: boolean,
	table: {
		options: readonly string[];
		seats: ReadonlyArray<{ botIndex: number | null }>;
	},
) {
	const words = useMessages().common.botStrength;
	if (!offersStrength || !table.seats.some((seat) => seat.botIndex !== null)) {
		return null;
	}
	return fmt(words.onTable, {
		strength: words[tableBotStrength(table.options)],
	});
}
