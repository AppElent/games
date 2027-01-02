/**
 * Adding a friend: your own code, its link as a QR code for a phone to scan
 * and to share, and a field for theirs.
 * The code is made the first time anyone asks for it. A wrong code says so
 * and counts toward the hourly limit, which the server enforces.
 */
import {
	editFriendCode,
	formatFriendCode,
	friendLinkPath,
	isFriendCode,
	namedFriendLinkOf,
	normalizeFriendCode,
	refusesFriendCodeEdit,
} from "@arcadeclub/core/friends";
import { useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { Check, Copy, Share2 } from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useErrorMessage } from "#/lib/games/errors";
import { useAccountName } from "#/lib/games/use-host-session";
import { fmt, useMessages } from "#/lib/i18n";
import { canShareLinks, shareLink } from "#/lib/share-link";
import { copyToClipboard } from "#/lib/use-copy-feedback";
import { api } from "../../../convex/_generated/api";
import { ErrorNotice } from "../beat-the-clock/ClockBits";
import { Sheet } from "./Sheet";

/**
 * The account's friend code, made on first use, and a way to share its link:
 * the share sheet where the browser has one, else the clipboard. The link
 * carries the account's player id, so whoever opens it sees who sent it.
 */
export function useFriendLink(
	knownCode: string | null,
	knownPlayer: string | null,
) {
	const copy = useMessages().profile.friends;
	const ensureLink = useMutation(api.friends.ensureFriendLink);
	const displayName = useAccountName() ?? "";
	const [own, setOwn] = useState(
		knownCode && knownPlayer
			? { code: knownCode, playerId: knownPlayer }
			: null,
	);
	const [status, setStatus] = useState("");
	useEffect(() => {
		if (knownCode && knownPlayer)
			setOwn({ code: knownCode, playerId: knownPlayer });
	}, [knownCode, knownPlayer]);
	const getOwn = useCallback(async () => {
		if (own) return own;
		const made = await ensureLink({ displayName });
		setOwn(made);
		return made;
	}, [own, ensureLink, displayName]);
	const urlOf = (link: { code: string; playerId: string }) =>
		`${window.location.origin}${friendLinkPath(link.code, link.playerId)}`;
	return {
		code: own?.code ?? null,
		getOwn,
		url: own ? urlOf(own) : null,
		status,
		share: async () => {
			setStatus("");
			try {
				// A link already known keeps the tap's gesture for the share sheet.
				const link = urlOf(await getOwn());
				const shared = canShareLinks()
					? await shareLink(link, fmt(copy.sheet.shareText, { url: link }))
					: "unavailable";
				if (shared !== "unavailable") return;
				setStatus(
					(await copyToClipboard(link)) ? copy.linkCopied : copy.failed,
				);
			} catch {
				setStatus(copy.failed);
			}
		},
	};
}

/**
 * The friend link as a QR code: dark modules on white with a quiet zone in
 * either theme, since inverted codes fail on many phone cameras.
 */
function FriendQr({ url }: { url: string }) {
	const copy = useMessages().profile.friends.sheet;
	const [src, setSrc] = useState("");
	useEffect(() => {
		let active = true;
		// SVG needs no canvas, so it renders in every browser and in tests.
		void QRCode.toString(url, {
			type: "svg",
			margin: 2,
			errorCorrectionLevel: "M",
			color: { dark: "#000000", light: "#ffffff" },
		})
			.then((svg) => {
				if (active)
					setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
			})
			// Without the picture the code and link above still work.
			.catch(() => {});
		return () => {
			active = false;
		};
	}, [url]);
	return (
		<figure className="mt-4 flex flex-col items-center gap-2">
			<div className="h-44 w-44 overflow-hidden rounded-xl bg-white">
				{src ? (
					<img src={src} alt={copy.qrAlt} className="h-full w-full" />
				) : null}
			</div>
			<figcaption className="text-sm text-[var(--club-muted)]">
				{copy.qrHint}
			</figcaption>
		</figure>
	);
}

type Selection = readonly [start: number, end: number];

/**
 * Puts a refused edit back: the field's value as it was, with the caret or
 * selection where it was before the edit (`before`, from `beforeinput`).
 * React would restore the value itself, but that moves the caret to the
 * end, so a following Backspace deletes the last character. Without
 * `before`, the caret goes where the edit started: what follows the caret
 * now is what followed it then.
 */
function keepRefusedEdit(
	input: HTMLInputElement,
	old: string,
	before: Selection | null,
) {
	const edited = input.value;
	const caret = input.selectionEnd ?? edited.length;
	const at = Math.max(0, old.length - (edited.length - caret));
	const [start, end] = before ?? [at, at];
	input.value = old;
	input.setSelectionRange(
		Math.min(start, old.length),
		Math.min(end, old.length),
	);
}

/**
 * The code field's selection just before each edit, which `onChange` no
 * longer has. React's `onBeforeInput` is not the native event, so this
 * listens itself.
 */
function useSelectionBeforeInput() {
	const before = useRef<Selection | null>(null);
	const attach = useCallback((input: HTMLInputElement | null) => {
		if (!input) return;
		const record = () => {
			const start = input.selectionStart;
			before.current =
				start === null ? null : [start, input.selectionEnd ?? start];
		};
		input.addEventListener("beforeinput", record);
		return () => input.removeEventListener("beforeinput", record);
	}, []);
	return { attach, before };
}

