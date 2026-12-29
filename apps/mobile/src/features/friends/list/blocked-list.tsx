/**
 * The players this account blocked, behind a toggle that shows only while
 * someone is blocked, each with Unblock. Unblocking the last one leaves the
 * empty state until the list is hidden; it shows only once every page is in.
 */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import { useMutation } from "convex/react";
import { useIsFocused } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { usePaginatedQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { Button } from "../../../ui/button";
import { Card } from "../../../ui/card";
import { Notice } from "../../../ui/notice";
import { AppText } from "../../../ui/text";
import { useBackendAuthReady } from "../../sessions/use-backend-auth-ready";
import { useSessionAction } from "../../sessions/use-session-action";
import { PeopleList } from "../components/people-list";
import { PersonRow } from "../components/person-row";

/** Blocked players fetched per page (the server allows up to 50). */
const BLOCKS_PAGE = 50;

/**
 * Profile's tab stays mounted after you leave it, so the paged list mounts
 * only while Profile is in view: leaving closes it and ends every page
 * subscription. An unblock and its error notice live here, so they outlast
 * a tab switch.
 */
export function BlockedList() {
	const { t } = useI18n();
	const focused = useIsFocused();
	const unblock = useMutation(api.friends.unblock);
	const action = useSessionAction();
	return (
		<>
			{focused ? (
				<BlockedPages
					busy={action.busy}
					onUnblock={(blockId) => void action.run(() => unblock({ blockId }))}
				/>
			) : null}
			<Notice
				message={
					action.error
						? gameErrorMessage(t, action.error, t.profile.friends.failed)
						: null
				}
			/>
		</>
	);
}

function BlockedPages({
	busy,
	onUnblock,
}: {
	busy: boolean;
	onUnblock: (blockId: Id<"blocks">) => void;
}) {
	const { t } = useI18n();
	const copy = t.profile.friends.blocked;
	const { ready } = useBackendAuthReady();
	const {
		results: blocked,
		status,
		loadMore,
	} = usePaginatedQuery(api.friends.blocked, ready ? {} : "skip", {
		initialNumItems: BLOCKS_PAGE,
	});
	const [open, setOpen] = useState(false);
	// Nobody blocked only once paging is done, not on an empty page with more
	// to come.
	const none = blocked.length === 0 && status === "Exhausted";
	if (status === "LoadingFirstPage" || (none && !open)) return null;
	return (
		<View style={styles.section}>
			<View style={styles.toggle}>
				<Button
					variant="plain"
					compact
					label={open ? copy.hide : copy.show}
					onPress={() => setOpen((value) => !value)}
					testID="friends-blocked-toggle"
				/>
			</View>
			{open ? (
				none ? (
					<Card>
						<AppText variant="secondary">{copy.empty}</AppText>
					</Card>
				) : (
					<>
						{blocked.length > 0 ? (
							<PeopleList title={copy.title}>
								{blocked.map((person, index) => (
									<PersonRow
										key={person.blockId}
										person={person}
										first={index === 0}
										testID={`friends-blocked-${index}`}
									>
										<Button
											compact
											variant="secondary"
											label={copy.unblock}
											accessibilityLabel={fmt(copy.unblockLabel, {
												name: person.name,
											})}
											disabled={busy}
											onPress={() => onUnblock(person.blockId)}
											testID={`friends-unblock-${index}`}
										/>
									</PersonRow>
								))}
							</PeopleList>
						) : null}
						{status === "CanLoadMore" || status === "LoadingMore" ? (
							<View style={styles.toggle}>
								<Button
									variant="plain"
									compact
									label={
										status === "LoadingMore" ? t.profile.loading : copy.more
									}
									disabled={status === "LoadingMore"}
									onPress={() => loadMore(BLOCKS_PAGE)}
									testID="friends-blocked-more"
								/>
							</View>
						) : null}
						<AppText variant="caption">{copy.note}</AppText>
					</>
				)
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	section: { gap: spacing.sm },
	toggle: { alignItems: "flex-start" },
});
