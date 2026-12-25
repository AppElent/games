/**
 * Writes to a Clerk user's `unsafeMetadata`, which holds the theme, language
 * and Sound settings side by side. Clerk replaces the whole object on each
 * update, so two settings saved at once would each put back the other's old
 * value. Here the writes go one at a time, and each spreads the metadata as
 * it stands when it runs (Clerk refreshes the user in place after an update).
 * Web and the phone both use it.
 */

type Metadata = Record<string, unknown>;

/** The part of a Clerk user this needs. */
export type MetadataUser = {
	unsafeMetadata: Metadata;
	update: (params: { unsafeMetadata: Metadata }) => Promise<unknown>;
};

let queue: Promise<unknown> = Promise.resolve();
let pending = 0;

/** Saves `patch` over the user's metadata, after any write still running. */
export function patchUserMetadata(
	user: MetadataUser,
	patch: Metadata,
): Promise<void> {
	pending += 1;
	const run = queue.then(async () => {
		try {
			await user.update({
				unsafeMetadata: { ...user.unsafeMetadata, ...patch },
			});
		} finally {
			pending -= 1;
		}
	});
	queue = run.catch(() => undefined);
	return run;
}

/**
 * True while a write is saving. Settings read back from the account then may
 * be older than this device's choice, so a sync waits for the write to land.
 */
export function metadataWritePending(): boolean {
	return pending > 0;
}
