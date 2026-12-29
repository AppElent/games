/**
 * This phone as a push destination (APP-1238): its permission, its Expo push
 * token, and the screen on display.
 *
 * What it registered is kept in `push-registration`.
 *
 * iOS only for now: Android needs Firebase credentials the builds do not have
 * yet, so on Android every answer here is `unavailable` and nothing is asked
 * or registered.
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

/** What iOS says now, without asking. */
export async function readPushPermission(): Promise<PushPermission> {
	if (Platform.OS !== "ios") return "unavailable";
	return answerOf(await Notifications.getPermissionsAsync());
}

/** iOS's own sheet. Only ever after the player did something. */
export async function requestPushPermission(): Promise<PushPermission> {
	if (Platform.OS !== "ios") return "unavailable";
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
