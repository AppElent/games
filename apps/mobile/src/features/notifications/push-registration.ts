/**
 * The push token this phone registered and a release still to deliver
 * (APP-1238), kept on the phone, not in memory, so a sign-out right after a
 * cold start still knows what to release, and a release that could not reach
 * the server (offline) is sent again on the next launch (`PushReleaseRetry`).
 */
import {
	readJson,
	remove,
	STORAGE_KEYS,
	writeJson,
} from "../../storage/local-store";

/**
 * A token as registered: the account it was registered for and the release
 * key the server handed back, which alone takes it back.
 */
export type PushRegistration = {
	token: string;
	releaseKey: string;
	userId: string;
};

/** What `push.releaseDevice` takes. */
export type PushRelease = { token: string; releaseKey: string };

function parseRelease(value: unknown): PushRelease | null {
	if (typeof value !== "object" || value === null) return null;
	const { token, releaseKey } = value as Partial<PushRelease>;
	return typeof token === "string" && typeof releaseKey === "string"
		? { token, releaseKey }
		: null;
}

function parseRegistration(value: unknown): PushRegistration | null {
	const release = parseRelease(value);
	const { userId } = (value ?? {}) as Partial<PushRegistration>;
	return release && typeof userId === "string" ? { ...release, userId } : null;
}

/**
 * The account pushes are registered for now, kept outside React: the
 * provider remounts when the account changes, and a registration still on
 * its way when that happens must see that its account is gone.
 */
let pushAccount: string | null = null;

export function setPushAccount(userId: string | null) {
	pushAccount = userId;
}

export function isPushAccount(userId: string) {
	return pushAccount === userId;
}

/** What this phone last registered for the signed-in account. */
export function registeredPush(): PushRegistration | null {
	return readJson(STORAGE_KEYS.pushRegistration, parseRegistration);
}

export function rememberRegisteredPush(registration: PushRegistration) {
	writeJson(STORAGE_KEYS.pushRegistration, registration);
}

/**
 * Sign-out, or an account that is no longer signed in: the registration
 * becomes a release to deliver. Returns it, or null when this phone
 * registered nothing.
 */
export function moveRegistrationToRelease(): PushRelease | null {
	const registration = registeredPush();
	remove(STORAGE_KEYS.pushRegistration);
	if (!registration) return null;
	const release = {
		token: registration.token,
		releaseKey: registration.releaseKey,
	};
	queuePushRelease(release);
	return release;
}

/** A release to send until the server confirms it. */
export function queuePushRelease(release: PushRelease) {
	writeJson(STORAGE_KEYS.pushRelease, release);
}

export function pendingPushRelease(): PushRelease | null {
	return readJson(STORAGE_KEYS.pushRelease, parseRelease);
}

/** The server confirmed `release`; forget it unless a newer one replaced it. */
export function confirmPushRelease(release: PushRelease) {
	const pending = pendingPushRelease();
	if (
		pending?.token === release.token &&
		pending.releaseKey === release.releaseKey
	)
		remove(STORAGE_KEYS.pushRelease);
}

/** The account is gone with its tokens: nothing is left to release. */
export function forgetPushRegistration() {
	remove(STORAGE_KEYS.pushRegistration);
	remove(STORAGE_KEYS.pushRelease);
}
