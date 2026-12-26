import { FEATURES } from "@arcadeclub/core/features";
import { resultActions } from "@arcadeclub/core/game-result";
import { GAME_TYPES } from "@arcadeclub/core/games";
// @vitest-environment jsdom
import { messages } from "@arcadeclub/core/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { BackgammonMatch } from "../../backgammon/BackgammonMatch";
import { ClockWinner } from "../../beat-the-clock/ClockResult";
import { EndOverlay } from "../../cards/EndOverlay";
import { DiceEnd } from "../../dice/End";
import { HitsterStage } from "../../hitster/HitsterStage";
import { CompletedBanner } from "../../sudoku/PuzzleChrome";

vi.mock("../FullscreenGameShell", () => ({
	SHELL_SCROLL_TOP: "",
	SHELL_SCROLL_AIR: "",
	FullscreenGameShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../../backgammon/BackgammonStage", () => ({
	BackgammonStage: () => null,
}));
vi.mock("../../backgammon/BackgammonRulesSheet", () => ({
	BackgammonRulesSheet: () => null,
}));
const rematch = vi.fn();
vi.mock("../match/useDuel", () => ({
	useDuel: () => ({
		participantId: "a",
		localColor: "white",
		opponentJoined: true,
		finished: true,
		occupant: () => null,
		isActive: () => false,
		seatAction: () => rematch,
	}),
}));

vi.mock("convex/react", () => ({
	useMutation: () => vi.fn(),
	useQuery: () => null,
}));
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
function table(game: "cards" | "dice", you: number | null) {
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
	expect(result?.querySelector(".result-confetti") !== null).toBe(you === 0);
	const button = screen.queryByRole("button", {
		name: messages.en.games[game].table.playAgain,
	});
	if (you === null) expect(button).toBeNull();
	else {
		fireEvent.click(button as HTMLElement);
		expect(rematch).toHaveBeenCalledOnce();
	}
}
function sudoku() {
	const result = finish("sudoku", <CompletedBanner elapsedLabel="12:48" />);
	expect(result?.textContent).toContain("12:48");
	expect(screen.getAllByRole("button")).toHaveLength(1);
}
function backgammon() {
	const bundle = {
		session: { title: "Backgammon" },
		participants: [{ _id: "a", displayName: "Anna" }],
		state: {
			winnerParticipantId: "a",
			off: { white: 15, black: 9 },
			bar: { white: 0, black: 0 },
			dice: [],
			usedDice: [],
			activeColor: "white",
		},
	};
	const result = finish(
		"backgammon",
		<BackgammonMatch bundle={bundle as never} shareUrl="" />,
	);
	expect(result?.textContent).toContain("15 – 9");
	fireEvent.click(
		screen.getByRole("button", { name: messages.en.common.match.rematch }),
	);
	expect(rematch).toHaveBeenCalledOnce();
}
function hitster() {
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
}
function clock() {
	const playAgain = vi.fn();
	const props = {
		bundle: {
			session: { hostParticipantId: "a" },
			state: {
				phase: "finished",
				teamCount: 2,
				scores: [31, 24],
				round: 14,
				winners: [0],
				described: [],
			},
		},
		view: {
			isHost: true,
			myTeam: 0,
			name: () => "Anna",
			teamMembers: () => [],
		},
		actions: { pending: null, playAgain },
	};
	finish(
		"beat-the-clock",
		<ClockWinner
			{...(props as unknown as React.ComponentProps<typeof ClockWinner>)}
		/>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Play again" }));
	expect(playAgain).toHaveBeenCalledWith(false);
}
const fixtures = {
	"card-games": () => table("cards", 0),
	"dice-games": () => table("dice", 0),
	backgammon,
	sudoku,
	hitster,
	"beat-the-clock": clock,
} satisfies Record<keyof typeof resultActions, () => void | Promise<void>>;
for (const feature of FEATURES) {
	if (
		!GAME_TYPES.some((game) => game === feature.id) ||
		!feature.platforms.some((p) => p === "mobile")
	)
		continue;
	it(`${feature.id} renders its finished result and seat-appropriate actions`, async () => {
		const game = feature.id as keyof typeof fixtures;
		expect(resultActions[game]).toBe(
			game === "sudoku"
				? null
				: game === "hitster" || game === "beat-the-clock"
					? "playAgain"
					: "rematch",
		);
		await fixtures[game]();
	});
}
for (const game of ["cards", "dice"] as const)
	it(`${game} spectators cannot rematch`, () => table(game, null));
