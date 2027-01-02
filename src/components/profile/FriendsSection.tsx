/**
 * My games' friends: requests to answer, friends with the room they're in
 * (Join while its lobby still takes players; "Your turn", which opens the
 * game, while a game you share with them waits on your move), the switch for sharing daily
 * times, invites to rooms, and the players it blocked with Unblock. An
 * account with no friends and no requests sees why to add some and its
 * friend link.
 */
import {
	friendRoomInvite,
	liveFriendRoom,
	turnPath,
} from "@arcadeclub/core/friends";
import { recentGameName } from "@arcadeclub/core/profile-text";
import { buildInviteUrl } from "@arcadeclub/core/sessions";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Ellipsis, UserPlus } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useErrorMessage } from "#/lib/games/errors";
import { useAccountName } from "#/lib/games/use-host-session";
import { usePresenceNow } from "#/lib/games/use-presence-now";
import { fmt, useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ErrorNotice } from "../beat-the-clock/ClockBits";
import { AddFriendDialog, useFriendLink } from "./AddFriendDialog";
import { Avatar } from "./Avatar";

type Friends = NonNullable<FunctionReturnType<typeof api.friends.list>>;
type Invites = FunctionReturnType<typeof api.friends.invites>;
type Live = FunctionReturnType<typeof api.friends.live>[number];

/** Blocked players fetched per page (the server allows up to 50). */
const BLOCKS_PAGE = 50;
const ROW = "club-panel flex flex-wrap items-center gap-3 rounded-xl px-4 py-3";
const PRIMARY =
	"min-h-11 shrink-0 rounded-full bg-[var(--club-cyan)] px-4 text-sm font-extrabold text-[var(--club-on-accent)] no-underline disabled:opacity-45 inline-flex items-center";
const SECONDARY =
	"min-h-11 shrink-0 rounded-full px-3 text-sm font-bold text-[var(--club-muted)] hover:text-[var(--club-text)] disabled:opacity-45";

export function FriendsSection() {
	const friends = useQuery(api.friends.list, {});
	// Apart from the list, which friends' heartbeats would re-run.
	const live = useQuery(api.friends.live, {});
	const invites = useQuery(api.friends.invites, {});
	const messages = useMessages();
	const copy = messages.profile.friends;
	const [adding, setAdding] = useState(false);
	const [error, setError] = useState("");
	if (!friends) return null;
	const count = friends.friends.length;
	const empty =
		count === 0 &&
		friends.incoming.length === 0 &&
		friends.outgoing.length === 0;
	return (
		<section aria-labelledby="friends-heading" className="space-y-3">
			<div className="flex items-center justify-between gap-3">
				<h2 id="friends-heading" className="club-panel-heading">
					{count > 0 ? fmt(copy.titleCount, { count }) : copy.title}
				</h2>
				<button
					type="button"
					onClick={() => setAdding(true)}
					className="club-btn-outline inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold text-[var(--club-text)]"
				>
					<UserPlus className="h-4 w-4" aria-hidden="true" />
					{copy.add}
				</button>
			</div>
			<ErrorNotice message={error} />
			{invites && invites.length > 0 ? (
				<InviteList invites={invites} onError={setError} />
			) : null}
			{empty ? (
				<EmptyFriends code={friends.code} playerId={friends.playerId} />
			) : (
				<ul className="space-y-2">
					{friends.incoming.map((person) => (
						<RequestRow
							key={person.playerId}
							person={person}
							onError={setError}
						/>
					))}
					{friends.friends.map((friend) => (
						<FriendRow
							key={friend.playerId}
							friend={friend}
							live={live?.find((row) => row.playerId === friend.playerId)}
							onError={setError}
						/>
					))}
					{friends.outgoing.map((person) => (
						<OutgoingRow
							key={person.playerId}
							person={person}
							onError={setError}
						/>
					))}
				</ul>
			)}
			<ShareTimes share={friends.shareDailyTimes} onError={setError} />
			<BlockedPlayers onError={setError} />
			{adding ? (
				<AddFriendDialog
					code={friends.code}
					playerId={friends.playerId}
					onClose={() => setAdding(false)}
				/>
			) : null}
		</section>
	);
}

/** Runs a friends mutation, showing a failure above the list. */
function useAction(onError: (message: string) => void) {
	const errorMessage = useErrorMessage();
	const failed = useMessages().profile.friends.failed;
	const [busy, setBusy] = useState(false);
	return {
		busy,
		run: async (action: () => Promise<unknown>) => {
			setBusy(true);
			onError("");
			try {
				await action();
			} catch (caught) {
				onError(errorMessage(caught, failed));
			} finally {
				setBusy(false);
			}
		},
	};
}

