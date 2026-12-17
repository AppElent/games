/**
 * One dice game's front door: who to play, how many opponents, which house
 * rules. Playing the computer needs no account; hosting friends does.
 */
import {
	type BotStrength,
	DEFAULT_BOT_STRENGTH,
	withBotStrength,
} from "@arcadeclub/core/bot-strength";
import {
	DICE_BOT_STRENGTH_GAMES,
	type DiceGameId,
	getDiceGame,
	isDiceGameId,
} from "@arcadeclub/core/dice/engine";
import { gameErrorMessage } from "@arcadeclub/core/errors";
import { initialHouseRules, setHouseRule } from "@arcadeclub/core/table-engine";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { haptics } from "../../../feedback/haptics";
import { playerCount, plural, useI18n } from "../../../i18n";
import { Button } from "../../../ui/button";
import { ChoiceList } from "../../../ui/choice-list";
import { Notice } from "../../../ui/notice";
import { onlineSessionHref } from "../../play/app-games";
import { GameScreen } from "../../play/game-header";
import { OnlineScreenFrame } from "../../sessions/components/online-screen-frame";
import { HostGate } from "../../sessions/host/host-gate";
import { useHostSession } from "../../sessions/host/use-host-session";
import {
	HouseRuleSwitches,
	OpponentStepper,
	SetupSection,
	StrengthField,
} from "../../table/setup-fields";
import { DiceRulesSheet } from "../rules/dice-rules-sheet";

export function DiceSetupScreen({ gameId }: { gameId: string }) {
	const router = useRouter();
	const { t } = useI18n();
	const dice = t.games.dice;
	if (!isDiceGameId(gameId)) {
		return (
			<OnlineScreenFrame
				title={t.catalog["dice-games"].title}
				blocked={dice.session.updateToPlay}
				blockedMessage={dice.session.updateToPlayHint}
				blockedAction={{
					label: dice.session.backToGames,
					onPress: () => router.replace("/dice"),
				}}
			/>
		);
	}
	return <Setup gameId={gameId} />;
}

function Setup({ gameId }: { gameId: DiceGameId }) {
	const router = useRouter();
	const { t, locale } = useI18n();
	const dice = t.games.dice;
	const game = getDiceGame(gameId);
	const text = dice.games[gameId];
	const optionText = text.options as Record<
		string,
		{ label: string; hint: string }
	>;
	const hosting = useHostSession("dice-games");
	const [mode, setMode] = useState<"computer" | "friends">("computer");
	const [opponents, setOpponents] = useState(Math.min(game.players.max - 1, 1));
	const [options, setOptions] = useState<string[]>(() =>
		initialHouseRules(game.options),
	);
	const [rulesOpen, setRulesOpen] = useState(false);
	const openRules = useCallback(() => setRulesOpen(true), []);
	const [strength, setStrength] = useState<BotStrength>(DEFAULT_BOT_STRENGTH);
	const solo = mode === "computer";

	// Only a game whose levels play apart offers the choice.
	const picksStrength =
		solo && opponents > 0 && DICE_BOT_STRENGTH_GAMES.includes(gameId);

	const create = async () => {
		const session = await hosting.host({
			joinMode: solo ? "solo" : "room",
			title: text.name,
			gameId,
			options: picksStrength ? withBotStrength(options, strength) : options,
			bots: solo ? opponents : 0,
			start: solo,
		});
		if (!session) return;
		haptics.moveMade();
		router.replace(onlineSessionHref("dice-games", session.sessionId));
	};

	return (
		<>
			<GameScreen
				onRules={openRules}
				id="dice-games"
				title={text.name}
				detail={text.blurb}
				players={playerCount(t.common.playerCount, game.players)}
			>
				<SetupSection label={dice.setup.modeLabel}>
					<ChoiceList
						choices={[
							{
								value: "computer",
								label: dice.setup.vsComputer,
								detail: dice.setup.vsComputerHint,
							},
							{
								value: "friends",
								label: dice.setup.withFriends,
								detail: dice.setup.withFriendsHint,
							},
						]}
						value={mode}
						onChange={setMode}
						accessibilityLabel={dice.setup.modeLabel}
						testID="dice-mode"
					/>
				</SetupSection>
				{solo ? (
					<SetupSection label={dice.setup.opponentsLabel}>
						<OpponentStepper
							value={opponents}
							min={game.players.min - 1}
							max={game.players.max - 1}
							label={
								opponents === 0
									? dice.setup.solo
									: plural(locale, opponents, dice.setup.opponents)
							}
							fewer={dice.setup.fewerOpponents}
							more={dice.setup.moreOpponents}
							onChange={setOpponents}
							testPrefix="dice"
						/>
					</SetupSection>
				) : null}
				{picksStrength ? (
					<StrengthField
						value={strength}
						onChange={setStrength}
						words={t.common.botStrength}
						testPrefix="dice"
					/>
				) : null}
				<HouseRuleSwitches
					heading={dice.setup.houseRules}
					rules={game.options.map((option) => ({
						id: option.id,
						...optionText[option.id],
					}))}
					chosen={options}
					onChange={(id, on) =>
						setOptions((current) => setHouseRule(game.options, current, id, on))
					}
					testPrefix="dice"
				/>
				<Notice
					message={
						hosting.error
							? gameErrorMessage(t, hosting.error, dice.setup.couldNotCreate)
							: null
					}
				/>
				{!solo && !hosting.isSignedIn ? (
					<HostGate />
				) : (
					<Button
						label={solo ? dice.setup.playNow : dice.setup.openRoom}
						onPress={create}
						busy={hosting.busy}
						disabled={!solo && !hosting.canHost}
						testID="dice-create"
					/>
				)}
				<Button
					variant="plain"
					label={dice.setup.rulesButton}
					onPress={() => setRulesOpen(true)}
					testID="dice-rules"
				/>
			</GameScreen>
			<DiceRulesSheet
				game={game}
				options={options}
				open={rulesOpen}
				onClose={() => setRulesOpen(false)}
			/>
		</>
	);
}
