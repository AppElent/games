import { welcomeState } from "@arcadeclub/core/today";
import { readJson, writeJson } from "./local-store";

const key = "arcade-club.welcome";
export function rememberFinished(ids: string[]) {
	const state = welcomeState(readJson<unknown>(key, []), ids);
	if (ids.length) writeJson(key, state);
	return state;
}
export function dismissWelcome() {
	writeJson(key, true);
}
