import {
	MAX_PLAYER_NAME_LENGTH,
	trimToLength,
} from "@arcadeclub/core/sessions";
import { useUser } from "@clerk/react";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useJoinSession } from "#/lib/games/join";
import { useGameAction } from "#/lib/games/use-game-action";
import { useMessages } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";

export const Route = createFileRoute("/join")({
	validateSearch: (search): { code?: string; token?: string } => {
		const code = typeof search.code === "string" ? search.code : "";
		const token = typeof search.token === "string" ? search.token : "";
		// Omit empty keys so a bare visit to /join keeps a clean URL
		// (no trailing ?code=&token=).
		return {
			...(code ? { code } : {}),
			...(token ? { token } : {}),
		};
	},
	component: JoinPage,
	head: ({ matches }) => pageHead(matches, (m) => m.common.pageTitles.join),
});

/**
 * The name field's limit, in place of `maxLength`: the browser's own cut can
 * leave half an emoji. A name that fits stays as typed, so that the space
 * before the next word survives.
 */
function limitName(name: string) {
	return name.length > MAX_PLAYER_NAME_LENGTH
		? trimToLength(name, MAX_PLAYER_NAME_LENGTH)
		: name;
}

function JoinPage() {
	const messages = useMessages();
	const search = Route.useSearch();
	const join = useJoinSession();
	const [code, setCode] = useState(search.code ?? "");
	const [name, setName] = useState("");
	const { error, run } = useGameAction();
	const [asSpectator, setAsSpectator] = useState(false);
	const joiningByLink = Boolean(search.token);

	// Signed-in players get their first name prefilled (still editable);
	// guests start with an empty field.
	const { user } = useUser();
	const prefilled = useRef(false);
	useEffect(() => {
		if (!prefilled.current && user?.firstName) {
			prefilled.current = true;
			const firstName = limitName(user.firstName);
			setName((current) => current || firstName);
		}
	}, [user]);

	return (
		<main className="club-wrap flex min-h-[70vh] items-center justify-center py-10">
			<form
				className="club-panel w-full max-w-md rounded-lg p-6"
				onSubmit={async (event) => {
					event.preventDefault();
					await run(async () => {
						const path = await join({
							code,
							token: search.token,
							name,
							asSpectator,
						});
						if (!path) {
							// No screen to open: shown as the generic join error.
							throw new Error("Joined a session with no screen to open.");
						}
						window.location.href = path;
					}, messages.common.joinPanel.joinError);
				}}
			>
				<p className="club-kicker mb-2">{messages.common.joinPanel.kicker}</p>
				<h1 className="club-title mb-5 text-3xl font-bold text-[var(--club-text)]">
					{joiningByLink
						? messages.common.joinPanel.claimSeat
						: messages.common.joinPanel.enterCode}
				</h1>
				<label
					className="mb-2 block text-sm font-bold text-[var(--club-muted)]"
					htmlFor="join-name"
				>
					{messages.common.joinPanel.displayName}
				</label>
				<input
					id="join-name"
					value={name}
					onChange={(event) => setName(limitName(event.target.value))}
					className="club-field mb-4 w-full rounded-md px-3 py-2"
					placeholder={messages.common.joinPanel.playerNamePlaceholder}
				/>
				{joiningByLink ? (
					<div className="mb-4 rounded-md border border-cyan-300/30 bg-cyan-300/10 p-3 text-sm text-[var(--club-text)]">
						{messages.common.joinPanel.inviteNotice}
					</div>
				) : (
					<>
						<label
							className="mb-2 block text-sm font-bold text-[var(--club-muted)]"
							htmlFor="join-code"
						>
							{messages.common.session.roomCode}
						</label>
						<input
							id="join-code"
							value={code}
							onChange={(event) => setCode(event.target.value)}
							className="club-field mb-4 w-full rounded-md px-3 py-2"
							placeholder="ABC123"
						/>
					</>
				)}
				<label className="mb-4 flex items-center gap-2 text-sm text-[var(--club-muted)]">
					<input
						type="checkbox"
						checked={asSpectator}
						onChange={(event) => setAsSpectator(event.target.checked)}
						className="h-4 w-4 rounded border-[var(--club-line-strong)]"
					/>
					{messages.common.joinPanel.watchOnly}
				</label>
				{error ? (
					<p className="mb-4 text-sm text-[var(--club-orange)]">{error}</p>
				) : null}
				<button
					type="submit"
					className="w-full rounded-md bg-cyan-300 px-4 py-2.5 font-bold text-slate-950"
				>
					{messages.common.header.join}
				</button>
			</form>
		</main>
	);
}
