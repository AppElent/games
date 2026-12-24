import { screen } from "@testing-library/react-native";
import { renderScreen } from "../../../../test/render-screen";
import { SeatAvatar } from "./table-parts";
import type { DiceTableBundle } from "./use-dice-table";

function seat(overrides: Partial<DiceTableBundle["seats"][number]>) {
	return {
		participantId: null,
		botIndex: null,
		autopilot: false,
		name: "Anna",
		avatar: "fox",
		hue: "pink",
		lastSeen: null,
		isHost: false,
		...overrides,
	} as DiceTableBundle["seats"][number];
}

function tableWith(seats: DiceTableBundle["seats"]) {
	return { seats, you: 0 } as unknown as DiceTableBundle;
}

describe("dice seat avatar on the phone", () => {
	it("shows a player's avatar and a computer seat's", async () => {
		const table = tableWith([
			seat({}),
			seat({ botIndex: 0, name: null, avatar: null, hue: null }),
		]);
		await renderScreen(
			<>
				<SeatAvatar table={table} seat={0} />
				<SeatAvatar table={table} seat={1} />
			</>,
		);
		expect(
			screen.getByTestId("dice-avatar-0", { includeHiddenElements: true }),
		).toBeTruthy();
		expect(
			screen.getByTestId("dice-avatar-1", { includeHiddenElements: true }),
		).toBeTruthy();
	});

	it("shows the computer's chip while it plays for a person", async () => {
		await renderScreen(
			<SeatAvatar table={tableWith([seat({ autopilot: true })])} seat={0} />,
		);
		expect(
			screen.queryByTestId("dice-avatar-0", { includeHiddenElements: true }),
		).toBeNull();
	});
});
