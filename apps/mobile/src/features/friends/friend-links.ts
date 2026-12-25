/**
 * A player's friend link: the web `/friend?code=…` page, which the installed
 * app also opens (`src/lib/app-links.ts`, `app/friend.tsx`). Without a web
 * origin the shared text carries the code alone, like room invites.
 */
import { formatFriendCode, friendLinkPath } from "@arcadeclub/core/friends";
import { Share } from "react-native";
import { env } from "../../env";
import { fmt, type Messages } from "../../i18n";
import { bestEffort } from "../../observability/report";

const WEB_ORIGIN = env.webOrigin?.replace(/\/+$/, "");

export function webFriendUrl(code: string): string | null {
	return WEB_ORIGIN ? `${WEB_ORIGIN}${friendLinkPath(code)}` : null;
}

/** Opens the system share sheet with the player's friend link. */
export async function shareFriendLink(t: Messages, code: string) {
	const url = webFriendUrl(code) ?? formatFriendCode(code);
	// The sheet may be dismissed or unavailable; nothing to recover.
	await bestEffort(
		Share.share({ message: fmt(t.profile.friends.sheet.shareText, { url }) }),
	);
}
