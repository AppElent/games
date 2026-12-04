import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../test/render-screen";
import { clearLocalMatch, readLocalMatch } from "../local/local-match-store";
import { BackgammonHomeScreen } from "./backgammon-home-screen";

const en = messages.en;

describe("backgammon hub", () => {
	beforeEach(() => clearLocalMatch("computer"));

	it("starts a match against the computer at the strength picked", async () => {
		await renderScreen(<BackgammonHomeScreen />);
		expect(
			screen.getByRole("radio", { name: en.common.botStrength.normal }).props
				.accessibilityState,
		).toMatchObject({ selected: true });
		await fireEvent.press(
			screen.getByRole("radio", { name: en.common.botStrength.hard }),
		);
		await fireEvent.press(screen.getByTestId("bg-play-computer"));
		expect(readLocalMatch("computer")?.computer).toEqual({
			color: "black",
			strength: "hard",
		});
	});

	it("opens the rules from the setup screen", async () => {
		await renderScreen(<BackgammonHomeScreen />);
		await fireEvent.press(screen.getByTestId("bg-rules"));
		expect(screen.getByText(en.games.backgammon.rules.goal)).toBeTruthy();
		expect(screen.getByTestId("coach-show-again")).toBeTruthy();
	});
});
