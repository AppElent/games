// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Hand } from "../Table";

beforeAll(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});

function hand(cards: string[]) {
	return (
		<>
			<button type="button">Elsewhere</button>
			<Hand
				cards={cards}
				label="Your hand"
				fresh={new Set()}
				render={(card) => (
					<button type="button" aria-label={card}>
						{card}
					</button>
				)}
			/>
		</>
	);
}

const named = (name: string) =>
	document.querySelector<HTMLElement>(`[aria-label="${name}"]`);

describe("Hand focus after a card is played", () => {
	afterEach(cleanup);

	it("moves focus to the card that takes the played card's place", () => {
		const { rerender } = render(hand(["2S", "5H", "KD"]));
		named("5H")?.focus();
		rerender(hand(["2S", "KD"]));
		expect(document.activeElement).toBe(named("KD"));
	});

	it("moves focus to the new last card when the last card is played", () => {
		const { rerender } = render(hand(["2S", "5H", "KD"]));
		named("KD")?.focus();
		rerender(hand(["2S", "5H"]));
		expect(document.activeElement).toBe(named("5H"));
	});

	it("moves focus to the hand when its last card is played", () => {
		const { rerender } = render(hand(["2S"]));
		named("2S")?.focus();
		rerender(hand([]));
		expect(document.activeElement).toBe(named("Your hand"));
	});

	it("leaves focus alone once the player has moved on", () => {
		const { rerender, getByText } = render(hand(["2S", "5H"]));
		named("5H")?.focus();
		getByText("Elsewhere").focus();
		rerender(hand(["2S"]));
		expect(document.activeElement).toBe(getByText("Elsewhere"));
	});

	it("does not pull focus back after the player left the hand for the page", async () => {
		const { rerender } = render(hand(["2S", "5H"]));
		named("5H")?.focus();
		// Clicking the table background: focus falls to the page while the card stays.
		named("5H")?.blur();
		await act(() => new Promise((done) => setTimeout(done)));
		// Later the hand is dealt anew without the player doing anything.
		rerender(hand(["3C", "9D"]));
		expect(document.activeElement).toBe(document.body);
	});
});
