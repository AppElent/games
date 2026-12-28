import { type GameErrorCode, gameErrorData } from "@arcadeclub/core/errors";
import { useCallback, useState } from "react";
import { useErrorMessage } from "#/lib/games/errors";

/** One error slot for a screen's mutations, shown in the viewer's language. */
export function useGameAction() {
	const errorMessage = useErrorMessage();
	const [error, setError] = useState("");
	// The failure's server code, for a screen that offers a way out of it.
	const [errorCode, setErrorCode] = useState<GameErrorCode | null>(null);

	/** Resolves true when `action` succeeded; a failure lands in `error`. */
	const run = useCallback(
		async (action: () => Promise<unknown>, fallback: string) => {
			setError("");
			setErrorCode(null);
			try {
				await action();
				return true;
			} catch (caught) {
				setError(errorMessage(caught, fallback));
				setErrorCode(gameErrorData(caught)?.code ?? null);
				return false;
			}
		},
		[errorMessage],
	);

	return { error, errorCode, setError, run };
}
