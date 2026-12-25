import { friendLinkPath } from "@arcadeclub/core/friends";
import { APP_LINK_HOST, appLinks } from "./app-links";

describe("friend links", () => {
	it.each([
		`https://${APP_LINK_HOST}${friendLinkPath("abc234")}`,
		`https://${APP_LINK_HOST}/friend?code=ABC234&utm=x`,
		"arcadeclub://friend?code=ABC234",
		"arcadeclub-preview:///friend?code=ABC234",
	])("opens %s", (url) => {
		expect(appLinks.systemPath(url)).toBe("/friend?code=ABC234");
	});

	it("opens the friend screen without a code it cannot read", () => {
		expect(appLinks.systemPath(`https://${APP_LINK_HOST}/friend?code=0O`)).toBe(
			"/friend",
		);
	});
});
