import { useCallback, useState } from "react";
import { useErrorMessage } from "#/lib/games/errors";
import { playCue } from "#/lib/sound";

/**
 * One error slot for a screen's mutations, shown in the viewer's language;
 * a failure plays the error sound.
 */
export function useGameAction() {
	const errorMessage = useErrorMessage();
	const [error, setError] = useState("");

	/** Resolves true when `action` succeeded; a failure lands in `error`. */
	const run = useCallback(
		async (action: () => Promise<unknown>, fallback: string) => {
			setError("");
			try {
				await action();
				return true;
			} catch (caught) {
				setError(errorMessage(caught, fallback));
				playCue("error");
				return false;
			}
		},
		[errorMessage],
	);

	return { error, setError, run };
}
