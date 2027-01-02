/**
 * Party night (APP-1234): the Music Timeline and Beat the Clock landing pages,
 * the /tv code entry and TV screen, Show on TV and reactions. Copy follows the
 * approved studies in designs/party-night/.
 */
export const party = {
	landing: {
		eyebrow: "Party game",
		eyebrowTeams: "Team party game",
		hostRoom: "Host a room",
		signInToHostNow: "Sign in to host right now",
		joinWithCode: "Join with a code",
		howItWorks: "How a game goes",
		howToPlay: "How to play",
		free: "Free, no download",
		freeShort: "Free",
		tvTitle: "Better on a big screen",
		tvHeadingTimeline: "Put the room on your TV",
		tvBodyTimeline:
			"On a TV, laptop or tablet, open {address} and type the room code. The timeline, the scores and everyone's reactions show there.",
		tvHeadingClock: "Everyone sees the clock",
		tvBodyClock:
			"The TV shows the timer, the score and how many words are guessed. Never the words themselves.",
		howTvWorks: "How TV mode works",
		alsoInApp: "Also in the Arcade Club app for iPhone and Android.",
		scanToJoin: "Scan or type the code to join",
		/** Marks the landing's sample TV, so its code is not taken for a real room. */
		sampleTv: "Example",
		hitster: {
			pitch:
				"Hear a song, guess the year, and slot it into your timeline. The first to complete their timeline wins the night: ten cards by default, or as many as the host sets.",
			players: "2–10 players",
			length: "20–40 min",
			steps: {
				one: {
					title: "Open a room",
					body: "The host picks a mode and a music pack, then shares the code. Music plays from the host's phone. Connect it to the TV's speaker so everyone hears it.",
				},
				two: {
					title: "Everyone joins",
					body: "Players scan the code or type it on their own phone. Guests don't need an account.",
				},
				three: {
					title: "Place and reveal",
					body: "On your turn, place the song between the cards you already have. The year flips over and the room reacts.",
				},
			},
		},
		beatTheClock: {
			pitch:
				"One player describes five words, the team shouts guesses, and the other team keeps them honest. Thirty seconds. Go.",
			players: "4–16 players, 2–4 teams",
			length: "30–45 min",
			needs: "Dutch and English words",
			steps: {
				one: {
					title: "Pick teams",
					body: "Everyone joins on their phone and picks a team. The host can shuffle.",
				},
				two: {
					title: "Describe five words",
					body: "The describer and the other team see the words; the guessers don't. Don't say the word, don't spell it, don't point.",
				},
				three: {
					title: "The others referee",
					body: "The other team sees each tick and can flag a word that broke the rules.",
				},
			},
			sampleDescribing: "Sam is describing for the Rockets",
		},
	},
	tv: {
		eyebrow: "TV screen",
		title: "Show a room on this screen",
		prompt: "Type the room code from the host's phone.",
		noRoomYet: "No room yet? Host one in the Arcade Club app or at {site}",
		codeLabel: "Room code",
		wrongCode: "No room with code {code}. Check the code on the host's phone.",
		/** The short form the acceptance names; also the screen reader's alert. */
		noRoom: "No room with that code",
		connecting: "Opening room {code}…",
		joinOnPhone: "Join on your phone",
		scanOrType: "Scan, or type the code in the app's Join tab or at {address}",
		players: "{count} players",
		host: "Host: {name}",
		waitingForHost: "Waiting for {name} to start the game",
		waitingForNewGame: "Waiting for {name} to start a new game",
		reconnecting:
			"Reconnecting to room {code}… The game keeps going on everyone's phone.",
		roomClosed: "This room has closed.",
		backToCode: "Show another room",
		wakeLockOff: "Keep this screen on in the TV's settings: it may dim.",
		hitster: {
			round: "Music Timeline · round {round}",
			turn: "{name}'s turn",
			mysterySong: "Mystery song",
			playingOn: "Playing on {name}'s phone",
			timeline: "{name}'s timeline · {count} of {target} cards",
			teamTimeline: "Team timeline · {count} of {target} cards",
			choosing: "{name} is choosing…",
			lockedIn: "{name} locked in",
			firstTo: "First to {target} cards",
			rightSpot: "{name} got it!",
			rightSpotDetail: "Right spot · +1 card",
			wrongSpot: "Not quite, {name}",
			wrongSpotDetail: "Wrong spot · no card",
			/** Pro and Expert: the spot was right, but the artist, title or year missed. */
			answerMissed: "Right spot, {name}, but the answer missed",
			answerMissedDetail: "Right spot · answer missed · no card",
			/** Who took the card when the active player did not. */
			cardTakenBy: "{name} took the card",
			finalSong: "The last song",
			nextUp: "{name} has {count} of {target} cards. Next: {next}.",
			gameOver: "Music Timeline · game over",
			winner: "{name} wins with {count} cards",
			teamWon: "The team made it!",
			teamLost: "Out of cards this time",
		},
		clock: {
			turn: "Beat the Clock · turn {turn} · first to {target}",
			describes: "{name} describes for the {team}",
			guessed: "{count} of 5 guessed",
			refereeing: "{team} are refereeing",
			lastSeconds: "Last seconds",
			timeUp: "Time's up for the {team}",
			score: "Score",
			getReady: "{name} is up next for the {team}",
			paused: "Paused",
			checking: "{team} are checking the words",
			gameOver: "Beat the Clock · game over",
			winner: "The {team} win with {score}",
			pickingTeams: "Picking teams",
		},
	},
	showOnTv: {
		button: "TV",
		buttonLabel: "Show on TV",
		title: "Show on a TV",
		body: "On a TV, laptop or tablet, open this address and type the code. Everyone sees the game there; nobody needs to sign in.",
		/** The one-line instruction from the acceptance criteria. */
		instruction: "Go to {address} and enter {code}",
		address: "Address",
		code: "Room code",
		musicNote:
			"Music still plays from your phone. Turn its sound up, or connect it to the TV's speaker.",
		done: "Done",
	},
	reactions: {
		tray: "Reactions",
		send: "React with {emoji}",
		reacted: "{name} reacted {emoji}",
		you: "You",
		secret: "You can react once the secret is out.",
	},
	/** Web-only strings (APP-1234 web build). */
	web: {
		lobbyTitle: "{mode} · first to {target} cards",
		players: { one: "{count} player", other: "{count} players" },
		belonged: "It belonged here",
	},
};
