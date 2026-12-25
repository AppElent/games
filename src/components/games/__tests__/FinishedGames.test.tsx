// @vitest-environment jsdom
import { messages } from "@arcadeclub/core/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { EndOverlay } from "../../cards/EndOverlay";
import { DiceEnd } from "../../dice/End";
import { HitsterStage } from "../../hitster/HitsterStage";
import { CompletedBanner } from "../../sudoku/PuzzleChrome";
import { GameEndScreen } from "../GameEndScreen";

vi.mock("convex/react", () => ({ useQuery: () => null }));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
afterEach(cleanup);

function finish(game: string, child: ReactNode) {
	const { container } = render(
		<LocaleProvider initialLocale="en">{child}</LocaleProvider>,
	);
	const result = container.querySelector(".game-result");
	expect(result?.getAttribute("data-game")).toBe(game);
	expect(
		screen.getByRole("button", {
			name: messages.en.common.endScreen.shareResult,
		}),
	).toBeTruthy();
	return result;
}
for (const game of ["cards", "dice"] as const) {
	for (const you of [0, null]) {
		it(`${game} only lets a seated player rematch (seat ${you})`, () => {
			HTMLDialogElement.prototype.showModal = function () {
				this.open = true;
			};
			const rematch = vi.fn();
			const props = {
				table: { you, seats: [{ name: "Anna" }] } as never,
				controls: { rematch, pending: false } as never,
				winners: [0],
			};
			const result = finish(
				`${game === "cards" ? "card" : "dice"}-games`,
				game === "cards" ? (
					<EndOverlay {...props} title="Anna wins" />
				) : (
					<DiceEnd {...props} rows={[{ seat: 0, value: 31 }]} />
				),
			);
			expect(result?.querySelector(".result-confetti") !== null).toBe(
				you === 0,
			);
			const button = screen.queryByRole("button", {
				name: messages.en.games[game].table.playAgain,
			});
			if (you === null) expect(button).toBeNull();
			else {
				fireEvent.click(button as HTMLElement);
				expect(rematch).toHaveBeenCalledOnce();
			}
		});
	}
}
it("keeps Sudoku time and has no rematch", () => {
	const result = finish("sudoku", <CompletedBanner elapsedLabel="12:48" />);
	expect(result?.textContent).toContain("12:48");
	expect(screen.getAllByRole("button")).toHaveLength(1);
});
it("offers the supported backgammon rematch alongside the final score", () => {
	const rematch = vi.fn();
	const result = finish(
		"backgammon",
		<GameEndScreen
			heading="Anna wins"
			result={{ game: "backgammon", title: "Anna wins", finalScore: "15 – 9" }}
			onRematch={rematch}
		/>,
	);
	expect(result?.textContent).toContain("15 – 9");
	fireEvent.click(
		screen.getByRole("button", { name: messages.en.common.match.rematch }),
	);
	expect(rematch).toHaveBeenCalledOnce();
});
it("celebrates a shared Music Timeline win without a single winner avatar", () => {
	const bundle = {
		session: { hostParticipantId: "b" },
		participants: [{ _id: "a", displayName: "Anna" }],
		state: {
			phase: "finished",
			mode: "coop",
			coopResult: "won",
			turnOrder: ["a"],
			activeIndex: 0,
			tokens: [],
			timelines: [],
			stealClaims: [],
			targetCards: 20,
		},
	};
	const result = finish(
		"hitster",
		<HitsterStage bundle={bundle as never} participantId={"a" as never} />,
	);
	expect(result?.textContent).toContain(
		messages.en.games.hitster.stage.coopWon,
	);
	expect(result?.querySelectorAll(".result-confetti i")).toHaveLength(6);
	expect(result?.textContent).toContain(
		messages.en.games.hitster.stage.waitingForPlayAgain,
	);
});
