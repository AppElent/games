import { messages } from "@arcadeclub/core/messages";
import { fireEvent, screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../test/render-screen";
import { ShowOnTvButton, ShowOnTvLine, TV_ADDRESS } from "./show-on-tv";

const copy = messages.en.party.showOnTv;

describe("Show on TV", () => {
	it("opens a sheet with the address and the formatted code", async () => {
		await renderScreen(<ShowOnTvButton code="K7Q4MR" music />);
		expect(screen.queryByText(copy.title)).toBeNull();
		await fireEvent.press(screen.getByLabelText(copy.buttonLabel));

		expect(screen.getByText(copy.title)).toBeTruthy();
		expect(screen.getByText(copy.body)).toBeTruthy();
		expect(screen.getByTestId("show-on-tv-address")).toHaveTextContent(
			TV_ADDRESS,
		);
		expect(screen.getByTestId("show-on-tv-code")).toHaveTextContent("K7Q 4MR");
		expect(screen.getByText(copy.musicNote)).toBeTruthy();

		await fireEvent.press(screen.getByText(copy.done));
		expect(screen.queryByText(copy.title)).toBeNull();
	});

	it("leaves the music note out for Beat the Clock", async () => {
		await renderScreen(<ShowOnTvButton code="ABCDEF" />);
		await fireEvent.press(screen.getByLabelText(copy.buttonLabel));
		expect(screen.queryByText(copy.musicNote)).toBeNull();
	});

	it("says where to go in one line", async () => {
		await renderScreen(<ShowOnTvLine code="K7Q4MR" />);
		expect(screen.getByTestId("show-on-tv-line")).toHaveTextContent(
			"Go to arcade-club.appelent.nl/tv and enter K7Q 4MR",
		);
	});

	it("points a staging build at the staging web", () => {
		jest.isolateModules(() => {
			jest.doMock("../../../env", () => ({
				env: { webOrigin: "https://arcade-club-stg.appelent.nl" },
			}));
			const { TV_ADDRESS: staging } = require("./show-on-tv");
			expect(staging).toBe("arcade-club-stg.appelent.nl/tv");
		});
	});

	it("names the production site when the web origin is empty", () => {
		jest.isolateModules(() => {
			jest.doMock("../../../env", () => ({ env: { webOrigin: "" } }));
			const { TV_ADDRESS: local } = require("./show-on-tv");
			expect(local).toBe("arcade-club.appelent.nl/tv");
		});
	});
});
