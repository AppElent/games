import {
	applyBackgammonPlan,
	BACKGAMMON_COLORS,
	type BackgammonMovePlan,
	canEndBackgammonTurn,
	shouldAutoEndTurn,
	toTurnState,
} from "@arcadeclub/core/backgammon";
import {
	backgammonOutcome,
	canOfferDouble,
	withCubeClient,
} from "@arcadeclub/core/backgammon-cube";
import {
	DEFAULT_ONLINE_OPTIONS,
	ONLINE_OPTION_KEYS,
} from "@arcadeclub/core/backgammon-local";
import { cubeResultMessage } from "@arcadeclub/core/backgammon-messages";
import { opponent } from "@arcadeclub/core/duel";
import { backgammonScore } from "@arcadeclub/core/game-result";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import {
	BackgammonBoard,
	type BackgammonBoardCube,
	type BackgammonBoardOptions,
	type BackgammonOptionKey,
} from "#/components/backgammon/BackgammonBoard";
import { BackgammonRulesSheet } from "#/components/backgammon/BackgammonRulesSheet";
import { BackgammonStage } from "#/components/backgammon/BackgammonStage";
import { FullscreenGameShell } from "#/components/games/FullscreenGameShell";
import { GameEndScreen } from "#/components/games/GameEndScreen";
import {
	GameInfoOverlay,
	MatchOverlay,
} from "#/components/games/match/GameInfoOverlay";
import { MatchHud } from "#/components/games/match/MatchStage";
import { MatchWaitingScreen } from "#/components/games/match/MatchWaitingScreen";
import {
	SeatCard,
	SeatCards,
	SeatName,
} from "#/components/games/match/SeatCard";
import { useDuel } from "#/components/games/match/useDuel";
import { getGameRoute } from "#/lib/games/catalog";
import { fmt, useI18n } from "#/lib/i18n";
import { api } from "../../../convex/_generated/api";
import { BackgammonMoveLog } from "./BackgammonMoveLog";
import { colorLabel } from "./color-label";

type Bundle = NonNullable<FunctionReturnType<typeof api.backgammon.getBundle>>;

