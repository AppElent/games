// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useHeartbeat } from "#/lib/games/use-heartbeat";
import { LocaleProvider } from "#/lib/i18n";
import { QuizHostView } from "../QuizHostView";

vi.mock("convex/react", () => ({
	useMutation: () => vi.fn(),
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: false }),
}));
vi.mock("#/lib/games/seat", () => ({
	useSeat: () => ({ participantId: "wim", refused: false }),
}));
vi.mock("#/lib/games/use-heartbeat", () => ({ useHeartbeat: vi.fn() }));
vi.mock("#/lib/games/sessions", () => ({ useGuestId: () => "guest" }));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
}));

afterEach(cleanup);

const answer = (participantId: string, score: number) => ({
	_id: `${participantId}-q1`,
	participantId,
	questionId: "q1",
	selectedChoiceIds: ["a"],
	correct: score > 0,
	score,
});

/**
 * A finished quiz: Wim took over hosting during it and won, Hanna hosted
 * first and answered nothing, Kees was removed (the bundle leaves out his
 * answers), Sara only watched, Pim came second.
 */
function finishedQuiz() {
	return {
		session: {
			_id: "session",
			title: "Pub quiz",
			joinCode: "ABCD",
			hostParticipantId: "wim",
			status: "completed",
			winnerParticipantIds: ["wim"],
		},
		participants: [
			{ _id: "hanna", displayName: "Hanna", role: "player" },
			{ _id: "wim", displayName: "Wim", role: "host" },
			{ _id: "kees", displayName: "Kees", role: "player", kickedAt: 5 },
			{ _id: "sara", displayName: "Sara", role: "watcher" },
			{ _id: "pim", displayName: "Pim", role: "player" },
		],
		quizState: {
			phase: "finished",
			currentQuestionIndex: 0,
			showCorrectAnswer: true,
		},
		quizSet: { questions: [] },
		answers: [answer("wim", 1000), answer("pim", 500)],
		players: ["wim", "pim"],
		winners: ["wim"],
	} as unknown as ComponentProps<typeof QuizHostView>["bundle"];
}

describe("QuizHostView once the quiz is over", () => {
	it("names the winner and ranks only who answered", () => {
		render(
			<LocaleProvider initialLocale="en">
				<QuizHostView bundle={finishedQuiz()} />
			</LocaleProvider>,
		);
		expect(screen.getByText("Wim wins!")).toBeTruthy();
		expect(screen.getByText("1000 points")).toBeTruthy();
		const scoreboard = screen
			.getByRole("heading", { name: "Scoreboard" })
			.closest("section");
		if (!scoreboard) throw new Error("no scoreboard");
		const rows = within(scoreboard)
			.getAllByRole("listitem")
			.map((row) => row.textContent);
		expect(rows).toHaveLength(2);
		expect(rows[0]).toContain("Wim");
		expect(rows[1]).toContain("Pim");
		// The finished quiz's hosting stays where it is.
		expect(screen.queryByRole("button", { name: /the host/ })).toBeNull();
		// The host's screen keeps their seat warm, so friends see the room.
		expect(useHeartbeat).toHaveBeenLastCalledWith("wim");
	});
});
