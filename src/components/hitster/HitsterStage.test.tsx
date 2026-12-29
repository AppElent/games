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
			roundNumber: 3,
			dropIndex: 1,
		});
		expect(mutate).toHaveBeenCalledTimes(1);
	});

	it("shows a spectator the gap the active player is looking at, then the lock-in", () => {
		const preview = { participantId: "Bob", roundNumber: 3, dropIndex: 0 };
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
