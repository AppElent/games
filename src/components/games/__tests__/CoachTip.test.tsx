// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCoach } from "#/lib/games/coach";
import { LocaleProvider } from "#/lib/i18n";
import { CoachTip, ShowTipsAgain } from "../CoachTip";

/** What Convex tells the coach: who is signed in and which games they finished. */
const convex = vi.hoisted(() => ({
	auth: { isLoading: false, isAuthenticated: false },
	finished: undefined as string[] | undefined,
}));

vi.mock("convex/react", () => ({
	useConvexAuth: () => convex.auth,
	useQuery: (_query: unknown, args: unknown) =>
		args === "skip" ? undefined : convex.finished,
}));

const TEXT = { a: "Tip A", b: "Tip B" } as const;

function Coached({
	gameKey,
	situations,
}: {
	gameKey: string | null;
	situations: Array<"a" | "b">;
}) {
	const coach = useCoach("yatzy", gameKey, situations);
	return (
		<LocaleProvider initialLocale="en">
			<CoachTip
				text={coach.tip ? TEXT[coach.tip] : null}
				onDismiss={coach.dismiss}
				onSkip={coach.skip}
			/>
			<ShowTipsAgain game="yatzy" />
		</LocaleProvider>
	);
}

describe("first-game coach", () => {
	beforeEach(() => {
		// Node's own localStorage shadows jsdom's and is off without a file.
		const store = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => store.get(key) ?? null,
			setItem: (key: string, value: string) => store.set(key, value),
			removeItem: (key: string) => store.delete(key),
		});
	});
	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
		convex.auth = { isLoading: false, isAuthenticated: false };
		convex.finished = undefined;
	});

	it("shows a tip in a live region, once, and keeps it to the first game", () => {
		const view = render(<Coached gameKey="g1" situations={["a"]} />);
		const live = screen.getAllByRole("status")[0];
		expect(live.textContent).toContain("Tip A");
		fireEvent.click(screen.getByRole("button", { name: "Got it" }));
		expect(live.textContent).not.toContain("Tip A");
		view.rerender(<Coached gameKey="g1" situations={["b", "a"]} />);
		expect(live.textContent).toContain("Tip B");
		view.rerender(<Coached gameKey="g2" situations={["a", "b"]} />);
		expect(live.textContent).toBe("");
	});

	it("shows nothing after Skip tips, and everything after Show tips again", () => {
		const view = render(<Coached gameKey="g1" situations={["a"]} />);
		fireEvent.click(screen.getByRole("button", { name: "Skip tips" }));
		view.rerender(<Coached gameKey="g1" situations={["b"]} />);
		expect(screen.queryByText("Tip B")).toBeNull();
		act(() => {
			fireEvent.click(screen.getByRole("button", { name: "Show tips again" }));
		});
		expect(screen.getByText("Tip B")).toBeTruthy();
		expect(screen.getByText("Tips are on again.")).toBeTruthy();
	});

	it("shows no tip to a player whose account has finished this game, until Show tips again", () => {
		// Signing in: nothing shows while the account's games load.
		convex.auth = { isLoading: true, isAuthenticated: false };
		const view = render(<Coached gameKey="g1" situations={["a"]} />);
		expect(screen.queryByText("Tip A")).toBeNull();
		convex.auth = { isLoading: false, isAuthenticated: true };
		view.rerender(<Coached gameKey="g1" situations={["a"]} />);
		expect(screen.queryByText("Tip A")).toBeNull();
		convex.finished = ["yatzy"];
		view.rerender(<Coached gameKey="g1" situations={["a"]} />);
		expect(screen.queryByText("Tip A")).toBeNull();

		act(() => {
			fireEvent.click(screen.getByRole("button", { name: "Show tips again" }));
		});
		expect(screen.getByText("Tip A")).toBeTruthy();
	});

	it("still shows tips to a signed-in player new to this game", () => {
		convex.auth = { isLoading: false, isAuthenticated: true };
		convex.finished = ["pesten", "backgammon"];
		render(<Coached gameKey="g1" situations={["a"]} />);
		expect(screen.getByText("Tip A")).toBeTruthy();
	});

	it("shows nothing for a game the coach does not cover", () => {
		render(<Coached gameKey={null} situations={["a"]} />);
		expect(screen.queryByText("Tip A")).toBeNull();
	});
});
