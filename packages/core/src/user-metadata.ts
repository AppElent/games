/**
 * Writes to a Clerk user's `unsafeMetadata`, which holds the theme, language
 * and Sound settings side by side. Each write sends only the keys it changes
 * through Clerk's `updateMetadata`, which merges them on the server, so a
 * setting saved on one device or tab never puts back another's old value.
 * Writes go out one at a time, in order, so quick toggles end on the last
 * choice. Web and the phone both use it.
 */

type Metadata = Record<string, unknown>;

/** The part of a Clerk user this needs. */
export type MetadataUser = {
	updateMetadata: (params: { unsafeMetadata: Metadata }) => Promise<unknown>;
};

let pending = 0;
/** The write in flight; the next one waits for it, whether it failed or not. */
let queue: Promise<unknown> = Promise.resolve();

/** Saves `patch` into the user's metadata, leaving every other key alone. */
export async function patchUserMetadata(
	user: MetadataUser,
	patch: Metadata,
): Promise<void> {
	pending += 1;
	const write = queue.then(() =>
		user.updateMetadata({ unsafeMetadata: patch }),
	);
	queue = write.catch(() => {});
	try {
		await write;
	} finally {
		pending -= 1;
	}
}

/**
 * True while a write is saving. Settings read back from the account then may
 * be older than this device's choice, so a sync waits for the write to land.
 */
export function metadataWritePending(): boolean {
	return pending > 0;
}
