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
	isFriendCode,
	isFriendLinkFrom,
	normalizeFriendCode,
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

const TEXT = "text-lg text-[var(--club-text)]";

export function FriendLinkRequest({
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
	const valid = isFriendCode(code);
	const sharer = valid && from && isFriendLinkFrom(from) ? from : null;
	const [preview, setPreview] = useState<Preview | null>(null);
	// Null until there is an answer to show: opening a link never sends it.
	const [message, setMessage] = useState<string | null>(null);
	// Each look counts towards the hourly limit, so a page looks once.
	const looked = useRef(false);

	useEffect(() => {
		if (!sharer || !isAuthenticated || looked.current) return;
		looked.current = true;
		previewLink({ code: normalizeFriendCode(code), from: sharer }).then(
			setPreview,
			(caught) => setMessage(errorMessage(caught, copy.failed)),
		);
	}, [sharer, isAuthenticated, previewLink, code, errorMessage, copy.failed]);

	const send = () => {
		setMessage(link.sending);
		sendRequest({ code: normalizeFriendCode(code), displayName }).then(
			(outcome) =>
				setMessage(link[outcome === "friends" ? "nowFriends" : outcome]),
			(caught) => setMessage(errorMessage(caught, copy.failed)),
		);
	};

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

	if (!valid) return answer(link.invalid);
	if (message !== null) return answer(message);
	if (!sharer) {
		return ask(fmt(link.confirm, { code: formatFriendCode(code) }));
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
