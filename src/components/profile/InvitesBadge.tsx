import { useConvexAuth, useQuery } from "convex/react";
import { fmt, useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";

/** The number of open room invites, on the My games link; nothing for none or a guest. */
export function InvitesBadge() {
	const { isAuthenticated } = useConvexAuth();
	const invites = useQuery(api.friends.invites, isAuthenticated ? {} : "skip");
	const copy = useMessages().profile.friends.invites;
	const count = invites?.length ?? 0;
	if (count === 0) return null;
	return (
		<span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--club-cyan)] px-1.5 text-xs font-extrabold text-[var(--club-on-accent)] tabular-nums">
			<span aria-hidden="true">{count}</span>
			<span className="sr-only">{fmt(copy.badge, { count })}</span>
		</span>
	);
}
