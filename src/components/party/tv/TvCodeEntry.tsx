import { fmt } from "@arcadeclub/core/i18n/format";
import { siteHost } from "@arcadeclub/core/reactions";
import {
	formatJoinCode,
	JOIN_CODE_LENGTH,
	normalizeJoinCode,
} from "@arcadeclub/core/sessions";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { AlertCircle } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useMessages } from "#/lib/i18n";
import { useSiteOrigin } from "#/lib/site-origin";
import { api } from "../../../../convex/_generated/api";
import "../party.css";
import { TvHeader } from "./TvParts";

/**
 * /tv: type a room code with the keyboard (or the TV's own); at six
 * characters it looks the room up and opens its screen. A wrong code stays in
 * the slots so one character can be fixed.
 */
export function TvCodeEntry() {
	const copy = useMessages().party.tv;
	const site = siteHost(useSiteOrigin());
	const navigate = useNavigate();
	const id = useId();
	const input = useRef<HTMLInputElement>(null);
	const [code, setCode] = useState("");
	const complete = code.length === JOIN_CODE_LENGTH;
	const found = useQuery(
		api.sessions.screenByCode,
		complete ? { joinCode: code } : "skip",
	);
	const wrong = complete && found === null;
	const connecting = complete && found !== null;

	useEffect(() => {
		if (complete && found) {
			void navigate({ to: "/room/$code/screen", params: { code } });
		}
	}, [complete, found, code, navigate]);

	useEffect(() => {
		if (wrong) input.current?.focus();
	}, [wrong]);

	const chars = code.split("");
	const current = Math.min(code.length, JOIN_CODE_LENGTH - 1);

	return (
		<main className="tv-screen">
			<TvHeader />
			<div className="flex flex-1 flex-col items-center justify-center gap-[calc(var(--tv-u)*1.1)] text-center">
				<h1 className="tv-display">{copy.title}</h1>
				{wrong || connecting ? null : (
					<p className="tv-body tv-muted">{copy.prompt}</p>
				)}
				<div className="tv-slots" style={{ opacity: connecting ? 0.6 : 1 }}>
					{Array.from({ length: JOIN_CODE_LENGTH }, (_, index) => (
						<span
							// biome-ignore lint/suspicious/noArrayIndexKey: the six slots never reorder
							key={index}
							aria-hidden="true"
							className="tv-slot"
							style={
								index === 3
									? { marginLeft: "calc(var(--tv-u) * 0.75)" }
									: undefined
							}
							data-current={!connecting && index === current}
							data-error={wrong}
						>
							{chars[index] ??
								(index === current && !connecting ? (
									<span className="tv-slot-caret" />
								) : null)}
						</span>
					))}
					<input
						ref={input}
						// A TV is across the room: the field is the page's one job.
						// biome-ignore lint/a11y/noAutofocus: the page exists to take this code
						autoFocus
						aria-label={copy.codeLabel}
						aria-invalid={wrong}
						aria-describedby={wrong ? `${id}-wrong` : undefined}
						autoComplete="off"
						autoCapitalize="characters"
						spellCheck={false}
						value={code}
						onChange={(event) =>
							setCode(
								normalizeJoinCode(event.target.value).slice(
									0,
									JOIN_CODE_LENGTH,
								),
							)
						}
					/>
				</div>
				{wrong ? (
					<div className="tv-notice tv-body" id={`${id}-wrong`}>
						<AlertCircle
							aria-hidden="true"
							className="shrink-0 text-[var(--club-danger)]"
							style={{
								width: "calc(var(--tv-u) * 1.1)",
								height: "calc(var(--tv-u) * 1.1)",
							}}
						/>
						<span>{fmt(copy.wrongCode, { code: formatJoinCode(code) })}</span>
					</div>
				) : connecting ? (
					<p
						className="tv-body flex items-center gap-[calc(var(--tv-u)*0.5)]"
						role="status"
					>
						<span className="tv-spinner text-[var(--club-cyan)]" />
						{fmt(copy.connecting, { code: formatJoinCode(code) })}
					</p>
				) : (
					<p className="tv-caption tv-muted">{fmt(copy.noRoomYet, { site })}</p>
				)}
				<p role="alert" className="sr-only">
					{wrong ? copy.noRoom : ""}
				</p>
			</div>
		</main>
	);
}
