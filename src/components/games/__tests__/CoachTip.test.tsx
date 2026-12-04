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

	it("shows nothing for a game the coach does not cover", () => {
		render(<Coached gameKey={null} situations={["a"]} />);
		expect(screen.queryByText("Tip A")).toBeNull();
	});
});
