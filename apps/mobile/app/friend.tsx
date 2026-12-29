/**
 * A friend link: `https://arcade-club.appelent.nl/friend?code=…&from=…` and
 * its `arcadeclub://` form, routed here by `app/+native-intent.tsx`.
 */
import { useLocalSearchParams } from "expo-router";
import { FriendLinkScreen } from "../src/features/friends/link/friend-link-screen";

export default function FriendRoute() {
	const { code, from } = useLocalSearchParams<{
		code?: string;
		from?: string;
	}>();
	return (
		<FriendLinkScreen
			key={`${code ?? ""}:${from ?? ""}`}
			code={code}
			from={from}
		/>
	);
}
