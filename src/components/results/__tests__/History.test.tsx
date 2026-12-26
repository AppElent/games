// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import type { ComponentType, ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { Route } from "#/routes/dashboard/results.$sessionId";

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (options: unknown) => ({
		options,
		useParams: () => ({ sessionId: "s" }),
	}),
	Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
let gameType: string;
let details: unknown;
vi.mock("convex/react", () => ({
	useQuery: (fn: never) => {
		switch (getFunctionName(fn)) {
			case "sessions:getBundle":
				return { session: { gameType, title: "Friday" }, participants: [] };
			case "profile:resultDetails":
				return details;
			default:
				return null;
		}
	},
}));
afterEach(cleanup);
function show(game: string, fields: object) {
	gameType = game;
	details = { players: [], ...fields };
	const Page = Route.options.component as ComponentType;
	render(
		<LocaleProvider initialLocale="en">
			<Page />
		</LocaleProvider>,
	);
}
it.each([
	["sudoku", { elapsedSeconds: 588 }, /9:48/],
	["backgammon", { off: { white: 15, black: 9 } }, /15 – 9/],
	["beat-the-clock", { teamScores: [24, 31] }, /Rockets 31.*Comets 24/],
	["hitster", { sharedCards: 17, coopResult: "lost" }, /17/],
] as const)("shows the saved %s result", (game, fields, score) => {
	show(game, fields);
	expect(screen.getByText(score)).toBeTruthy();
});
it("shows Music Timeline scores in placement order", () => {
	show("hitster", {
		players: [
			{ name: "Anna", participantId: "a", rank: 2, score: 7 },
			{ name: "Bob", participantId: "b", won: true, rank: 1, score: 10 },
		],
	});
	expect(
		screen.getAllByText(/^(10|7)$/).map((node) => node.textContent),
	).toEqual(["10", "7"]);
});