function Person({
	person,
	detail,
}: {
	person: Friends["incoming"][number];
	detail: ReactNode;
}) {
	return (
		<>
			<Avatar
				name={person.name}
				avatar={person.avatar}
				hue={person.hue}
				size={40}
			/>
			<span className="min-w-0 flex-[1_0_calc(100%-52px)] sm:basis-32">
				<span className="block truncate font-bold text-[var(--club-text)]">
					{person.name}
				</span>
				<span className="block wrap-anywhere text-sm text-[var(--club-muted)]">
					{detail}
				</span>
			</span>
		</>
	);
}

function RequestRow({
	person,
	onError,
}: {
	person: Friends["incoming"][number];
	onError: (message: string) => void;
}) {
	const copy = useMessages().profile.friends;
	const respond = useMutation(api.friends.respond);
	const displayName = useAccountName() ?? "";
	const { busy, run } = useAction(onError);
	const answer = (accept: boolean) =>
		run(() => respond({ playerId: person.playerId, accept, displayName }));
	return (
		<li className={`${ROW} relative has-[[aria-expanded=true]]:z-20`}>
			<Person person={person} detail={copy.wantsToBeFriends} />
			<button
				type="button"
				disabled={busy}
				onClick={() => answer(false)}
				className={SECONDARY}
			>
				{copy.decline}
			</button>
			<button
				type="button"
				disabled={busy}
				onClick={() => answer(true)}
				className={PRIMARY}
			>
				{copy.accept}
			</button>
			<PersonMenu person={person} onError={onError} />
		</li>
	);
}

function OutgoingRow({
	person,
	onError,
}: {
	person: Friends["outgoing"][number];
	onError: (message: string) => void;
}) {
	const copy = useMessages().profile.friends;
	const remove = useMutation(api.friends.remove);
	const { busy, run } = useAction(onError);
	return (
		<li className={ROW}>
			<Person person={person} detail={copy.requested} />
			<button
				type="button"
				disabled={busy}
				onClick={() => run(() => remove({ playerId: person.playerId }))}
				className={SECONDARY}
			>
				{copy.cancelRequest}
			</button>
		</li>
	);
}

function FriendRow({
	friend,
	live,
	onError,
}: {
	friend: Friends["friends"][number];
	live: Live | undefined;
	onError: (message: string) => void;
}) {
	const messages = useMessages();
	const copy = messages.profile.friends;
	const now = usePresenceNow();
	const room = liveFriendRoom(live?.room ?? null, now);
	const invite = friendRoomInvite(room);
	const turn = live?.yourTurn ?? null;
	return (
		// Rows are their own stacking contexts: lift this one over the cards
		// below while its menu is open.
		<li className={`${ROW} relative has-[[aria-expanded=true]]:z-20`}>
			<Person
				person={friend}
				detail={
					turn ? (
						// The status is the way into the game: tapping it opens the table.
						<a
							href={turnPath(turn)}
							className="font-bold text-[var(--club-cyan)] underline-offset-2 hover:underline"
						>
							{fmt(copy.yourTurn, {
								game: recentGameName(messages, turn.gameType, turn.variant),
							})}
						</a>
					) : room ? (
						fmt(copy.playing, {
							game: recentGameName(
								messages,
								room.gameType,
								room.variant ?? null,
							),
						})
					) : (
						copy.noRoom
					)
				}
			/>
			{invite ? (
				<a href={buildInviteUrl("", invite)} className={PRIMARY}>
					{copy.join}
				</a>
			) : null}
			<PersonMenu person={friend} removable onError={onError} />
		</li>
	);
}

/**
 * Block one friend or requester, or remove a friend (`removable`); blocking
 * asks first, inside the menu.
 */
