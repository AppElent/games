/**
 * This phone as a push destination (APP-1238): its permission, its Expo push
 * token, and the screen on display.
 *
 * What it registered is kept in `push-registration`.
 *
 * Pushes are iOS only for now: Android needs Firebase credentials the builds
 * do not have yet, so on Android every push answer here is `unavailable` and
 * nothing is registered. The phone's own notifications (the daily reminder,
 * APP-2225) need no server, so their permission is read and asked on both.
 */
import { pushTargetOf } from "@arcadeclub/core/push";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { roomPath } from "../sessions/session-routes";

export type PushPermission =
	"granted" | "undetermined" | "denied" | "unavailable";

/** The screen open now, as `usePathname` reports it (`PushProvider` keeps it). */
let openPath: string | null = null;

export function setOpenPath(path: string | null) {
	openPath = path;
}

/** Whether this push is about the room on screen right now. */
export function isAboutOpenScreen(data: unknown, path = openPath) {
	const target = pushTargetOf(data);
	if (target?.kind !== "game" || !path) return false;
	return roomPath(target.gameType, target.sessionId) === path;
}

/**
 * A push that arrives while Arcade Club is open shows as a banner, except
 * one about the game already on screen: the board says it itself.
 */
Notifications.setNotificationHandler({
	handleNotification: async (notification) => {
		const shown = !isAboutOpenScreen(notification.request.content.data);
		return {
			shouldShowBanner: shown,
			shouldShowList: shown,
			shouldPlaySound: false,
			shouldSetBadge: false,
		};
	},
});

function answerOf(
	permissions: Notifications.NotificationPermissionsStatus,
): PushPermission {
	if (permissions.granted) return "granted";
	const ios = permissions.ios?.status;
	if (
		ios === Notifications.IosAuthorizationStatus.PROVISIONAL ||
		ios === Notifications.IosAuthorizationStatus.EPHEMERAL
	)
		return "granted";
	return permissions.canAskAgain ? "undetermined" : "denied";
}

/** Whether this phone may receive pushes, as well as show notifications. */
export const PUSH_PLATFORM = Platform.OS === "ios";

/** What the phone says now about showing notifications, without asking. */
export async function readNotificationPermission(): Promise<PushPermission> {
	if (Platform.OS !== "ios" && Platform.OS !== "android") return "unavailable";
	return answerOf(await Notifications.getPermissionsAsync());
}

/** The phone's own sheet. Only ever after the player did something. */
export async function requestNotificationPermission(): Promise<PushPermission> {
	if (Platform.OS !== "ios" && Platform.OS !== "android") return "unavailable";
	return answerOf(
		await Notifications.requestPermissionsAsync({
			ios: { allowAlert: true, allowSound: true, allowBadge: false },
		}),
	);
}

/** This install's Expo push token. Needs permission and the network. */
export async function readPushToken(): Promise<string> {
	const projectId = Constants.expoConfig?.extra?.eas?.projectId as
		| string
		| undefined;
	const { data } = await Notifications.getExpoPushTokenAsync(
		projectId ? { projectId } : undefined,
	);
	return data;
}
