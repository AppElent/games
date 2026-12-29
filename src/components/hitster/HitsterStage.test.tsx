// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import type { HitsterBundle } from "./HitsterBits";
import { HitsterStage } from "./HitsterStage";

const mutate = vi.fn((..._args: unknown[]) => Promise.resolve(null));
vi.mock("convex/react", async () => {
	const { getFunctionName } = await import("convex/server");
	return {
		useMutation: (reference: never) => (args: unknown) =>
			mutate(getFunctionName(reference), args),
	};
});
vi.mock("#/lib/games/sessions", () => ({ useGuestId: () => "guest" }));

afterEach(() => {
	cleanup();
	mutate.mockClear();
});

/** Bob's turn in round 3; his timeline holds one card. */
function turn(state: Record<string, unknown> = {}) {
	return {
		session: { _id: "session-1", hostParticipantId: "Ann" },
		participants: [
			{ _id: "Ann", displayName: "Ann", role: "host" },
			{ _id: "Bob", displayName: "Bob", role: "player" },
			{ _id: "Cy", displayName: "Cy", role: "player" },
		],
		state: {
			mode: "original",
			packId: "normal",
			phase: "nowPlaying",
			targetCards: 10,
			turnOrder: ["Ann", "Bob", "Cy"],
			activeIndex: 1,
			roundNumber: 3,
			roundStartedAt: 300,
			timelines: [
				{ participantId: "Ann", cardIds: ["normal-1"] },
				{ participantId: "Bob", cardIds: ["normal-2"] },
				{ participantId: "Cy", cardIds: ["normal-3"] },
			],
			tokens: [],
			stealClaims: [],
			...state,
		},
	} as unknown as HitsterBundle;
}

function renderStage(bundle: HitsterBundle, participantId: string) {
	return render(
		<LocaleProvider initialLocale="en">
			<HitsterStage bundle={bundle} participantId={participantId as never} />
		</LocaleProvider>,
	);
}

describe("Music Timeline gap preview (APP-2235)", () => {
	it("shares the active player's chosen gap, without guessing", () => {
		renderStage(turn(), "Bob");
		fireEvent.click(screen.getByRole("button", { name: /position 2/ }));
		expect(mutate).toHaveBeenCalledWith("hitster:previewGap", {
			sessionId: "session-1",
			participantId: "Bob",
			guestId: "guest",
			turnStartedAt: 300,
			dropIndex: 1,
		});
		expect(mutate).toHaveBeenCalledTimes(1);
	});

	it("shows a spectator the gap the active player is looking at, then the lock-in", () => {
		const preview = { participantId: "Bob", turnStartedAt: 300, dropIndex: 0 };
		const view = renderStage(turn({ previewGap: preview }), "Cy");
		expect(screen.getByTestId("active-timeline").textContent).toMatch(
			/Rolling/,
		);
		expect(screen.getByTestId("watched-gap").textContent).toBe(
			"Bob is looking here",
		);
		view.unmount();

		renderStage(
			turn({
				previewGap: preview,
				pendingGuess: { participantId: "Bob", dropIndex: 1 },
			}),
			"Cy",
		);
		expect(screen.getByTestId("watched-gap").textContent).toBe(
			"Bob locked in here",
		);
	});

	it("never previews a steal, and the watched timeline returns once it is in", () => {
		const view = renderStage(
			turn({
				tokens: [{ participantId: "Cy", tokens: 1 }],
				previewGap: { participantId: "Bob", turnStartedAt: 300, dropIndex: 0 },
			}),
			"Cy",
		);
		fireEvent.click(screen.getByRole("button", { name: /Steal for 1 token/ }));
		expect(screen.queryByTestId("active-timeline")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: /position 1/ }));
		expect(mutate).not.toHaveBeenCalledWith(
			"hitster:previewGap",
			expect.anything(),
		);
		view.rerender(
			<LocaleProvider initialLocale="en">
				<HitsterStage
					bundle={turn({
						tokens: [{ participantId: "Cy", tokens: 0 }],
						stealClaims: [{ participantId: "Cy", submittedAt: 1 }],
						previewGap: {
							participantId: "Bob",
							turnStartedAt: 300,
							dropIndex: 0,
						},
					})}
					participantId={"Cy" as never}
				/>
			</LocaleProvider>,
		);
		expect(screen.getByTestId("watched-gap").textContent).toBe(
			"Bob is looking here",
		);
	});

	it("shows no gap without a live preview", () => {
		renderStage(
			turn({
				previewGap: { participantId: "Bob", roundNumber: 2, dropIndex: 0 },
			}),
			"Cy",
		);
		expect(screen.getByTestId("active-timeline")).toBeTruthy();
		expect(screen.queryByTestId("watched-gap")).toBeNull();
	});
});

describe("Music Timeline steal form (APP-2302)", () => {
	it("cancels a steal without claiming, brings back the watched timeline and can reopen", () => {
		renderStage(
			turn({
				tokens: [{ participantId: "Cy", tokens: 1 }],
				previewGap: { participantId: "Bob", turnStartedAt: 300, dropIndex: 0 },
			}),
			"Cy",
		);
		const steal = () =>
			screen.getByRole("button", { name: /Steal for 1 token/ });
		fireEvent.click(steal());
		expect(screen.queryByTestId("active-timeline")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(mutate).not.toHaveBeenCalled();
		expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
		expect(screen.getByTestId("watched-gap").textContent).toBe(
			"Bob is looking here",
		);
		expect(document.activeElement).toBe(steal());

		fireEvent.click(steal());
		expect(
			screen.getByText("Steal: place it on your own timeline"),
		).toBeTruthy();
	});

	it("says only that the placement is locked once the active player locks in", () => {
		renderStage(
			turn({ pendingGuess: { participantId: "Bob", dropIndex: 1 } }),
			"Cy",
		);
		expect(screen.getByText("Bob locked in their placement.")).toBeTruthy();
		expect(screen.queryByText(/is placing the song/)).toBeNull();
	});
});
