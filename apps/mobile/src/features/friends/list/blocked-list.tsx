/**
 * The players this account blocked, behind a toggle that shows only while
 * someone is blocked, each with Unblock. Unblocking the last one leaves the
 * empty state until the list is hidden.
 */
import { gameErrorMessage } from "@arcadeclub/core/errors";
import { useMutation } from "convex/react";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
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

export function BlockedList() {
	const { t } = useI18n();
	const copy = t.profile.friends.blocked;
	const { ready } = useBackendAuthReady();
	const blocked = useQuery(api.friends.blocked, ready ? {} : "skip");
	const unblock = useMutation(api.friends.unblock);
	const action = useSessionAction();
	const [open, setOpen] = useState(false);
	if (!blocked || (blocked.length === 0 && !open)) return null;
	return (
		<View style={styles.section}>
			<View style={styles.toggle}>
				<Button
					variant="plain"
					compact
					label={open ? copy.hide : fmt(copy.show, { count: blocked.length })}
					onPress={() => setOpen((value) => !value)}
					testID="friends-blocked-toggle"
				/>
			</View>
			{open ? (
				blocked.length === 0 ? (
					<Card>
						<AppText variant="secondary">{copy.empty}</AppText>
					</Card>
				) : (
					<>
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
										disabled={action.busy}
										onPress={() =>
											void action.run(() =>
												unblock({ blockId: person.blockId }),
											)
										}
										testID={`friends-unblock-${index}`}
									/>
								</PersonRow>
							))}
						</PeopleList>
						<AppText variant="caption">{copy.note}</AppText>
					</>
				)
			) : null}
			<Notice
				message={
					action.error
						? gameErrorMessage(t, action.error, t.profile.friends.failed)
						: null
				}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	section: { gap: spacing.sm },
	toggle: { alignItems: "flex-start" },
});