export function AddFriendDialog({
	code: knownCode,
	playerId: knownPlayer,
	onClose,
}: {
	code: string | null;
	playerId: string | null;
	onClose: () => void;
}) {
	const copy = useMessages().profile.friends;
	const errorMessage = useErrorMessage();
	const id = useId();
	const close = useRef<HTMLButtonElement>(null);
	const link = useFriendLink(knownCode, knownPlayer);
	const sendRequest = useMutation(api.friends.sendRequest);
	const displayName = useAccountName() ?? "";
	const [theirs, setTheirs] = useState("");
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState("");
	const [error, setError] = useState("");
	const [copied, setCopied] = useState(false);
	const selection = useSelectionBeforeInput();
	const navigate = useNavigate();
	const { code, url, getOwn } = link;

	useEffect(() => {
		if (!code) void getOwn().catch(() => setError(copy.failed));
	}, [code, getOwn, copy.failed]);

	async function send() {
		setResult("");
		setError("");
		if (!isFriendCode(theirs)) {
			setError(copy.sheet.invalid);
			return;
		}
		setBusy(true);
		try {
			const normalized = normalizeFriendCode(theirs);
			const outcome = await sendRequest({ code: normalized, displayName });
			if (outcome === "unknown") setError(copy.sheet.unknown);
			else if (outcome === "own") setError(copy.sheet.own);
			else if (outcome === "full") setError(copy.sheet.full);
			else {
				setResult(
					outcome === "friends"
						? copy.sheet.nowFriends
						: fmt(copy.sheet.sent, { code: formatFriendCode(normalized) }),
				);
				setTheirs("");
			}
		} catch (caught) {
			setError(errorMessage(caught, copy.failed));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Sheet labelledBy={`${id}-title`} onClose={onClose} initialFocus={close}>
			<div className="flex items-center justify-between gap-3">
				<h2
					id={`${id}-title`}
					className="club-title text-lg font-bold text-[var(--club-text)]"
				>
					{copy.sheet.title}
				</h2>
				<button
					ref={close}
					type="button"
					onClick={onClose}
					className="min-h-11 rounded-full px-3 font-bold text-[var(--club-muted)] hover:text-[var(--club-text)]"
				>
					{copy.sheet.close}
				</button>
			</div>

			<section className="mt-4 rounded-2xl border border-[var(--club-line)] p-4 text-center">
				<h3 className="club-panel-heading">{copy.sheet.yourCode}</h3>
				<p className="club-title mt-2 text-4xl font-bold tracking-widest text-[var(--club-text)] tabular-nums">
					{code ? formatFriendCode(code) : "··· ···"}
				</p>
				{url ? <FriendQr url={url} /> : null}
				<div className="mt-4 flex justify-center gap-2">
					<button
						type="button"
						disabled={!url}
						onClick={() => void link.share()}
						className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--club-cyan)] px-4 text-sm font-extrabold text-[var(--club-on-accent)] disabled:opacity-45"
					>
						<Share2 className="h-4 w-4" aria-hidden="true" />
						{copy.sheet.share}
					</button>
					<button
						type="button"
						disabled={!url}
						onClick={async () => {
							if (!url) return;
							setCopied(await copyToClipboard(url));
						}}
						className="club-btn-outline inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold text-[var(--club-text)] disabled:opacity-45"
					>
						{copied ? (
							<Check className="h-4 w-4" aria-hidden="true" />
						) : (
							<Copy className="h-4 w-4" aria-hidden="true" />
						)}
						{copied ? copy.sheet.copied : copy.sheet.copy}
					</button>
				</div>
				<p role="status" className="mt-2 text-sm text-[var(--club-muted)]">
					{link.status}
				</p>
			</section>

			<form
				className="mt-4 space-y-3"
				onSubmit={(event) => {
					event.preventDefault();
					void send();
				}}
			>
				<label htmlFor={`${id}-code`} className="club-panel-heading block">
					{copy.sheet.theirCode}
				</label>
				<input
					ref={selection.attach}
					id={`${id}-code`}
					value={formatFriendCode(theirs)}
					onChange={(event) => {
						const typed = event.target.value;
						// A pasted link that names its sharer opens the page that
						// shows who it is, and sends only once the player confirms.
						const named = namedFriendLinkOf(typed);
						if (named) {
							onClose();
							void navigate({ to: "/friend", search: named });
							return;
						}
						const before = selection.before.current;
						selection.before.current = null;
						if (refusesFriendCodeEdit(typed))
							keepRefusedEdit(
								event.currentTarget,
								formatFriendCode(theirs),
								before,
							);
						else setTheirs(editFriendCode(theirs, typed));
					}}
					placeholder={copy.sheet.codePlaceholder}
					autoComplete="off"
					autoCapitalize="characters"
					spellCheck={false}
					className="club-field min-h-12 w-full rounded-xl px-4 text-center text-2xl font-bold tracking-widest uppercase"
				/>
				<ErrorNotice message={error} />
				<p
					role="status"
					className="text-sm font-semibold text-[var(--club-green)]"
				>
					{result}
				</p>
				<button
					type="submit"
					disabled={busy}
					className="min-h-12 w-full rounded-full bg-[var(--club-cyan)] font-extrabold text-[var(--club-on-accent)] disabled:opacity-45"
				>
					{busy ? copy.sheet.sending : copy.sheet.send}
				</button>
			</form>
		</Sheet>
	);
}
