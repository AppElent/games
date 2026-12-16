import { welcomeState } from "@arcadeclub/core/today";
import { readJson, STORAGE_KEYS, writeJson } from "./local-store";

export function rememberFinished(ids: string[]) {
	const state = welcomeState(
		readJson(STORAGE_KEYS.welcome, (value) => value),
		ids,
	);
	if (ids.length) writeJson(STORAGE_KEYS.welcome, state);
	return state;
}
export function dismissWelcome() {
	writeJson(STORAGE_KEYS.welcome, true);
}
