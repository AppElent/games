/**
 * Room-code entry, and the target of invite links:
 * `https://arcade-club.appelent.nl/join?token=…` / `?code=…` and their
 * `arcadeclub://` form, routed here by `app/+native-intent.tsx`. A tapped
 * invite push adds `invitee`, the invited account: signed in as that account,
 * the room is joined without a press.
 */
import { useLocalSearchParams } from "expo-router";
import { JoinScreen } from "../../../src/features/sessions/join/join-screen";

export default function JoinRoute() {
	const { token, code, invitee } = useLocalSearchParams<{
		token?: string;
		code?: string;
		invitee?: string;
	}>();
	// The tab stays mounted, so a new invite link remounts the form.
	return (
		<JoinScreen
			key={`${token ?? ""}:${code ?? ""}:${invitee ?? ""}`}
			shareToken={token}
			initialCode={code}
			invitee={invitee}
		/>
	);
}
