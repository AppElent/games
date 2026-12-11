import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Guards the phone app's EAS profiles (APP-1382, mobile-distribution 3.0):
// three variants, each with one build, and no store-distribution preview
// profile. TestFlight takes the production build.
const eas = JSON.parse(
	readFileSync(new URL("../apps/mobile/eas.json", import.meta.url), "utf8"),
);

describe("apps/mobile/eas.json", () => {
	it("builds the three variants and no store preview profile", () => {
		expect(Object.keys(eas.build).sort()).toEqual([
			"development",
			"development-simulator",
			"preview-internal",
			"production",
		]);
		expect(Object.keys(eas.submit)).toEqual(["production"]);
	});

	it("keeps preview-internal self-contained on the preview channel", () => {
		// Without `extends`, every value a Preview build needs must be here:
		// a lost channel, environment or APP_VARIANT gives it the wrong
		// updates, backend or bundle ID.
		expect(eas.build["preview-internal"]).toEqual({
			distribution: "internal",
			autoIncrement: true,
			channel: "preview",
			node: "22.18.0",
			environment: "preview",
			android: { buildType: "apk" },
			env: { APP_VARIANT: "preview", SHARP_IGNORE_GLOBAL_LIBVIPS: "1" },
		});
	});

	it("gives each profile the variant of its channel", () => {
		for (const [name, profile] of Object.entries(eas.build)) {
			if (profile.extends) continue;
			expect(profile.env.APP_VARIANT, name).toBe(profile.channel);
			expect(profile.environment, name).toBe(profile.channel);
		}
	});
});
