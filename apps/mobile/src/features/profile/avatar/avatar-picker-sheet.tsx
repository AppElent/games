/**
 * The avatar picker: a colour row, then the 24 avatars. Picking only
 * previews; Save writes both, and stays disabled until something changed. A
 * failed save keeps the sheet open with its error. Each opening starts from
 * the avatar as it is then, and Cancel works while a save waits, offline too:
 * the save still lands, but no longer closes anything.
 */
import {
	AVATAR_MOTIFS,
	type AvatarMotif,
	HUE_FILL,
	PLAYER_HUES,
	type PlayerHue,
	resolveAvatar,
} from "@arcadeclub/core/avatars";
import { gameErrorMessage } from "@arcadeclub/core/errors";
import { useAuth } from "@clerk/expo";
import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api } from "../../../convex/api";
import { useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { Button } from "../../../ui/button";
import { Notice } from "../../../ui/notice";
import { Sheet } from "../../../ui/sheet";
import { AppText } from "../../../ui/text";
import { Avatar } from "./avatar";

export function AvatarPickerSheet({
	open,
	name,
	avatar,
	hue,
	guestId,
	onClose,
}: {
	open: boolean;
	name: string;
	avatar: AvatarMotif | null;
	hue: PlayerHue | null;
	/** This phone's guest id, which keeps a guest's pick. */
	guestId: string;
	onClose: () => void;
}) {
	const { t } = useI18n();
	const me = t.profile.me;
	const tokens = useTokens();
	const { userId } = useAuth();
	const save = useMutation(api.profile.save);
	const start = resolveAvatar(name, { avatar, hue });
	const [pickedHue, setPickedHue] = useState<PlayerHue>(start.hue);
	const [pickedMotif, setPickedMotif] = useState<AvatarMotif | null>(
		start.motif,
	);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState<string | null>(null);
	const [wasOpen, setWasOpen] = useState(open);
	/** Counts the openings, so a save from an earlier one closes nothing. */
	const opening = useRef(0);
	const changed = pickedHue !== hue || pickedMotif !== avatar;

	if (open !== wasOpen) {
		setWasOpen(open);
		if (open) {
			setPickedHue(start.hue);
			setPickedMotif(start.motif);
			setFailed(null);
			setBusy(false);
		}
	}

	const close = () => {
		opening.current += 1;
		onClose();
	};

	async function submit() {
		if (!pickedMotif) return;
		const mine = opening.current;
		setBusy(true);
		setFailed(null);
		try {
			await save({
				avatar: pickedMotif,
				hue: pickedHue,
				...(userId ? { expectedSubject: userId } : { guestId }),
			});
			if (mine !== opening.current) return;
			setBusy(false);
			close();
		} catch (caught) {
			if (mine !== opening.current) return;
			setFailed(gameErrorMessage(t, caught, me.picker.failed));
			setBusy(false);
		}
	}

	return (
		<Sheet
			open={open}
			title={me.picker.title}
			onClose={close}
			closeLabel={me.picker.cancel}
			closeTestID="avatar-picker-cancel"
		>
			<View style={styles.preview}>
				<Avatar name={name} avatar={pickedMotif} hue={pickedHue} size={96} />
				<AppText variant="heading">{name}</AppText>
			</View>
			<Notice message={failed} />
			<View style={styles.group}>
				<AppText variant="label" accessibilityRole="header">
					{me.picker.colour.toUpperCase()}
				</AppText>
				<View style={styles.hues}>
					{PLAYER_HUES.map((option) => {
						const selected = option === pickedHue;
						return (
							<Pressable
								key={option}
								accessibilityRole="radio"
								accessibilityLabel={me.hues[option]}
								accessibilityState={{ selected, disabled: busy }}
								disabled={busy}
								onPress={() => setPickedHue(option)}
								testID={`avatar-hue-${option}`}
								style={[
									styles.hue,
									{ backgroundColor: HUE_FILL[option] },
									selected && { borderColor: tokens.text },
								]}
							/>
						);
					})}
				</View>
			</View>
			<View style={styles.group}>
				<AppText variant="label" accessibilityRole="header">
					{me.picker.avatar.toUpperCase()}
				</AppText>
				<View style={styles.grid}>
					{AVATAR_MOTIFS.map((motif) => {
						const selected = motif === pickedMotif;
						return (
							<Pressable
								key={motif}
								accessibilityRole="radio"
								accessibilityLabel={me.motifs[motif]}
								accessibilityState={{ selected, disabled: busy }}
								disabled={busy}
								onPress={() => setPickedMotif(motif)}
								testID={`avatar-motif-${motif}`}
								style={styles.slot}
							>
								<View
									style={[
										styles.ring,
										selected && { borderColor: tokens.text },
									]}
								>
									<Avatar
										name={name}
										avatar={motif}
										hue={pickedHue}
										size={44}
									/>
								</View>
							</Pressable>
						);
					})}
				</View>
			</View>
			<Button
				label={busy ? me.picker.saving : me.picker.save}
				busy={busy}
				disabled={!changed || pickedMotif === null}
				onPress={() => void submit()}
				testID="avatar-picker-save"
			/>
		</Sheet>
	);
}

const styles = StyleSheet.create({
	preview: { alignItems: "center", gap: spacing.sm },
	group: { gap: spacing.md },
	hues: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
	hue: {
		width: 44,
		height: 44,
		borderRadius: 22,
		borderWidth: 3,
		borderColor: "transparent",
	},
	// Six equal columns: the 24 avatars fill four rows edge to edge on any width.
	grid: { flexDirection: "row", flexWrap: "wrap", rowGap: spacing.sm },
	slot: { width: `${100 / 6}%`, alignItems: "center" },
	ring: {
		width: 52,
		height: 52,
		borderRadius: 26,
		borderWidth: 3,
		borderColor: "transparent",
		alignItems: "center",
		justifyContent: "center",
	},
});
