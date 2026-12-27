// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { RecentGames } from "#/routes/dashboard/index";
import type { Id } from "../../../../convex/_generated/dataModel";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	Link: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
afterEach(cleanup);
it.each([
	["en", "1st of 6", "11th of 12", "Won"],
	["nl", "1e van 6", "11e van 12", "Gewonnen"],
] as const)(
	"renders placements and ordinary results in %s",
	(locale, first, eleventh, won) => {
		const row = {
			sessionId: "a" as Id<"gameSessions">,
			gameType: "hitster" as const,
			variant: null,
			endedAt: 1,
			players: [],
			otherPlayers: 5,
			result: "won" as const,
			seconds: null,
		};
		render(
			<LocaleProvider initialLocale={locale}>
				<RecentGames
					recent={[
						{ ...row, placement: { position: 1, count: 6 } },
						{
							...row,
							sessionId: "b" as Id<"gameSessions">,
							result: "lost",
							placement: { position: 11, count: 12 },
						},
						{ ...row, sessionId: "c" as Id<"gameSessions">, otherPlayers: 1 },
					]}
				/>
			</LocaleProvider>,
		);
		for (const label of [first, eleventh, won])
			expect(screen.getByText(label)).toBeTruthy();
	},
);
