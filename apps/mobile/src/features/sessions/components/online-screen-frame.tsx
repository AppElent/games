/**
 * An online game screen's title, with the shared loading state, the centred
 * message shown instead of the game when it can't be played here, and the
 * banner while the connection is down.
 */
import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { useI18n } from "../../../i18n";
import { CenteredState } from "../../../ui/centered-state";
import { ReconnectingBanner } from "../room/reconnecting-banner";

export function OnlineScreenFrame({
	title,
	loading = false,
	loadingMessage,
	blocked = null,
	blockedMessage,
	blockedAction,
	children = null,
}: {
	title: string;
	loading?: boolean;
	/** The game's own words while it loads; a plain "Loading" otherwise. */
	loadingMessage?: string;
	/** Why the game isn't shown, such as an unavailable session. */
	blocked?: string | null;
	/** What the player can do about the blocked state. */
	blockedMessage?: string;
	/** A way out of the blocked state. */
	blockedAction?: { label: string; onPress: () => void };
	children?: ReactNode;
}) {
	const { t } = useI18n();
	return (
		<>
			<Stack.Screen options={{ title }} />
			{loading ? (
				<CenteredState
					loading
					message={loadingMessage ?? t.common.errors.loading}
				/>
			) : blocked ? (
				<CenteredState
					title={blocked}
					message={blockedMessage}
					action={blockedAction}
				/>
			) : (
				children
			)}
			{blocked && !loading ? null : <ReconnectingBanner />}
		</>
	);
}
