/**
 * Draws nothing. Opens what a tapped push is about (APP-1238): the game or
 * room, the room an invite is for (joined straight away, APP-2326),
 * Profile for a friend request, or today's daily Sudoku for the phone's own
 * reminder (APP-2225). Nothing in a push is trusted beyond the shapes
 * `pushTargetOf` accepts.
 */
import { type PushTarget, pushTargetOf } from "@arcadeclub/core/push";
import * as Notifications from "expo-notifications";
import { type Href, router } from "expo-router";
import { useEffect } from "react";
import { roomHref } from "../sessions/session-routes";
import { isSudokuReminder } from "./sudoku-reminder";

/** The day it is when tapped, not the day it was sent (`DailyCard`). */
export const SUDOKU_REMINDER_HREF: Href = {
	pathname: "/sudoku",
	params: { open: "today" },
};

export function pushHref(target: PushTarget): Href | null {
	switch (target.kind) {
		case "game":
			return roomHref(target.gameType, target.sessionId);
		case "invite":
			// Joined on opening, but only by the account invited (APP-2326).
			return {
				pathname: "/join",
				params: target.userId
					? { code: target.code, invitee: target.userId }
					: { code: target.code },
			};
		case "friends":
			return "/profile";
	}
}

/** The push that launched this process is followed once per process. */
let launchResponseFollowed = false;

/** A launch can report one tap twice; it opens its screen once. */
let lastFollowed: string | null = null;

function follow(response: Notifications.NotificationResponse | null) {
	if (!response) return;
	if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER)
		return;
	const id = `${response.notification.request.identifier}@${response.notification.date}`;
	if (id === lastFollowed) return;
	lastFollowed = id;
	const data = response.notification.request.content.data;
	const target = pushTargetOf(data);
	const href = isSudokuReminder(data)
		? SUDOKU_REMINDER_HREF
		: target
			? pushHref(target)
			: null;
	if (!href) return;
	// A tick later, so a cold start's router has mounted its first screen.
	setTimeout(() => router.navigate(href));
}

export function PushTapLinks() {
	useEffect(() => {
		if (!launchResponseFollowed) {
			launchResponseFollowed = true;
			follow(Notifications.getLastNotificationResponse());
		}
		const subscription =
			Notifications.addNotificationResponseReceivedListener(follow);
		return () => subscription.remove();
	}, []);
	return null;
}
