// The environment for a `pnpm install` run from a step that holds secrets.
// Dependency install scripts run with it, so it drops every variable whose name
// looks like a credential: EXPO_TOKEN, SENTRY_AUTH_TOKEN, the runner's
// ACTIONS_*_TOKEN and anything named like a key, secret or password.
const SECRET_NAME =
	/TOKEN|SECRET|PASSWORD|PASSPHRASE|CREDENTIAL|AUTH|(^|_)KEY($|_)/i;

/** `env` without its credential-named variables. */
export function installEnv(env) {
	return Object.fromEntries(
		Object.entries(env).filter(([name]) => !SECRET_NAME.test(name)),
	);
}
