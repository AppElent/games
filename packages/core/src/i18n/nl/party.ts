import type { party as en } from "../en/party";

export const party = {
	landing: {
		eyebrow: "Partyspel",
		eyebrowTeams: "Partyspel in teams",
		hostRoom: "Start een kamer",
		signInToHostNow: "Log in om meteen te hosten",
		joinWithCode: "Meedoen met een code",
		howItWorks: "Zo gaat een spel",
		howToPlay: "Hoe speel je het",
		free: "Gratis, niets te downloaden",
		freeShort: "Gratis",
		tvTitle: "Beter op een groot scherm",
		tvHeadingTimeline: "Zet de kamer op je tv",
		tvBodyTimeline:
			"Open op een tv, laptop of tablet {address} en typ de kamercode. De tijdlijn, de scores en ieders reacties staan daar.",
		tvHeadingClock: "Iedereen ziet de klok",
		tvBodyClock:
			"De tv toont de timer, de score en hoeveel woorden geraden zijn. Nooit de woorden zelf.",
		howTvWorks: "Zo werkt tv-modus",
		alsoInApp: "Ook in de Arcade Club-app voor iPhone en Android.",
		scanToJoin: "Scan of typ de code om mee te doen",
		sampleTv: "Voorbeeld",
		hitster: {
			pitch:
				"Hoor een nummer, raad het jaar en schuif het in je tijdlijn. Wie als eerste zijn tijdlijn vol heeft, wint de avond: standaard tien kaarten, of zoveel als de host kiest.",
			players: "2–10 spelers",
			length: "20–40 min",
			steps: {
				one: {
					title: "Open een kamer",
					body: "De host kiest een modus en een muziekpakket en deelt de code. De muziek speelt op de telefoon van de host. Verbind hem met de speaker van de tv, zodat iedereen het hoort.",
				},
				two: {
					title: "Iedereen doet mee",
					body: "Spelers scannen de code of typen hem op hun eigen telefoon. Gasten hebben geen account nodig.",
				},
				three: {
					title: "Plaatsen en onthullen",
					body: "Als je aan de beurt bent, plaats je het nummer tussen je kaarten. Het jaar draait om en de kamer reageert.",
				},
			},
		},
		beatTheClock: {
			pitch:
				"Eén speler omschrijft vijf woorden, het team roept wat het denkt en het andere team let op of het eerlijk gaat. Dertig seconden. Go.",
			players: "4–16 spelers, 2–4 teams",
			length: "30–45 min",
			needs: "Nederlandse en Engelse woorden",
			steps: {
				one: {
					title: "Kies teams",
					body: "Iedereen doet mee op zijn telefoon en kiest een team. De host kan husselen.",
				},
				two: {
					title: "Omschrijf vijf woorden",
					body: "Wie omschrijft en het andere team zien de woorden, de raders niet. Zeg het woord niet, spel het niet en wijs niet.",
				},
				three: {
					title: "De anderen controleren",
					body: "Het andere team ziet elk vinkje en kan een woord afkeuren dat de regels brak.",
				},
			},
			sampleDescribing: "Sam omschrijft voor de Rockets",
		},
	},
	tv: {
		eyebrow: "Tv-scherm",
		title: "Toon een kamer op dit scherm",
		prompt: "Typ de kamercode van de telefoon van de host.",
		noRoomYet:
			"Nog geen kamer? Start er een in de Arcade Club-app of op {site}",
		codeLabel: "Kamercode",
		wrongCode:
			"Geen kamer met code {code}. Controleer de code op de telefoon van de host.",
		noRoom: "Geen kamer met die code",
		connecting: "Kamer {code} openen…",
		joinOnPhone: "Doe mee op je telefoon",
		scanOrType:
			"Scan, of typ de code in het tabblad Meedoen van de app of op {address}",
		players: "{count} spelers",
		host: "Host: {name}",
		waitingForHost: "Wachten tot {name} het spel start",
		waitingForNewGame: "Wachten tot {name} een nieuw spel start",
		reconnecting:
			"Opnieuw verbinden met kamer {code}… Het spel gaat door op ieders telefoon.",
		roomClosed: "Deze kamer is gesloten.",
		backToCode: "Een andere kamer tonen",
		wakeLockOff:
			"Zet in de instellingen van de tv aan dat het scherm aan blijft: het kan dimmen.",
		hitster: {
			round: "Muziektijdlijn · ronde {round}",
			turn: "{name} is aan de beurt",
			mysterySong: "Mysterienummer",
			playingOn: "Speelt op de telefoon van {name}",
			timeline: "Tijdlijn van {name} · {count} van {target} kaarten",
			teamTimeline: "Teamtijdlijn · {count} van {target} kaarten",
			choosing: "{name} kiest…",
			lockedIn: "{name} heeft gekozen",
			firstTo: "Eerst bij {target} kaarten",
			rightSpot: "{name} heeft hem!",
			rightSpotDetail: "Goede plek · +1 kaart",
			wrongSpot: "Net niet, {name}",
			wrongSpotDetail: "Verkeerde plek · geen kaart",
			answerMissed: "Goede plek, {name}, maar het antwoord klopte niet",
			answerMissedDetail: "Goede plek · antwoord fout · geen kaart",
			cardTakenBy: "{name} pakt de kaart",
			finalSong: "Het laatste nummer",
			nextUp: "{name} heeft {count} van {target} kaarten. Volgende: {next}.",
			gameOver: "Muziektijdlijn · einde spel",
			winner: "{name} wint met {count} kaarten",
			teamWon: "Het team heeft het gehaald!",
			teamLost: "Deze keer geen kaarten meer",
		},
		clock: {
			turn: "Beat the Clock · beurt {turn} · eerst bij {target}",
			describes: "{name} omschrijft voor de {team}",
			guessed: "{count} van 5 geraden",
			refereeing: "De {team} controleren",
			lastSeconds: "Laatste seconden",
			timeUp: "De tijd is op voor de {team}",
			score: "Score",
			getReady: "{name} is hierna aan de beurt voor de {team}",
			paused: "Gepauzeerd",
			checking: "De {team} controleren de woorden",
			gameOver: "Beat the Clock · einde spel",
			winner: "De {team} winnen met {score}",
			pickingTeams: "Teams kiezen",
		},
	},
	showOnTv: {
		button: "Tv",
		buttonLabel: "Toon op tv",
		title: "Toon op een tv",
		body: "Open op een tv, laptop of tablet dit adres en typ de code. Iedereen ziet het spel daar; niemand hoeft in te loggen.",
		instruction: "Ga naar {address} en voer {code} in",
		address: "Adres",
		code: "Kamercode",
		musicNote:
			"De muziek speelt nog steeds op je telefoon. Zet het geluid harder of verbind hem met de speaker van de tv.",
		done: "Klaar",
	},
	reactions: {
		tray: "Reacties",
		send: "Reageer met {emoji}",
		reacted: "{name} reageerde {emoji}",
		you: "Jij",
		secret: "Je kunt reageren zodra het geheim onthuld is.",
	},
	web: {
		lobbyTitle: "{mode} · eerst bij {target} kaarten",
		players: { one: "{count} speler", other: "{count} spelers" },
		belonged: "Hier hoorde hij",
	},
} satisfies typeof en;
