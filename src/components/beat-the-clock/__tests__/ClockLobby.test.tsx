// @vitest-environment jsdom
import { createClockState, pickTeam } from "@arcadeclub/core/beat-the-clock";
import { clockView } from "@arcadeclub/core/beat-the-clock-view";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { ClockLobby } from "../ClockLobby";
import { ClockWinner } from "../ClockResult";
import type { ClockScreenProps } from "../ClockRoom";

vi.mock("convex/react", () => ({
	useQuery: () => null,
	useConvexAuth: () => ({ isLoading: false, isAuthenticated: false }),
}));
vi.mock("qrcode", () => ({
	default: { toDataURL: () => Promise.resolve("data:image/png;base64,") },
}));

afterEach(cleanup);

function lobby({ alone = false, hostPicked = true } = {}) {
	let state = createClockState({
		packId: "everyday",
		locale: "en",
		turnSeconds: 30,
		target: 20,
		teamCount: 2,
	});
	if (!alone) {
		if (hostPicked) state = pickTeam(state, "a", 0);
		state = pickTeam(state, "b", 1);
	}
	const { deck: _deck, used: _used, turn: _turn, ...rest } = state;
	const publicState = { ...rest, deckLeft: 100, packWillRunLow: false };
	const participants = [
		{
			_id: "a",
			displayName: "Anna",
			role: "host",
			avatar: "fox" as const,
			hue: "pink" as const,
		},
		...(alone ? [] : [{ _id: "b", displayName: "Bram", role: "player" }]),
	];
	return {
		bundle: {
			session: { hostParticipantId: "a", joinCode: "ABCD" },
			state: publicState,
			participants,
			viewerId: "a",
		},
		view: clockView(publicState, participants, "a", "a", 0),
		actions: { pending: null, pickTeam: vi.fn() },
		now: 0,
		awayIds: new Set<string>(),
		joinUrl: "https://example.test/join",
		onSeeScores: vi.fn(),
	} as unknown as ClockScreenProps;
}

describe("Beat the Clock lobby teams", () => {
	it("shows every team member's avatar", () => {
		render(
			<LocaleProvider initialLocale="en">
				<ClockLobby {...lobby()} />
			</LocaleProvider>,
		);
		const anna = screen.getByText(/Anna/, { selector: "span" });
		const bram = screen.getByText("Bram", { selector: "span" });
		expect(anna.querySelector("img")).not.toBeNull();
		expect(bram.querySelector("img")).not.toBeNull();
	});

	it("a host alone sees themselves as host, with no team controls yet (APP-2243)", () => {
		render(
			<LocaleProvider initialLocale="en">
				<ClockLobby {...lobby({ alone: true })} />
			</LocaleProvider>,
		);
		expect(screen.getByText("Nobody has joined yet")).toBeTruthy();
		expect(
			screen.getByText("You're in as the host. Teams open once someone joins."),
		).toBeTruthy();
		expect(screen.queryByText(/No team yet/)).toBeNull();
		expect(screen.queryByRole("button", { name: "Shuffle teams" })).toBeNull();
	});

	it("once someone joins, the host's own no-team line and Shuffle appear", () => {
		render(
			<LocaleProvider initialLocale="en">
				<ClockLobby {...lobby({ hostPicked: false })} />
			</LocaleProvider>,
		);
		expect(screen.getByText("No team yet: Anna (you)")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Shuffle teams" })).toBeTruthy();
		expect(screen.queryByText("Nobody has joined yet")).toBeNull();
	});
});

it("shows the winning team first, then the host replay action", () => {
	const props = lobby();
	const playAgain = vi.fn();
	const state = {
		...props.bundle.state,
		phase: "finished" as const,
		scores: [24, 31],
		winners: [1],
	};
	render(
		<LocaleProvider initialLocale="en">
			<ClockWinner
				{...props}
				bundle={{ ...props.bundle, state }}
				actions={{ ...props.actions, playAgain }}
			/>
		</LocaleProvider>,
	);
	const rows = screen.getAllByRole("listitem");
	expect(rows[0].textContent).toContain("Bram");
	expect(rows[0].textContent).toContain("31");
	expect(rows[1].textContent).toContain("24");
	expect(screen.getByRole("button", { name: "Share result" })).toBeTruthy();
	screen.getByRole("button", { name: "Play again" }).click();
	expect(playAgain).toHaveBeenCalledWith(false);
});
