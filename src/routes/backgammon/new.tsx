import {
	COMPUTER_COLOR,
	isLocalMatchInProgress,
	newLocalMatch,
} from "@arcadeclub/core/backgammon-local";
import { BOT_STRENGTHS, type BotStrength } from "@arcadeclub/core/bot-strength";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { BackgammonRulesSheet } from "#/components/backgammon/BackgammonRulesSheet";
import { FullscreenGamePage } from "#/components/games/FullscreenGamePage";
import { HostGate } from "#/components/games/HostGate";
import {
	loadLocalBackgammonGame,
	saveLocalBackgammonGame,
} from "#/lib/games/backgammon-local";
import { useHostSession } from "#/lib/games/use-host-session";
import { useMessages } from "#/lib/i18n";
import { pageHead } from "#/lib/page-title";
import { api } from "../../../convex/_generated/api";

export const Route = createFileRoute("/backgammon/new")({
	component: BackgammonNewPage,
	staticData: { fullscreen: true },
	head: ({ matches }) => pageHead(matches, (m) => m.catalog.backgammon.title),
});

function BackgammonNewPage() {
	const messages = useMessages();
	const backgammon = messages.games.backgammon;
	const create = useMutation(api.backgammon.create);
	const { busy, error, host } = useHostSession("backgammon");
	const navigate = useNavigate();
	const [strength, setStrength] = useState<BotStrength>("normal");
	const [doublingCube, setDoublingCube] = useState(false);
	const [rulesOpen, setRulesOpen] = useState(false);
	const [computerInProgress, setComputerInProgress] = useState(false);
	const confirmDialog = useRef<HTMLDialogElement>(null);

	// The save lives in this browser, so it is read after the first render.
	useEffect(() => {
		const saved = loadLocalBackgammonGame("computer");
		setComputerInProgress(Boolean(saved && isLocalMatchInProgress(saved)));
	}, []);

	function playComputer() {
		if (computerInProgress) {
			confirmDialog.current?.showModal();
			return;
		}
		startComputer();
	}

	function startComputer() {
		confirmDialog.current?.close();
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
					{computerInProgress ? (
						<Link
							to="/backgammon/computer"
							className="mt-5 rounded-md bg-white px-5 py-3 text-center font-bold text-slate-950"
						>
							{backgammon.newGame.continueLocal}
						</Link>
					) : null}
					<button
						type="button"
						onClick={playComputer}
						className={`rounded-md px-5 py-3 text-center font-bold ${
							computerInProgress
								? "mt-3 club-btn-outline bg-white/10 text-white"
								: "mt-5 bg-white text-slate-950"
						}`}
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
						<label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold text-white">
							<input
								type="checkbox"
								checked={doublingCube}
								onChange={(event) => setDoublingCube(event.target.checked)}
								className="size-5 accent-[var(--club-orange)]"
								data-testid="bg-challenge-cube"
							/>
							{backgammon.cube.challengeOption}
						</label>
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
											doublingCube,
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
			<dialog
				ref={confirmDialog}
				aria-labelledby="backgammon-replace-title"
				aria-describedby="backgammon-replace-body"
				className="club-panel m-auto w-[calc(100%-2rem)] max-w-md rounded-lg p-6 text-[var(--club-text)] backdrop:bg-black/60"
			>
				<h2 id="backgammon-replace-title" className="mb-2 text-lg font-bold">
					{backgammon.newGame.confirmNewTitle}
				</h2>
				<p
					id="backgammon-replace-body"
					className="mb-4 text-sm text-[var(--club-muted)]"
				>
					{backgammon.newGame.confirmNewBody}
				</p>
				<div className="flex flex-wrap justify-end gap-2">
					<button
						type="button"
						onClick={() => confirmDialog.current?.close()}
						className="min-h-11 rounded-md px-4 py-2 font-bold text-[var(--club-muted)]"
					>
						{messages.common.actions.cancel}
					</button>
					<button
						type="button"
						onClick={startComputer}
						className="min-h-11 rounded-md club-btn-outline px-4 py-2 font-bold text-[var(--club-orange)]"
					>
						{messages.common.endScreen.newGame}
					</button>
				</div>
			</dialog>
		</FullscreenGamePage>
	);
}
