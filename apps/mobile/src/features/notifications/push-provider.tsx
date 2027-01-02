/**
 * Asks for notifications when they mean something, keeps this phone's token
 * registered while they are allowed, and releases it on sign-out (APP-1238).
 *
 * **Never at launch.** Mounting this asks nothing: it reads what iOS already
 * says and, when notifications are allowed and someone is signed in,
 * registers this phone's token, so a token iOS rotated is picked up. iOS's
 * sheet is shown only from `ask`: an online game calls it once it starts
 * (`useAskForPushOnStart`), and Profile → Notifications when the player asks
 * there. A game's ask explains in one line first, and iOS's sheet follows
 * only on "Turn on". That line is shown once per install: after "Not now"
 * only Profile asks again.
 *
 * The token is registered again when the app's language changes, because the
 * server writes each phone's pushes in its language. It is registered for the
 * signed-in account by name, and the server hands back a release key, which
 * is what lets a signed-out phone release it. It names the Clerk session too,
 * so a session ended anywhere else (another device, the account portal)
 * drops this phone on the server even if the app never opens again
 * (APP-2328). Leaving an account any way
 * (sign-out here, a sign-out elsewhere in the app, a session Clerk ended)
 * releases it: this provider remounts with the account, and finds the old
 * account's registration on mount. A registration still on its way when the
 * account changes is released as soon as it lands.
 *
 * Also keeps the screen on display for the notification handler
 * (`push-device`), which stays quiet about the game already open.
 */
