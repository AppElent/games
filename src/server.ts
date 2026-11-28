import * as Sentry from "@sentry/cloudflare";
import handler from "@tanstack/react-start/server-entry";
import { legalRedirect } from "./lib/legal-redirect";
import {
	DEFAULT_SENTRY_DSN,
	isLocalSentryUrl,
	SHARED_SENTRY_OPTIONS,
} from "./lib/observability/config";
import { versionResponse } from "./lib/version";

// environment_name is a Wrangler var: set for staging and PR previews (wrangler.jsonc).
type SentryEnv = {
	environment_name?: string;
};

const instrumentedHandler = Sentry.withSentry(
	(env: SentryEnv) => ({
		dsn: import.meta.env.VITE_SENTRY_DSN || DEFAULT_SENTRY_DSN,
		enabled: !import.meta.env.DEV,
		environment: env.environment_name || import.meta.env.MODE,
		release: import.meta.env.VITE_SENTRY_RELEASE,
		...SHARED_SENTRY_OPTIONS,
	}),
	{
		async fetch(request: Request, _env: SentryEnv, _ctx: ExecutionContext) {
			Sentry.setTag("app", "arcadeclub-web-server");
			const response = await handler.fetch(request);
			// Start may turn a handled SSR error into a response instead of throwing.
			if (response.status >= 500) {
				Sentry.captureMessage("TanStack Start returned a server error", {
					level: "error",
					tags: { status: response.status },
				});
			}
			return response;
		},
	},
);

export default {
	fetch(request: Request, env: SentryEnv, ctx: ExecutionContext) {
		// Answered before Start and Sentry: cheap, and the deploy smoke check
		// polls it.
		const version = versionResponse(
			request,
			env.environment_name ||
				import.meta.env.VITE_SENTRY_ENVIRONMENT ||
				import.meta.env.MODE,
		);
		if (version) return version;
		// The privacy policy and support page moved to appelent.nl (APP-630).
		const legal = legalRedirect(request);
		if (legal) return legal;
		// Wrangler inherits production bindings even when serving localhost.
		// Bypass instrumentation before it creates any spans or captures errors.
		if (isLocalSentryUrl(request.url)) return handler.fetch(request);
		return instrumentedHandler.fetch(request, env, ctx);
	},
};
