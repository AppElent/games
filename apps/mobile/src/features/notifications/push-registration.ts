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

/** A token as registered, with the Clerk session it was registered under. */
export type PushRegistration = { token: string; sessionId: string };

function parseRegistration(value: unknown): PushRegistration | null {
	if (typeof value !== "object" || value === null) return null;
	const { token, sessionId } = value as Partial<PushRegistration>;
	return typeof token === "string" && typeof sessionId === "string"
		? { token, sessionId }
		: null;
}

/** What this phone last registered for the signed-in account. */
export function registeredPush(): PushRegistration | null {
	return readJson(STORAGE_KEYS.pushRegistration, parseRegistration);
}

export function rememberRegisteredPush(registration: PushRegistration) {
	writeJson(STORAGE_KEYS.pushRegistration, registration);
}

/**
 * Sign-out: the registration becomes a release to deliver. Returns it, or
 * null when this phone registered nothing.
 */
export function moveRegistrationToRelease(): PushRegistration | null {
	const registration = registeredPush();
	remove(STORAGE_KEYS.pushRegistration);
	if (registration) queuePushRelease(registration);
	return registration;
}

/** A release to send until the server confirms it. */
export function queuePushRelease(registration: PushRegistration) {
	writeJson(STORAGE_KEYS.pushRelease, registration);
}

export function pendingPushRelease(): PushRegistration | null {
	return readJson(STORAGE_KEYS.pushRelease, parseRegistration);
}

/** The server confirmed `release`; forget it unless a newer one replaced it. */
export function confirmPushRelease(release: PushRegistration) {
	const pending = pendingPushRelease();
	if (
		pending?.token === release.token &&
		pending.sessionId === release.sessionId
	)
		remove(STORAGE_KEYS.pushRelease);
}

/** The account is gone with its tokens: nothing is left to release. */
export function forgetPushRegistration() {
	remove(STORAGE_KEYS.pushRegistration);
	remove(STORAGE_KEYS.pushRelease);
}
