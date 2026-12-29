import { CARD_GAMES } from "@arcadeclub/core/cards/engine";
import { type GinRules, knockArrangements } from "@arcadeclub/core/cards/gin";
import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../test/render-screen";
import { GinMeldChoice } from "./gin-meld-choice";

const gin = messages.en.games.cards.gin;
const rules = CARD_GAMES["gin-rummy"].rules as GinRules;
const ids = (cards: string) => cards.split(" ").map((card) => `${card}#0`);
// The hearts run may stop at the four, to keep the six and seven off it.
const arrangements = knockArrangements(
	ids("H2 H3 H4 H5 S7 S8 S9 S10 SJ DA"),
	rules,
);

describe("GinMeldChoice", () => {
	it("lists every arrangement as a radio, marks the choice and knocks", async () => {
		const onChoose = jest.fn();
		const onKnock = jest.fn();
		await renderScreen(
			<GinMeldChoice
				open
				arrangements={arrangements}
				choice={1}
				onChoose={onChoose}
				onKnock={onKnock}
				onClose={() => {}}
				pending={false}
				error=""
			/>,
		);
		const options = screen.getAllByRole("radio");
		expect(options).toHaveLength(arrangements.length);
		expect(options[1].props.accessibilityState).toMatchObject({
			selected: true,
		});
		await fireEvent.press(options[0]);
		expect(onChoose).toHaveBeenCalledWith(0);
		await fireEvent.press(screen.getByText(gin.knockWithMelds));
		expect(onKnock).toHaveBeenCalled();
		expect(screen.queryByTestId("cards-meld-choice-error")).toBeNull();
	});

	it("shows why a knock was refused inside the sheet", async () => {
		await renderScreen(
			<GinMeldChoice
				open
				arrangements={arrangements}
				choice={1}
				onChoose={() => {}}
				onKnock={() => {}}
				onClose={() => {}}
				pending={false}
				error="Those melds don't fit your hand."
			/>,
		);
		expect(screen.getByTestId("cards-meld-choice-error")).toHaveTextContent(
			"Those melds don't fit your hand.",
		);
		expect(
			screen.getAllByRole("radio")[1].props.accessibilityState,
		).toMatchObject({ selected: true });
	});

	it("holds the choice while a knock is on its way", async () => {
		const onChoose = jest.fn();
		await renderScreen(
			<GinMeldChoice
				open
				arrangements={arrangements}
				choice={1}
				onChoose={onChoose}
				onKnock={() => {}}
				onClose={() => {}}
				pending
				error=""
			/>,
		);
		const options = screen.getAllByRole("radio");
		expect(options[0].props.accessibilityState).toMatchObject({
			disabled: true,
		});
		await fireEvent.press(options[0]);
		expect(onChoose).not.toHaveBeenCalled();
	});
});
