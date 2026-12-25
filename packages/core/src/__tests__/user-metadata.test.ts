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
		land();
		await expect(write).rejects.toThrow("offline");
		expect(metadataWritePending()).toBe(false);
	});
});
