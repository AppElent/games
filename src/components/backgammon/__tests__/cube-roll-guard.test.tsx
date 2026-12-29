// @vitest-environment jsdom
import { createInitialBackgammonState } from "@arcadeclub/core/backgammon";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "#/lib/i18n";
import { BackgammonMatch } from "../BackgammonMatch";

/** Each mutation by name; `offerDouble` answers only when the test settles it. */
let settleOffer: () => void = () => {};
const mutate = vi.fn((name: string, _args: unknown) =>
	name === "backgammon:offerDouble"
		? new Promise<null>((resolve) => {
				settleOffer = () => resolve(null);
			})
		: Promise.resolve(null),
);
vi.mock("convex/react", async () => {
	const { getFunctionName } = await import("convex/server");
	return {
		useMutation: (reference: never) => (args: unknown) =>
			mutate(getFunctionName(reference), args),
		useConvexAuth: () => ({ isLoading: false, isAuthenticated: false }),
	};
});
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children }: { children?: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("#/lib/games/seat", () => ({
	useSeat: () => ({ participantId: "white-seat", refused: false }),
}));
vi.mock("#/lib/games/sessions", () => ({ useGuestId: () => "guest" }));
vi.mock("#/lib/games/use-room-presence", () => ({
	useRoomPresence: () => ({ removed: false }),
}));

beforeAll(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	window.matchMedia ??= ((query: string) => ({
		matches: false,
		media: query,
		addEventListener() {},
		removeEventListener() {},
	})) as typeof window.matchMedia;
});

type Bundle = ComponentProps<typeof BackgammonMatch>["bundle"];

/** White to roll at the start of a cube game, holding the right to double. */
function bundle(): Bundle {
	return {
		session: { _id: "session-1", title: "Backgammon" },
		participants: [
			{ _id: "white-seat", displayName: "Ann", role: "host" },
			{ _id: "black-seat", displayName: "Bob", role: "player" },
		],
		moves: [],
		state: {
			...createInitialBackgammonState(),
			activeColor: "white",
			dice: [],
			usedDice: [],
			phase: "active",
			whiteParticipantId: "white-seat",
			blackParticipantId: "black-seat",
			cube: { value: 1 },
		},
	} as unknown as Bundle;
}

const roll = () =>
	screen.getByRole("button", { name: "Roll" }) as HTMLButtonElement;

describe("BackgammonMatch roll while a double is on its way", () => {
	afterEach(() => {
		cleanup();
		mutate.mockClear();
	});

	it("keeps Roll disabled until offerDouble settles", async () => {
		render(
			<LocaleProvider initialLocale="en">
				<BackgammonMatch bundle={bundle()} shareUrl="https://example.test" />
			</LocaleProvider>,
		);
		expect(roll().disabled).toBe(false);

		await act(async () => {
			fireEvent.click(screen.getByTestId("bg-double"));
		});
		expect(mutate).toHaveBeenCalledWith(
			"backgammon:offerDouble",
			expect.objectContaining({ participantId: "white-seat" }),
		);
		expect(roll().disabled).toBe(true);
		fireEvent.click(roll());
		expect(mutate).not.toHaveBeenCalledWith(
			"backgammon:rollDice",
			expect.anything(),
		);

		await act(async () => {
			settleOffer();
		});
		expect(roll().disabled).toBe(false);
	});
});