function PersonMenu({
	person,
	removable = false,
	onError,
}: {
	person: { playerId: Id<"playerProfiles">; name: string };
	removable?: boolean;
	onError: (message: string) => void;
}) {
	const copy = useMessages().profile.friends;
	const remove = useMutation(api.friends.remove);
	const block = useMutation(api.friends.block);
	const { busy, run } = useAction(onError);
	const [open, setOpen] = useState(false);
	const [confirming, setConfirming] = useState(false);
	const menu = useRef<HTMLDivElement>(null);
	const id = useId();
	useEffect(() => {
		if (!open) {
			setConfirming(false);
			return;
		}
		const close = (event: PointerEvent) => {
			if (!menu.current?.contains(event.target as Node)) setOpen(false);
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") setOpen(false);
		};
		document.addEventListener("pointerdown", close);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", close);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);
	return (
		<div ref={menu} className="relative ml-auto">
			<button
				type="button"
				aria-label={fmt(copy.more, { name: person.name })}
				aria-expanded={open}
				aria-controls={id}
				onClick={() => setOpen((value) => !value)}
				className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--club-muted)] hover:text-[var(--club-text)]"
			>
				<Ellipsis className="h-5 w-5" aria-hidden="true" />
			</button>
			{open ? (
				<div
					id={id}
					className="absolute right-0 z-10 mt-1 flex min-w-44 flex-col rounded-xl border border-[var(--club-line)] bg-[var(--club-surface)] p-1 shadow-lg"
				>
					{removable ? (
						<button
							type="button"
							disabled={busy}
							onClick={() => run(() => remove({ playerId: person.playerId }))}
							className="min-h-11 rounded-lg px-3 text-left text-sm font-bold text-[var(--club-text)] hover:bg-white/5"
						>
							{copy.remove}
						</button>
					) : null}
					{confirming ? (
						<div className="space-y-2 p-2">
							<p className="max-w-60 wrap-anywhere text-sm text-[var(--club-text)]">
								{fmt(copy.blockConfirm, { name: person.name })}
							</p>
							<button
								type="button"
								disabled={busy}
								onClick={() => run(() => block({ playerId: person.playerId }))}
								className="min-h-11 w-full rounded-lg bg-[var(--club-danger-dim)] px-3 text-sm font-bold text-[var(--club-danger)]"
							>
								{copy.block}
							</button>
						</div>
					) : (
						<button
							type="button"
							onClick={() => setConfirming(true)}
							className="min-h-11 rounded-lg px-3 text-left text-sm font-bold text-[var(--club-danger)] hover:bg-white/5"
						>
							{copy.block}
						</button>
					)}
				</div>
			) : null}
		</div>
	);
}

function EmptyFriends({
	code,
	playerId,
}: {
	code: string | null;
	playerId: string | null;
}) {
	const copy = useMessages().profile.friends;
	const { share, status } = useFriendLink(code, playerId);
	return (
		<div className="club-panel rounded-xl px-4 py-6 text-center">
			<p className="font-bold text-[var(--club-text)]">{copy.emptyTitle}</p>
			<p className="mt-1 text-sm text-[var(--club-muted)]">{copy.emptyBody}</p>
			<button
				type="button"
				onClick={() => void share()}
				className={`${PRIMARY} mt-4`}
			>
				{copy.shareLink}
			</button>
			<p role="status" className="mt-2 text-sm text-[var(--club-muted)]">
				{status}
			</p>
		</div>
	);
}