import { useAuth } from "@clerk/expo";
import { useMutation } from "convex/react";
import { usePathname } from "expo-router";
import {
	createContext,
	type ReactNode,
	use,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import { Alert, AppState } from "react-native";
import { api } from "../../convex/api";
import { useI18n } from "../../i18n";
import { readText, STORAGE_KEYS, writeText } from "../../storage/local-store";
import { useBackendAuthReady } from "../sessions/use-backend-auth-ready";
import {
	PUSH_PLATFORM,
	type PushPermission,
	readNotificationPermission,
	readPushToken,
	requestNotificationPermission,
	setOpenPath,
} from "./push-device";
import {
	confirmPushRelease,
	isPushAccount,
	moveRegistrationToRelease,
	type PushRelease,
	queuePushRelease,
	registeredPush,
	rememberRegisteredPush,
	setPushAccount,
} from "./push-registration";

/** The longest sign-out waits for the release; `PushReleaseRetry` sends it later. */
export const RELEASE_WAIT_MS = 3_000;

export type PushValue = {
	/** Whether this phone may receive pushes; `null` until it has been read. */
	permission: PushPermission | null;
	/**
	 * Whether this phone may show notifications at all, pushes or its own (the
	 * daily reminder); `null` until read. The same as `permission` on iOS.
	 */
	notifications: PushPermission | null;
	/**
	 * Ask because an online game started (`"game"`, never where pushes cannot
	 * arrive), or straight away because the player asked (`"settings"`).
	 * Resolves to whether this phone may now show notifications. Safe to call
	 * every time: once the phone has answered, it asks nothing again.
	 */
	ask: (reason: "game" | "settings") => Promise<boolean>;
	/** Sign out after taking this phone's token back from the account. */
	signOut: () => Promise<void>;
};

const PushContext = createContext<PushValue | null>(null);

export function usePush(): PushValue {
	const value = use(PushContext);
	if (!value) throw new Error("usePush must be used within a PushProvider");
	return value;
}

export function PushProvider({ children }: { children: ReactNode }) {
	const { t, locale } = useI18n();
	const register = useMutation(api.push.registerDevice);
	const release = useMutation(api.push.releaseDevice);
	const { userId, sessionId, signOut: clerkSignOut } = useAuth();
	const backend = useBackendAuthReady();
	const pathname = usePathname();
	const [notifications, setNotifications] = useState<PushPermission | null>(
		null,
	);
	const permission =
		notifications === null || PUSH_PLATFORM ? notifications : "unavailable";

	// Best effort: a release that does not land stays queued for
	// `PushReleaseRetry`.
	const sendRelease = useCallback(
		(pending: PushRelease) =>
			release(pending)
				.then(() => confirmPushRelease(pending))
				.catch(() => {}),
		[release],
	);

	// The account pushes belong to now. A registration left by another
	// account (signed out some other way) is released.
	useEffect(() => {
		setPushAccount(userId ?? null);
		const stored = registeredPush();
		if (stored && stored.userId !== userId) {
			const pending = moveRegistrationToRelease();
			if (pending) void sendRelease(pending);
		}
	}, [userId, sendRelease]);

	useEffect(() => {
		setOpenPath(pathname);
	}, [pathname]);

	const refresh = useCallback(async () => {
		const next = await readNotificationPermission().catch(
			() => "unavailable" as const,
		);
		setNotifications(next);
		return next;
	}, []);

	// Read on mount and whenever the app comes back: the player may have
	// changed it in the phone's Settings in between.
	useEffect(() => {
		void refresh();
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") void refresh();
		});
		return () => subscription.remove();
	}, [refresh]);

	useEffect(() => {
		if (permission !== "granted" || !userId || !backend.ready) return;
		let cancelled = false;
		void (async () => {
			try {
				const token = await readPushToken();
				if (cancelled || !isPushAccount(userId)) return;
				const { releaseKey } = await register({
					token,
					platform: "ios",
					locale,
					expectedUserId: userId,
					sessionId: sessionId ?? undefined,
				});
				if (!isPushAccount(userId)) {
					// The account left while this was on its way: take it back.
					const pending = { token, releaseKey };
					queuePushRelease(pending);
					await sendRelease(pending);
					return;
				}
				rememberRegisteredPush({ token, releaseKey, userId });
			} catch {
				// No network, no push entitlement (a simulator without one), or the
				// account changed before it reached the server: the next launch
				// tries again, and nothing on screen depends on it.
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [
		permission,
		userId,
		sessionId,
		backend.ready,
		register,
		sendRelease,
		locale,
	]);

	const ask = useCallback(
		async (reason: "game" | "settings") => {
			if (reason === "game" && !PUSH_PLATFORM) return false;
			const now = await refresh();
			if (now === "granted") return true;
			if (now !== "undetermined") return false;
			if (reason === "game") {
				if (readText(STORAGE_KEYS.pushExplained)) return false;
				writeText(STORAGE_KEYS.pushExplained, "1");
				const copy = t.profile.notifications.ask;
				const proceed = await new Promise<boolean>((resolve) =>
					Alert.alert(
						copy.title,
						copy.body,
						[
							{
								text: copy.notNow,
								style: "cancel",
								onPress: () => resolve(false),
							},
							{ text: copy.allow, onPress: () => resolve(true) },
						],
						{ cancelable: true, onDismiss: () => resolve(false) },
					),
				);
				if (!proceed) return false;
			}
			const answer = await requestNotificationPermission().catch(
				() => "unavailable" as const,
			);
			setNotifications(answer);
			return answer === "granted";
		},
		[refresh, t],
	);

	const signOut = useCallback(async () => {
		// Queued on the phone first, so nothing is lost if this never lands.
		setPushAccount(null);
		const pending = moveRegistrationToRelease();
		if (pending) {
			// Offline, Convex holds the call until it reconnects: wait a few
			// seconds at most, then sign out anyway.
			await Promise.race([
				sendRelease(pending),
				new Promise((resolve) => setTimeout(resolve, RELEASE_WAIT_MS)),
			]);
		}
		await clerkSignOut();
	}, [sendRelease, clerkSignOut]);

	const value = useMemo(
		() => ({ permission, notifications, ask, signOut }),
		[permission, notifications, ask, signOut],
	);
	return <PushContext value={value}>{children}</PushContext>;
}

/**
 * An online game calls this with whether it has started: the first start
 * this install sees, signed in, asks for notifications.
 */
export function useAskForPushOnStart(started: boolean) {
	const { ask, permission } = usePush();
	const { ready } = useBackendAuthReady();
	useEffect(() => {
		if (started && ready && permission === "undetermined") void ask("game");
	}, [started, ready, permission, ask]);
}

type RoomMember = { _id: string; role?: string; kickedAt?: number };

/**
 * Whether the viewer plays in this room alongside another player: a watcher,
 * someone removed, or a player alone is never asked.
 */
export function playsWithOthers(
	participants: readonly RoomMember[],
	viewerId: string | null | undefined,
) {
	const playing = participants.filter(
		(member) => member.role !== "watcher" && !member.kickedAt,
	);
	return (
		playing.some((member) => member._id === viewerId) && playing.length > 1
	);
}