export function BackgammonMatch({
	bundle,
	shareUrl,
}: {
	bundle: Bundle;
	shareUrl: string;
}) {
	const { locale, messages } = useI18n();
	const backgammon = messages.games.backgammon;
	const rollDice = withCubeClient(useMutation(api.backgammon.rollDice));
	const offerDouble = withCubeClient(useMutation(api.backgammon.offerDouble));
	const answerDouble = withCubeClient(useMutation(api.backgammon.answerDouble));
	const applyMove = withCubeClient(useMutation(api.backgammon.applyMove));
	const endTurn = withCubeClient(useMutation(api.backgammon.endTurn));
	const rematch = withCubeClient(useMutation(api.backgammon.rematch));
	const {
		participantId,
		seat,
		localColor,
		opponentJoined,
		finished,
		myTurn,
		occupant,
		isActive,
		seatAction,
		error,
		run,
	} = useDuel(bundle, BACKGAMMON_COLORS);
	const [cubeBusy, setCubeBusy] = useState(false);
	const [showInfo, setShowInfo] = useState(false);
	const [rulesOpen, setRulesOpen] = useState(false);
	const [options, setOptions] = useState<BackgammonBoardOptions>(
		DEFAULT_ONLINE_OPTIONS,
	);

	const white = occupant("white");
	const black = occupant("black");
	const winner = bundle.participants.find(
		(participant) => participant._id === bundle.state?.winnerParticipantId,
	);
	const turnState = bundle.state ? toTurnState(bundle.state) : null;
	const cube = bundle.state?.cube;
	const outcome = turnState && cube ? backgammonOutcome(turnState, cube) : null;
	const pending = cube?.offeredBy;
	const names = {
		white: white?.displayName ?? colorLabel(backgammon.localPlay, "white"),
		black: black?.displayName ?? colorLabel(backgammon.localPlay, "black"),
	};
	const resultText = outcome
		? cubeResultMessage(locale, backgammon.cube, outcome, names)
		: null;

	function cubeStatus() {
		if (!cube || !pending) return undefined;
		const value = cube.value * 2;
		const responder = opponent(BACKGAMMON_COLORS, pending);
		if (localColor === pending) {
			return fmt(backgammon.cube.youOffered, { value, name: names[responder] });
		}
		if (localColor === responder) {
			return fmt(backgammon.cube.offeredToYou, { value, name: names[pending] });
		}
		return fmt(backgammon.cube.offered, {
			color: names[pending],
			value,
			other: names[responder],
		});
	}

	/** One cube call at a time, so a slow Take cannot be followed by a Pass. */
	async function cubeCall(call: () => unknown) {
		if (cubeBusy) return;
		setCubeBusy(true);
		try {
			await call();
		} finally {
			setCubeBusy(false);
		}
	}

	function answer(take: boolean) {
		const offeredAt = cube?.offeredAt;
		if (!seat || offeredAt === undefined) return Promise.resolve(false);
		return cubeCall(() =>
			run(
				() => answerDouble({ ...seat, take, offeredAt }),
				backgammon.cube.answerError,
			),
		);
	}

	function handlePlan(plan: BackgammonMovePlan) {
		if (!seat || !turnState) {
			return Promise.resolve(false);
		}
		return run(async () => {
			for (const step of plan.steps) {
				await applyMove({ ...seat, from: step.from, to: step.to });
			}
			const after = applyBackgammonPlan(turnState, plan);
			if (shouldAutoEndTurn(after, options.autoSwitchTurn)) {
				await endTurn(seat);
			}
		}, backgammon.waitingRoom.moveError);
	}

	function handleToggleOption(key: BackgammonOptionKey) {
		setOptions((current) => ({ ...current, [key]: !current[key] }));
	}

	const seatCards = (
		<SeatCards>
			<SeatCard
				label={backgammon.waitingRoom.seatWhite}
				active={isActive("white")}
			>
				<SeatName name={white?.displayName ?? messages.common.session.host} />
				<SeatCounts
					counts={
						bundle.state
							? fmt(backgammon.waitingRoom.seatCounts, {
									bar: bundle.state.bar.white,
									off: bundle.state.off.white,
								})
							: undefined
					}
				/>
			</SeatCard>
			<SeatCard
				label={backgammon.waitingRoom.seatBlack}
				active={isActive("black")}
				open={!black}
			>
				<SeatName name={black?.displayName ?? messages.common.match.openSeat} />
				<SeatCounts
					counts={
						bundle.state
							? fmt(backgammon.waitingRoom.seatCounts, {
									bar: bundle.state.bar.black,
									off: bundle.state.off.black,
								})
							: undefined
					}
				/>
			</SeatCard>
		</SeatCards>
	);

	if (!turnState || !opponentJoined) {
		return (
			<MatchWaitingScreen
				title={bundle.session.title}
				gameTitle={messages.catalog.backgammon.title}
				status={backgammon.waitingRoom.shareToClaimBlackSeat}
				seats={seatCards}
				error={error}
				shareUrl={shareUrl}
				participants={bundle.participants}
			/>
		);
	}

	const boardCube: BackgammonBoardCube | undefined = cube && {
		value: cube.value,
		owner: cube.owner,
		offeredBy: cube.offeredBy,
		busy: cubeBusy,
		onDouble:
			myTurn &&
			localColor &&
			canOfferDouble(
				turnState,
				cube,
				localColor,
				bundle.state?.phase === "active",
			)
				? () => {
						const offer = seatAction(offerDouble, backgammon.cube.doubleError);
						return offer && cubeCall(offer);
					}
				: undefined,
		onTake:
			pending && localColor && localColor !== pending
				? () => answer(true)
				: undefined,
		onPass:
			pending && localColor && localColor !== pending
				? () => answer(false)
				: undefined,
	};

	return (
		<FullscreenGameShell
			title={bundle.session.title}
			hud={
				<MatchHud onInfo={() => setShowInfo((open) => !open)}>
					{error ? (
						<span className="max-w-[50vw] truncate rounded-xl bg-orange-950/70 px-3 py-2 text-xs text-orange-200 backdrop-blur">
							{error}
						</span>
					) : null}
				</MatchHud>
			}
		>
			<BackgammonStage
				cube={boardCube}
				board={
					<BackgammonBoard
						state={turnState}
						finished={finished}
						interactive={myTurn && !pending}
						canRoll={
							myTurn && !pending && !cubeBusy && turnState.dice.length === 0
						}
						canEndTurn={myTurn && !pending && canEndBackgammonTurn(turnState)}
						options={options}
						optionKeys={ONLINE_OPTION_KEYS}
						onToggleOption={handleToggleOption}
						cube={boardCube}
						onPlan={handlePlan}
						onRoll={seatAction(rollDice, backgammon.waitingRoom.rollError)}
						onEndTurn={seatAction(endTurn, backgammon.waitingRoom.endTurnError)}
						statusOverride={
							finished && resultText
								? resultText
								: (cubeStatus() ??
									(finished
										? fmt(backgammon.waitingRoom.finishedStatus, {
												name:
													winner?.displayName ??
													backgammon.waitingRoom.winnerFallback,
											})
										: myTurn
											? undefined
											: fmt(backgammon.waitingRoom.waitingForPlayerToPlay, {
													name:
														(bundle.state?.activeColor === "white"
															? white
															: black
														)?.displayName ??
														colorLabel(backgammon.board, turnState.activeColor),
												})))
						}
					/>
				}
			>
				<div className="flex justify-center px-3 pb-2">
					<button
						type="button"
						onClick={() => setRulesOpen(true)}
						className="min-h-11 rounded-xl club-btn-outline bg-slate-900/70 px-4 text-sm font-bold text-white"
					>
						{backgammon.rules.button}
					</button>
				</div>
			</BackgammonStage>
			<BackgammonRulesSheet
				open={rulesOpen}
				onClose={() => setRulesOpen(false)}
			/>
			{finished && !showInfo ? (
				<MatchOverlay>
					<div className="mx-auto max-w-md">
						<GameEndScreen
							heading={fmt(backgammon.waitingRoom.winsTheMatch, {
								name:
									winner?.displayName ?? backgammon.waitingRoom.someoneFallback,
							})}
							result={{
								game: "backgammon",
								finalScore: bundle.state
									? backgammonScore(messages, bundle.state.off)
									: undefined,
								title: fmt(backgammon.waitingRoom.winsTheMatch, {
									name:
										winner?.displayName ??
										backgammon.waitingRoom.someoneFallback,
								}),
								winners: winner
									? [
											{
												name: winner.displayName,
												avatar: winner.avatar,
												hue: winner.hue,
											},
										]
									: [],
								celebrate: Boolean(
									winner && bundle.state?.winnerParticipantId === participantId,
								),
							}}
							subtitle={
								resultText ??
								(localColor
									? winner &&
										bundle.state?.winnerParticipantId === participantId
										? backgammon.waitingRoom.subtitleWon
										: backgammon.waitingRoom.subtitleLost
									: undefined)
							}
							onRematch={
								localColor
									? seatAction(rematch, messages.common.match.rematchError)
									: undefined
							}
							newGameRoute={getGameRoute("backgammon")}
						/>
					</div>
				</MatchOverlay>
			) : null}
			{showInfo ? (
				<GameInfoOverlay
					status={
						finished
							? fmt(backgammon.waitingRoom.winsTheMatch, {
									name:
										winner?.displayName ??
										backgammon.waitingRoom.someoneFallback,
								})
							: localColor
								? fmt(backgammon.waitingRoom.youArePlaying, {
										color: colorLabel(backgammon.board, localColor),
									})
								: backgammon.waitingRoom.bothSeatsClaimed
					}
					seats={seatCards}
					shareUrl={shareUrl}
					participants={bundle.participants}
					extra={<BackgammonMoveLog moves={bundle.moves} />}
					onClose={() => setShowInfo(false)}
				/>
			) : null}
		</FullscreenGameShell>
	);
}

/** How many of a side's checkers sit on the bar and are borne off. */
function SeatCounts({ counts }: { counts?: string }) {
	return counts ? (
		<p className="mt-2 text-xs text-slate-400">{counts}</p>
	) : null;
}