function ShareTimes({
	share,
	onError,
}: {
	share: boolean;
	onError: (message: string) => void;
}) {
	const copy = useMessages().profile.friends;
	const set = useMutation(api.friends.setShareDailyTimes);
	const { busy, run } = useAction(onError);
	const id = useId();
	return (
		<div className="club-panel flex flex-wrap items-center gap-3 rounded-xl px-4 py-3">
			<span className="min-w-0 flex-1">
				<span
					id={`${id}-label`}
					className="block font-bold text-[var(--club-text)]"
				>
					{copy.shareTimes}
				</span>
				<span
					id={`${id}-body`}
					className="block text-sm text-[var(--club-muted)]"
				>
					{copy.shareTimesBody}
				</span>
			</span>
			<button
				type="button"
				role="switch"
				aria-checked={share}
				aria-labelledby={`${id}-label`}
				aria-describedby={`${id}-body`}
				disabled={busy}
				onClick={() => run(() => set({ share: !share }))}
				className="relative h-8 w-14 shrink-0 rounded-full bg-[var(--club-line)] transition-colors aria-checked:bg-[var(--club-cyan)] disabled:opacity-45"
			>
				<span
					aria-hidden="true"
					className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-[left] ${share ? "left-7" : "left-1"}`}
				/>
			</button>
		</div>
	);
}

/**
 * The players the caller blocked, behind a toggle that shows only while
 * someone is blocked. Unblocking the last one leaves the empty state, which
 * shows only once every page is in.
 */
function BlockedPlayers({ onError }: { onError: (message: string) => void }) {
	const messages = useMessages();
	const copy = messages.profile.friends.blocked;
	const {
		results: blocked,
		status,
		loadMore,
	} = usePaginatedQuery(
		api.friends.blocked,
		{},
		{ initialNumItems: BLOCKS_PAGE },
	);
	const unblock = useMutation(api.friends.unblock);
	const { busy, run } = useAction(onError);
	const [open, setOpen] = useState(false);
	const id = useId();
	// Nobody blocked only once paging is done, not on an empty page with more
	// to come.
	const none = blocked.length === 0 && status === "Exhausted";
	if (status === "LoadingFirstPage" || (none && !open)) return null;
	return (
		<div className="space-y-2">
			<button
				type="button"
				aria-expanded={open}
				aria-controls={id}
				onClick={() => setOpen((value) => !value)}
				className="min-h-11 text-sm font-bold text-[var(--club-muted)] hover:text-[var(--club-text)]"
			>
				{open ? copy.hide : copy.show}
			</button>
			{open ? (
				<div id={id} className="space-y-2">
					<h3 className="text-sm font-bold text-[var(--club-muted)]">
						{copy.title}
					</h3>
					{none ? (
						<p className="club-panel rounded-xl px-4 py-6 text-center text-sm text-[var(--club-muted)]">
							{copy.empty}
						</p>
					) : blocked.length === 0 ? null : (
						<>
							<p className="text-sm text-[var(--club-muted)]">{copy.note}</p>
							<ul className="space-y-2">
								{blocked.map((person) => (
									<li key={person.blockId} className={ROW}>
										<Avatar
											name={person.name}
											avatar={person.avatar}
											hue={person.hue}
											size={40}
										/>
										<span className="min-w-0 flex-[1_0_calc(100%-52px)] truncate font-bold text-[var(--club-text)] sm:basis-32">
											{person.name}
										</span>
										<button
											type="button"
											disabled={busy}
											aria-label={fmt(copy.unblockLabel, { name: person.name })}
											onClick={() =>
												run(() => unblock({ blockId: person.blockId }))
											}
											className="club-btn-outline ml-auto min-h-11 shrink-0 rounded-full px-4 text-sm font-bold text-[var(--club-text)] disabled:opacity-45"
										>
											{copy.unblock}
										</button>
									</li>
								))}
							</ul>
						</>
					)}
					{status === "CanLoadMore" || status === "LoadingMore" ? (
						<button
							type="button"
							disabled={status === "LoadingMore"}
							onClick={() => loadMore(BLOCKS_PAGE)}
							className={SECONDARY}
						>
							{status === "LoadingMore" ? messages.profile.loading : copy.more}
						</button>
					) : null}
				</div>
			) : null}
		</div>
	);
}

function InviteList({
	invites,
	onError,
}: {
	invites: Invites;
	onError: (message: string) => void;
}) {
	const messages = useMessages();
	const copy = messages.profile.friends.invites;
	const dismiss = useMutation(api.friends.dismissInvite);
	const { run } = useAction(onError);
	const [hidden, setHidden] = useState<Set<Id<"roomInvites">>>(new Set());
	return (
		<div className="space-y-2">
			<h3 className="text-sm font-bold text-[var(--club-muted)]">
				{copy.title}
			</h3>
			<ul className="space-y-2">
				{invites
					.filter((invite) => !hidden.has(invite.inviteId))
					.map((invite) => (
						<li key={invite.inviteId} className={ROW}>
							<Avatar
								name={invite.from.name}
								avatar={invite.from.avatar}
								hue={invite.from.hue}
								size={40}
							/>
							<span className="min-w-0 flex-[1_0_calc(100%-52px)] sm:basis-36 wrap-anywhere font-bold text-[var(--club-text)]">
								{fmt(copy.from, {
									name: invite.from.name,
									game: recentGameName(
										messages,
										invite.gameType,
										invite.variant ?? null,
									),
								})}
							</span>
							<button
								type="button"
								onClick={() => {
									setHidden((current) => new Set(current).add(invite.inviteId));
									void run(() =>
										dismiss({ inviteId: invite.inviteId }).catch((caught) => {
											setHidden((current) => {
												const next = new Set(current);
												next.delete(invite.inviteId);
												return next;
											});
											throw caught;
										}),
									);
								}}
								className={SECONDARY}
							>
								{copy.dismiss}
							</button>
							<a
								href={buildInviteUrl("", { code: invite.joinCode })}
								className={PRIMARY}
							>
								{copy.join}
							</a>
						</li>
					))}
			</ul>
		</div>
	);
}
