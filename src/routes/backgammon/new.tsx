import {
	COMPUTER_COLOR,
	newLocalMatch,
} from "@arcadeclub/core/backgammon-local";
import { BOT_STRENGTHS, type BotStrength } from "@arcadeclub/core/bot-strength";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { useState } from "react";
import { BackgammonRulesSheet } from "#/components/backgammon/BackgammonRulesSheet";
import { FullscreenGamePage } from "#/components/games/FullscreenGamePage";
import { HostGate } from "#/components/games/HostGate";
import { saveLocalBackgammonGame } from "#/lib/games/backgammon-local";
import { useHostSession } from "#/lib/games/use-host-session";
import { useMessages } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";

export const Route = createFileRoute("/backgammon/new")({
	component: BackgammonNewPage,
	staticData: { fullscreen: true },
});

function BackgammonNewPage() {
	const messages = useMessages();
	const backgammon = messages.games.backgammon;
	const create = useMutation(api.backgammon.create);
	const { busy, error, host } = useHostSession("backgammon");
	const navigate = useNavigate();
	const [strength, setStrength] = useState<BotStrength>("normal");
	const [rulesOpen, setRulesOpen] = useState(false);

	function playComputer() {
		saveLocalBackgammonGame(
			newLocalMatch(Date.now(), undefined, {
				color: COMPUTER_COLOR,
				strength,
			}),
			"computer",
		);
		void navigate({ to: "/backgammon/computer" });
	}

	return (
		<FullscreenGamePage
			title={messages.catalog.backgammon.title}
			kicker={messages.catalog.backgammon.title}
			heading={backgammon.newGame.heading}
		>
			{error ? <p className="mb-4 club-error">{error}</p> : null}
			<button
				type="button"
				onClick={() => setRulesOpen(true)}
				className="mb-4 rounded-md club-btn-outline bg-white/10 px-4 py-2 text-sm font-bold text-white"
			>
				{backgammon.rules.button}
			</button>
			<div className="grid max-w-5xl gap-4 md:grid-cols-3">
				<div className="club-panel flex flex-col rounded-lg p-6">
					<h2 className="club-title text-2xl font-bold text-white">
						{backgammon.newGame.localMatchHeading}
					</h2>
					<p className="mt-2 flex-1 text-sm text-slate-300">
						{backgammon.newGame.localMatchDescription}
					</p>
					<Link
						to="/backgammon/local"
						className="mt-5 rounded-md bg-white px-5 py-3 text-center font-bold text-slate-950"
					>
						{backgammon.newGame.playOnDevice}
					</Link>
				</div>
				<div className="club-panel flex flex-col rounded-lg p-6">
					<h2 className="club-title text-2xl font-bold text-white">
						{backgammon.computer.heading}
					</h2>
					<p className="mt-2 flex-1 text-sm text-slate-300">
						{backgammon.computer.description}
					</p>
					<fieldset className="mt-4">
						<legend className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-300">
							{messages.common.botStrength.label}
						</legend>
						<div className="grid grid-cols-3 gap-2 md:grid-cols-1">
							{BOT_STRENGTHS.map((level) => (
								<label
									key={level}
									className={`flex min-h-11 cursor-pointer items-center justify-center whitespace-nowrap rounded-md border px-2 text-sm font-bold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white ${
										strength === level
											? "border-white bg-white text-slate-950"
											: "border-white/30 bg-white/5 text-white"
									}`}
								>
									<input
										type="radio"
										name="backgammon-strength"
										value={level}
										checked={strength === level}
										onChange={() => setStrength(level)}
										className="sr-only"
									/>
									{messages.common.botStrength[level]}
								</label>
							))}
						</div>
					</fieldset>
					<button
						type="button"
						onClick={playComputer}
						className="mt-5 rounded-md bg-white px-5 py-3 text-center font-bold text-slate-950"
					>
						{backgammon.computer.play}
					</button>
				</div>
				<HostGate>
					<div className="club-panel flex flex-col rounded-lg p-6">
						<h2 className="club-title text-2xl font-bold text-white">
							{backgammon.newGame.onlineChallengeHeading}
						</h2>
						<p className="mt-2 flex-1 text-sm text-slate-300">
							{backgammon.newGame.onlineChallengeDescription}
						</p>
						<button
							type="button"
							disabled={busy}
							className="mt-5 rounded-md club-btn-outline bg-white/10 px-5 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
							onClick={() =>
								host(
									({ displayName, guestId }) =>
										create({
											title: messages.catalog.backgammon.title,
											displayName,
											guestId,
										}),
									backgammon.newGame.createChallengeError,
								)
							}
						>
							{busy
								? backgammon.newGame.creatingChallenge
								: backgammon.newGame.createChallengeLink}
						</button>
					</div>
				</HostGate>
			</div>
			<BackgammonRulesSheet
				open={rulesOpen}
				onClose={() => setRulesOpen(false)}
			/>
		</FullscreenGamePage>
	);
}
