import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { renderScreen } from "../../test/render-screen";
import { Toggle } from "./toggle";

it("overrides the top alignment React Native gives the iOS switch", async () => {
	await renderScreen(<Toggle value={false} accessibilityLabel="Auto-roll" />);

	const style = StyleSheet.flatten(
		screen.getByRole("switch", { name: "Auto-roll" }).props.style,
	);
	expect(style.alignSelf).toBe("center");
});
