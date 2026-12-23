// @vitest-environment jsdom
import { CARD_GAME_IDS, CARD_GAMES } from "@arcadeclub/core/cards/engine";
import { DICE_GAME_IDS, DICE_GAMES } from "@arcadeclub/core/dice/engine";
import { messages } from "@arcadeclub/core/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { RulesSheet } from "#/components/cards/RulesSheet";
import { DiceRulesSheet } from "#/components/dice/RulesSheet";
import { LocaleProvider } from "#/lib/i18n";
import { ClubGuide } from "../ClubGuide";

const en = messages.en;
const { cards, dice } = en.games;

beforeAll(() => {
	// jsdom has no modal dialogs.
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.open = true;
	};
	HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
		this.open = false;
	};
});

afterEach(cleanup);

describe("a club's How to play", () => {
	it("explains Card Club and opens each card game's rules", () => {
		render(
			<LocaleProvider initialLocale="en">
				<ClubGuide
					copy={cards.hub.guide}
					games={CARD_GAME_IDS.map((id) => ({ id, ...cards.games[id] }))}
					rules={(id, onClose) => (
						<RulesSheet
							game={CARD_GAMES[id]}
							options={[]}
							seats={null}
							open
							onClose={onClose}
						/>
					)}
				/>
			</LocaleProvider>,
		);
		fireEvent.click(screen.getByRole("button", { name: en.common.home.rules }));
		expect(screen.getByText(cards.hub.guide.heading)).toBeTruthy();
		expect(screen.getByText(cards.hub.guide.steps.opponents)).toBeTruthy();
		for (const id of CARD_GAME_IDS) {
			const name = cards.games[id].name;
			fireEvent.click(
				screen.getByRole("button", { name: new RegExp(`^${name}`) }),
			);
			expect(
				screen.getByText(cards.rules.heading.replace("{game}", name)),
			).toBeTruthy();
		}
	});

	it("explains Dice Club and opens each dice game's rules", () => {
		render(
			<LocaleProvider initialLocale="en">
				<ClubGuide
					copy={dice.hub.guide}
					games={DICE_GAME_IDS.map((id) => ({ id, ...dice.games[id] }))}
					rules={(id, onClose) => (
						<DiceRulesSheet
							game={DICE_GAMES[id]}
							options={[]}
							open
							onClose={onClose}
						/>
					)}
				/>
			</LocaleProvider>,
		);
		fireEvent.click(screen.getByRole("button", { name: en.common.home.rules }));
		expect(screen.getByText(dice.hub.guide.heading)).toBeTruthy();
		for (const id of DICE_GAME_IDS) {
			const name = dice.games[id].name;
			fireEvent.click(
				screen.getByRole("button", { name: new RegExp(`^${name}`) }),
			);
			expect(
				screen.getByText(dice.rules.heading.replace("{game}", name)),
			).toBeTruthy();
		}
	});
});
