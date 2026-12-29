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
 * server writes each phone's pushes in its language, and under the Clerk
 * session it is signed in with, which is what lets a signed-out phone
 * release it.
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
	useRef,
	useState,
} from "react";
import { Alert, AppState } from "react-native";
import { api } from "../../convex/api";
import { useI18n } from "../../i18n";
import { readText, STORAGE_KEYS, writeText } from "../../storage/local-store";
import { useBackendAuthReady } from "../sessions/use-backend-auth-ready";
import {
	type PushPermission,
	readPushPermission,
	readPushToken,
	requestPushPermission,
	setOpenPath,
} from "./push-device";
import {
	confirmPushRelease,
	moveRegistrationToRelease,
	queuePushRelease,
	rememberRegisteredPush,
} from "./push-registration";

export type PushValue = {
	/** What iOS says now; `null` until it has been read. */
	permission: PushPermission | null;
	/**
	 * Ask because an online game started (`"game"`), or straight away because
	 * the player asked (`"settings"`). Resolves to whether this phone may now
	 * receive pushes. Safe to call every time: once iOS has answered, it asks
	 * nothing again.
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
	const { sessionId, signOut: clerkSignOut } = useAuth();
	const backend = useBackendAuthReady();
	const pathname = usePathname();
	const [permission, setPermission] = useState<PushPermission | null>(null);
	// The session now, for a registration that lands after a sign-out.
	const sessionRef = useRef(sessionId);
	sessionRef.current = sessionId;

	useEffect(() => {
		setOpenPath(pathname);
	}, [pathname]);

	const refresh = useCallback(async () => {
		const next = await readPushPermission().catch(() => "unavailable" as const);
		setPermission(next);
		return next;
	}, []);

	// Read on mount and whenever the app comes back: the player may have
	// changed it in iOS Settings in between.
	useEffect(() => {
		void refresh();
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") void refresh();
		});
		return () => subscription.remove();
	}, [refresh]);

	useEffect(() => {
		if (permission !== "granted" || !sessionId || !backend.ready) return;
		let cancelled = false;
		void (async () => {
			try {
				const token = await readPushToken();
				if (cancelled) return;
				await register({ token, platform: "ios", locale, sessionId });
				const registration = { token, sessionId };
				if (sessionRef.current !== sessionId) {
					// Signed out while this was on its way: take it back.
					queuePushRelease(registration);
					await release(registration);
					confirmPushRelease(registration);
					return;
				}
				rememberRegisteredPush(registration);
			} catch {
				// No network, or no push entitlement (a simulator without one):
				// the next launch tries again, and nothing on screen depends on it.
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [permission, sessionId, backend.ready, register, release, locale]);

	const ask = useCallback(
		async (reason: "game" | "settings") => {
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
			const answer = await requestPushPermission().catch(
				() => "unavailable" as const,
			);
			setPermission(answer);
			return answer === "granted";
		},
		[refresh, t],
	);

	const signOut = useCallback(async () => {
		const registration = moveRegistrationToRelease();
		if (registration) {
			// Best effort: `PushReleaseRetry` sends it again until it lands.
			await release(registration)
				.then(() => confirmPushRelease(registration))
				.catch(() => {});
		}
		await clerkSignOut();
	}, [release, clerkSignOut]);

	const value = useMemo(
		() => ({ permission, ask, signOut }),
		[permission, ask, signOut],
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
