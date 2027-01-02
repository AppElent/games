/**
 * The signed-in part of a friend link (`/friend?code=…&from=…`): shows who
 * sent the link, then sends a request only once the player chooses to.
 * The server names the sharer only for a code and player id that belong
 * together (`friends.previewLink`); a dead link and a block read the same.
 * A link without `from`, shared before links named their sharer, asks by
 * code alone.
 */
import {
	formatFriendCode,
	friendLinkCode,
	isFriendLinkFrom,
} from "@arcadeclub/core/friends";
import { Link } from "@tanstack/react-router";
import { useConvexAuth, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState } from "react";
import { useErrorMessage } from "#/lib/games/errors";
import { useAccountName } from "#/lib/games/use-host-session";
import { fmt, useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import { Avatar } from "./Avatar";

type Preview = FunctionReturnType<typeof api.friends.previewLink>;
type Outcome = FunctionReturnType<typeof api.friends.sendRequest>;
/** What to show once the player acted, or looking failed; copy is picked at render. */
type Shown =
	| { kind: "sending" }
	| { kind: "outcome"; outcome: Outcome }
	| { kind: "failed"; caught: unknown };

const TEXT = "text-lg text-[var(--club-text)]";

export function FriendLinkRequest(props: {
	code: string;
	from: string | undefined;
}) {
	// Keyed by the link, so opening another one never keeps the last one's
	// sharer, answer or look.
	return <LinkRequest key={`${props.code}:${props.from ?? ""}`} {...props} />;
}

function LinkRequest({
	code,
	from,
}: {
	code: string;
	from: string | undefined;
}) {
	const copy = useMessages().profile.friends;
	const link = copy.link;
	const errorMessage = useErrorMessage();
	const { isAuthenticated } = useConvexAuth();
	const sendRequest = useMutation(api.friends.sendRequest);
	const previewLink = useMutation(api.friends.previewLink);
	const displayName = useAccountName() ?? "";
	// A link's code is exactly a code: one with more in it is incomplete.
	const linkCode = friendLinkCode(code);
	const sharer = linkCode && from && isFriendLinkFrom(from) ? from : null;
	const [preview, setPreview] = useState<Preview | null>(null);
	// Null until there is an answer to show: opening a link never sends it.
	const [shown, setShown] = useState<Shown | null>(null);
	// Each look counts towards the hourly limit, so a page looks once.
	const looked = useRef(false);

	useEffect(() => {
		if (!linkCode || !sharer || !isAuthenticated || looked.current) return;
		looked.current = true;
		previewLink({ code: linkCode, from: sharer }).then(setPreview, (caught) =>
			setShown({ kind: "failed", caught }),
		);
	}, [linkCode, sharer, isAuthenticated, previewLink]);

	const send = () => {
		if (!linkCode) return;
		setShown({ kind: "sending" });
		sendRequest({ code: linkCode, displayName }).then(
			(outcome) => setShown({ kind: "outcome", outcome }),
			(caught) => setShown({ kind: "failed", caught }),
		);
	};
	const textOf = (state: Shown) =>
		state.kind === "sending"
			? link.sending
			: state.kind === "failed"
				? errorMessage(state.caught, copy.failed)
				: link[state.outcome === "friends" ? "nowFriends" : state.outcome];

	const toFriends = (label: string) => (
		<Link
			to="/dashboard"
			className="club-btn-outline inline-flex min-h-11 items-center rounded-full px-5 font-bold text-[var(--club-text)] no-underline"
		>
			{label}
		</Link>
	);
	const answer = (text: string) => (
		<div className="space-y-5">
			<p role="status" className={TEXT}>
				{text}
			</p>
			<div className="flex flex-wrap gap-3">{toFriends(link.toFriends)}</div>
		</div>
	);
	const ask = (question: string, person?: Preview & { state: "person" }) => (
		<div className="space-y-5">
			{person ? (
				<div className="club-panel flex items-center gap-4 rounded-xl p-4">
					<Avatar
						name={person.name}
						avatar={person.avatar}
						hue={person.hue}
						size={56}
					/>
					<p className="min-w-0 break-words text-xl font-bold text-[var(--club-text)]">
						{person.name}
					</p>
				</div>
			) : null}
			<p className={TEXT}>{question}</p>
			<div className="flex flex-wrap gap-3">
				<button
					type="button"
					onClick={send}
					disabled={!isAuthenticated}
					className="inline-flex min-h-11 items-center rounded-full bg-[var(--club-cyan)] px-5 font-extrabold text-[var(--club-on-accent)] disabled:opacity-60"
				>
					{link.send}
				</button>
				{toFriends(link.cancel)}
			</div>
		</div>
	);

	if (!linkCode) return answer(link.invalid);
	if (shown !== null) return answer(textOf(shown));
	if (!sharer) {
		return ask(fmt(link.confirm, { code: formatFriendCode(linkCode) }));
	}
	if (!preview) {
		return (
			<p role="status" className={TEXT}>
				{link.checking}
			</p>
		);
	}
	if (preview.state !== "person") return answer(link[preview.state]);
	if (preview.friends) {
		return answer(fmt(link.alreadyFriends, { name: preview.name }));
	}
	return ask(fmt(link.confirmPerson, { name: preview.name }), preview);
}
