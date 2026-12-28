import { useEffect } from "react";
import { forgetOtherAccounts } from "./profile-cache";

/**
 * Drops an account's kept profile once Clerk resolves to anyone else: a
 * sign-out, another account, or a session that lapsed while the app was
 * closed. `userId` is Clerk's: `undefined` while it loads, `null` signed out.
 */
export function useForgetProfileOnLeave(userId: string | null | undefined) {
	useEffect(() => {
		if (userId !== undefined) forgetOtherAccounts(userId);
	}, [userId]);
}
