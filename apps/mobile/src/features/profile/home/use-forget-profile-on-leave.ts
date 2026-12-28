import { useEffect, useRef } from "react";
import { forgetCachedProfile } from "./profile-cache";

/**
 * Drops the kept profile once the phone leaves an account, by sign-out,
 * another account or a lapsed session. `userId` is Clerk's: `undefined` while
 * it loads, `null` signed out.
 */
export function useForgetProfileOnLeave(userId: string | null | undefined) {
	const account = useRef(userId);
	useEffect(() => {
		if (userId === undefined) return;
		if (account.current && account.current !== userId) forgetCachedProfile();
		account.current = userId;
	}, [userId]);
}
