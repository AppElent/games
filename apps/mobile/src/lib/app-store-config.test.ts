/**
 * What the iOS build declares to Apple. Alternative marketplaces (AltStore
 * PAL) require `MKSellsDigitalGoods`, set to `NO` for an app that sells
 * nothing (APP-1506), so every variant carries it and no in-app purchase
 * package may arrive while it says so.
 */
import type { ExpoConfig } from "expo/config";
import appConfig from "../../app.config";
import appJson from "../../app.json";
import packageJson from "../../package.json";

const VARIANTS = ["production", "preview", "development"];

function resolve(variant: string): ExpoConfig {
	const previous = process.env.APP_VARIANT;
	process.env.APP_VARIANT = variant;
	try {
		return appConfig({
			config: { ios: appJson.expo.ios },
			projectRoot: "",
			staticConfigPath: null,
			packageJsonPath: null,
		});
	} finally {
		if (previous === undefined) delete process.env.APP_VARIANT;
		else process.env.APP_VARIANT = previous;
	}
}

describe("app store declarations", () => {
	it.each(VARIANTS)("%s declares that it sells no digital goods", (variant) => {
		expect(resolve(variant).ios?.infoPlist).toEqual({
			CFBundleAllowMixedLocalizations: true,
			ITSAppUsesNonExemptEncryption: false,
			MKSellsDigitalGoods: false,
		});
	});

	it("ships no in-app purchase package", () => {
		const dependencies = Object.keys({
			...packageJson.dependencies,
			...packageJson.devDependencies,
		});
		const purchases = dependencies.filter((name) =>
			/(^|[/-])(iap|purchases?|in-app|storekit|billing|marketplace)/i.test(
				name,
			),
		);
		expect(purchases).toEqual([]);
	});
});
