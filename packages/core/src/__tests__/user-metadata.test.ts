import { describe, expect, it } from "vitest";
import {
	type MetadataUser,
	metadataWritePending,
	patchUserMetadata,
} from "../user-metadata";

/** A user whose updates land only when the test lets them, like Clerk's. */
function slowUser(start: Record<string, unknown>) {
	const releases: (() => void)[] = [];
	const user: MetadataUser = {
		unsafeMetadata: start,
		update: ({ unsafeMetadata }) =>
			new Promise<void>((resolve) => {
				releases.push(() => {
					user.unsafeMetadata = unsafeMetadata;
					resolve();
				});
			}),
	};
	/** Lets the queue reach the next update, then lands it. */
	const settle = async () => {
		for (let i = 0; i < 10; i += 1) await Promise.resolve();
	};
	const release = async () => {
		await settle();
		releases.shift()?.();
		await settle();
	};
	return { user, release };
}

describe("patchUserMetadata", () => {
	it("keeps both settings when two are saved at once", async () => {
		const { user, release } = slowUser({ theme: "light", sound: "on" });
		const sound = patchUserMetadata(user, { sound: "off" });
		const theme = patchUserMetadata(user, { theme: "dark" });
		expect(metadataWritePending()).toBe(true);
		await release();
		await release();
		await Promise.all([sound, theme]);
		expect(user.unsafeMetadata).toEqual({ theme: "dark", sound: "off" });
		expect(metadataWritePending()).toBe(false);
	});

	it("goes on after a write fails", async () => {
		let calls = 0;
		const user: MetadataUser = {
			unsafeMetadata: {},
			update: async ({ unsafeMetadata }) => {
				calls += 1;
				if (calls === 1) throw new Error("offline");
				user.unsafeMetadata = unsafeMetadata;
			},
		};
		await expect(patchUserMetadata(user, { sound: "off" })).rejects.toThrow();
		await patchUserMetadata(user, { theme: "dark" });
		expect(user.unsafeMetadata).toEqual({ theme: "dark" });
		expect(metadataWritePending()).toBe(false);
	});
});
