import { describe, expect, it } from "vitest";
import {
	type MetadataUser,
	metadataWritePending,
	patchUserMetadata,
} from "../user-metadata";

/** Clerk's server: it merges each update into what it holds. */
function server(start: Record<string, unknown>) {
	const stored = { ...start };
	/** A device's own copy of the user, loaded once and never refreshed. */
	const device = (): MetadataUser => ({
		updateMetadata: async ({ unsafeMetadata }) => {
			Object.assign(stored, unsafeMetadata);
		},
	});
	return { stored, device };
}

/** Lets queued promise callbacks run. */
async function settle() {
	for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

describe("patchUserMetadata", () => {
	it("keeps a phone's Sound when a stale web tab saves its theme", async () => {
		const clerk = server({ theme: "light", sound: "on" });
		const phone = clerk.device();
		const staleTab = clerk.device();
		await patchUserMetadata(phone, { sound: "off" });
		await patchUserMetadata(staleTab, { theme: "dark" });
		expect(clerk.stored).toEqual({ theme: "dark", sound: "off" });
	});

	it("says a write is pending until it lands, even when it fails", async () => {
		let land: () => void = () => {};
		const user: MetadataUser = {
			updateMetadata: () =>
				new Promise<void>((_, reject) => {
					land = () => reject(new Error("offline"));
				}),
		};
		const write = patchUserMetadata(user, { sound: "off" });
		expect(metadataWritePending()).toBe(true);
		await settle();
		land();
		await expect(write).rejects.toThrow("offline");
		expect(metadataWritePending()).toBe(false);
	});

	it("ends on the last of quick toggles, even when the first is slow", async () => {
		const stored: Record<string, unknown> = { sound: "on" };
		const landing: (() => void)[] = [];
		const user: MetadataUser = {
			// Each request is held until the test lets it land.
			updateMetadata: ({ unsafeMetadata }) =>
				new Promise<void>((resolve) => {
					landing.push(() => {
						Object.assign(stored, unsafeMetadata);
						resolve();
					});
				}),
		};
		const off = patchUserMetadata(user, { sound: "off" });
		const on = patchUserMetadata(user, { sound: "on" });
		await settle();
		// The second waits for the first, so it cannot land before it.
		expect(landing).toHaveLength(1);
		landing[0]();
		await off;
		await settle();
		landing[1]();
		await on;
		expect(stored.sound).toBe("on");
	});
});
