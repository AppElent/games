/**
 * A player's friend link: the web `/friend?code=…&from=…` page, which the
 * installed app also opens (`src/lib/app-links.ts`, `app/friend.tsx`). `from`
 * is the sharer's player id, so whoever opens it sees who sent it. Without a
 * web origin the shared text carries the code alone, like room invites.
 */
import { formatFriendCode, friendLinkPath } from "@arcadeclub/core/friends";
import { Share } from "react-native";
import { env } from "../../env";
import { fmt, type Messages } from "../../i18n";
import { bestEffort } from "../../observability/report";

const WEB_ORIGIN = env.webOrigin?.replace(/\/+$/, "");

/** The player's own code and id, as `friends.ensureFriendLink` returns them. */
export type OwnFriendLink = { code: string; playerId: string };

export function webFriendUrl(own: OwnFriendLink): string | null {
	return WEB_ORIGIN
		? `${WEB_ORIGIN}${friendLinkPath(own.code, own.playerId)}`
		: null;
}

/** Opens the system share sheet with the player's friend link. */
export async function shareFriendLink(t: Messages, own: OwnFriendLink) {
	const url = webFriendUrl(own) ?? formatFriendCode(own.code);
	// The sheet may be dismissed or unavailable; nothing to recover.
	await bestEffort(
		Share.share({ message: fmt(t.profile.friends.sheet.shareText, { url }) }),
	);
}
