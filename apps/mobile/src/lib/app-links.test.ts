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

	it("keeps the sharer's player id, and drops one it cannot read", () => {
		const from = "jd7a5k1m9x3c8v2b6n4q0w5e7r1t3y9u";
		expect(
			appLinks.systemPath(
				`https://${APP_LINK_HOST}${friendLinkPath("abc234", from)}`,
			),
		).toBe(`/friend?code=ABC234&from=${from}`);
		expect(
			appLinks.systemPath(`arcadeclub://friend?code=ABC234&from=${from}`),
		).toBe(`/friend?code=ABC234&from=${from}`);
		expect(
			appLinks.systemPath(
				`https://${APP_LINK_HOST}/friend?code=ABC234&from=%2Fsettings`,
			),
		).toBe("/friend?code=ABC234");
		expect(
			appLinks.systemPath(`https://${APP_LINK_HOST}/friend?from=${from}`),
		).toBe("/friend");
	});

	it("refuses a value with more after another equals sign, rather than cut it down", () => {
		const from = "k57b2n8m4q6w1e3r5t7y9u0i2o4p6a8s";
		expect(
			appLinks.systemPath(
				`https://${APP_LINK_HOST}/friend?code=ABC234=extra&from=${from}`,
			),
		).toBe("/friend");
		expect(
			appLinks.systemPath(
				`https://${APP_LINK_HOST}/friend?code=ABC234&from=${from}=x`,
			),
		).toBe("/friend?code=ABC234");
	});

	it("opens the friend screen without a code it cannot read", () => {
		expect(appLinks.systemPath(`https://${APP_LINK_HOST}/friend?code=0O`)).toBe(
			"/friend",
		);
	});
});
