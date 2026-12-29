/** The host's room menu: a header button that opens the room controls. */
import { Stack } from "expo-router";
import { useMemo, useState } from "react";
import { useI18n } from "../../../i18n";
import { HeaderButton } from "../../../ui/button";
import { Sheet } from "../../../ui/sheet";
import { useResetOnChange } from "../../../ui/use-reset-on-change";
import { HostRoomControls } from "../../sessions/host/host-room-controls";
import { LobbyExitActions } from "../../sessions/host/lobby-exit-actions";
import type { SeatArgs } from "../../sessions/use-seated-session";
import type { HitsterBundle } from "./room-view";

export function HitsterMenu({
	bundle,
	seat,
	isHost,
}: {
	bundle: HitsterBundle;
	seat: SeatArgs;
	isHost: boolean;
}) {
	const { t } = useI18n();
	const [open, setOpen] = useState(false);
	useResetOnChange(isHost, () => setOpen(false));
	const label = t.games.hitster.session.menu;
	const options = useMemo(
		() => ({
			headerRight: isHost
				? () => (
						<HeaderButton
							label={label}
							onPress={() => setOpen(true)}
							testID="hitster-menu"
						/>
					)
				: undefined,
		}),
		[isHost, label],
	);
	return (
		<>
			<Stack.Screen options={options} />
			<Sheet
				open={open && isHost}
				title={label}
				onClose={() => setOpen(false)}
				closeTestID="hitster-menu-close"
			>
				<HostRoomControls
					seat={seat}
					session={bundle.session}
					participants={bundle.participants}
				/>
				{bundle.session.status === "lobby" ? (
					<LobbyExitActions
						game="hitster"
						seat={seat}
						onLeave={() => setOpen(false)}
					/>
				) : null}
			</Sheet>
		</>
	);
}
