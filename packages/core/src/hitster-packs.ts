import type { HitsterPlaybackMode } from "./hitster";

export type HitsterCard = {
	id: string;
	title: string;
	artistNames: string[];
	releaseYear: number;
	releaseDatePrecision: "year";
	genreTags: string[];
	decadeTags: string[];
	/** The recording, across services. The two track ids below open it. */
	isrc: string;
	spotifyTrackId: string;
	appleMusicTrackId: string;
	previewUrl?: string;
	albumArtUrl?: string;
};

type HitsterPack = {
	id: string;
	title: string;
	description: string;
	cards: HitsterCard[];
};

type TrackTuple = [
	title: string,
	artist: string,
	year: number,
	isrc: string,
	spotifyTrackId: string,
	appleMusicTrackId: string,
];

function decadeTag(year: number): string {
	return `${Math.floor(year / 10) * 10}s`;
}

function buildPack(
	id: string,
	title: string,
	description: string,
	genreTags: string[],
	tracks: TrackTuple[],
): HitsterPack {
	return {
		id,
		title,
		description,
		cards: tracks.map(
			(
				[trackTitle, artist, year, isrc, spotifyTrackId, appleMusicTrackId],
				index,
			) => ({
				id: `${id}-${index + 1}`,
				title: trackTitle,
				artistNames: [artist],
				releaseYear: year,
				releaseDatePrecision: "year",
				genreTags,
				decadeTags: [decadeTag(year)],
				isrc,
				spotifyTrackId,
				appleMusicTrackId,
			}),
		),
	};
}

// biome-ignore format: one song per line keeps the list readable
const NORMAL_TRACKS: TrackTuple[] = [
	["Billie Jean", "Michael Jackson", 1983, "USSM19902991", "0MHgys5H8i0bvpIScMeNTl", "273048789"],
	["Like a Rolling Stone", "Bob Dylan", 1965, "USSM19922509", "3AhXZa8sUQht0UEdBJgpGc", "201281527"],
	["Dancing Queen", "ABBA", 1976, "SEAYD7601020", "2ATDkfqprlNNe9mYWodgdc", "1440816837"],
	["Rolling in the Deep", "Adele", 2010, "GBBKS1000335", "4OSBTYWVwsQhGLF9NHvIbR", "403037877"],
	["Hey Ya!", "OutKast", 2003, "USAR10300924", "2PpruBYCo4H7WOBJ7Q2EwM", "1774799818"],
	["Respect", "Aretha Franklin", 1967, "USAT20801240", "4l27IKUiLsK2KnEmzYd7kr", "878000348"],
	["Superstition", "Stevie Wonder", 1972, "USMO10000310", "7rSdamjLNyOVD02FvfOfFJ", "1446742833"],
	["Uptown Funk", "Mark Ronson", 2014, "GBARL1401524", "32OlwWuMpZ6b0aN2RZOeMS", "943946671"],
	["Take On Me", "a-ha", 1985, "USRH11600696", "2n4zllK7PoPbJUXfWGpVmO", "1035047668"],
	["Blinding Lights", "The Weeknd", 2019, "USUG11904206", "00uqj8HXl0hWr3tnxC0NZ5", "1505683988"],
	["I Want It That Way", "Backstreet Boys", 1999, "USJI19910614", "4DJD4ix6aexcGxoskpMXvS", "283567164"],
	["Hey Jude", "The Beatles", 1968, "GBUM71505902", "0X7nLvF2A2lEiW9N8PiRx3", "1441134371"],
	["Stayin' Alive", "Bee Gees", 1977, "USRH10721057", "2Lz4iCypeUTy62CP3Xwk6i", "1445664552"],
	["Poker Face", "Lady Gaga", 2008, "USUM70824409", "1QV6tiMFM6fSOKOGLMHYYg", "1443286882"],
	["Get Lucky", "Daft Punk", 2013, "USQX91300108", "118Opfz7qv2KA1g3Pmyk9T", "1673536443"],
	["I Will Always Love You", "Whitney Houston", 1992, "USAR19200110", "4eHbdreAnSOrDDsFfc4Fpm", "388151901"],
	["Crazy in Love", "Beyoncé", 2003, "USSM10305425", "0TwBtDAWpkpM3srywFVOV5", "201274644"],
	["Bohemian Rhapsody", "Queen", 1975, "GBUM71029604", "2OBofMJx94NryV2SK8p8Zf", "6781027645"],
	["Shape of You", "Ed Sheeran", 2017, "GBAHS1600463", "0FE9t6xYkqWXU2ahLh6D8X", "1193701392"],
	["Wannabe", "Spice Girls", 1996, "GBAAA9600008", "1zPz7G6S10FFOBWkhYttZk", "1582664367"],
	["Purple Rain", "Prince", 1984, "USWB11700470", "1uvyZBs4IZYRebHIB1747m", "1229320478"],
	["Hips Don't Lie", "Shakira", 2006, "USSM10600677", "3d0WouFnFmr0K3kjeza3fF", "1817217063"],
	["Rehab", "Amy Winehouse", 2006, "GBUM70603730", "3N4DI1vuTSX1tz7fa2NQZw", "1440856220"],
	["Good Vibrations", "The Beach Boys", 1966, "USCA20100360", "5t9KYe0Fhd5cW6UYT4qP8f", "725819811"],
	["Bad Guy", "Billie Eilish", 2019, "USUM71900764", "3YzEUwZgEEA3EFFbazmSEd", "1450695739"],
	["Hound Dog", "Elvis Presley", 1956, "USRC19606724", "0JOw67rq2X6NDz5AJP9uIG", "388127880"],
	["What's Going On", "Marvin Gaye", 1971, "USMO17100041", "4L91WHgbve1OURlKicThQ0", "1538081594"],
	["Sweet Dreams (Are Made of This)", "Eurythmics", 1983, "GBARL1800388", "4SbnWCo2NGapRoStOcvb5A", "1361703016"],
	["Umbrella", "Rihanna", 2007, "USUM70736771", "49FYlytm3dAAraYgpoJZux", "1441154437"],
	["Lose Yourself", "Eminem", 2002, "USIR10211559", "7MJQ9Nfxzh8LPZ9e9u68Fq", "1440903439"],
	["Johnny B. Goode", "Chuck Berry", 1958, "USMC15719963", "0NtzVtGvwiFxOO5GFvYhit", "1425230917"],
	["Karma Chameleon", "Culture Club", 1983, "GBAAA0201011", "6gcyJ9VDK0khOCsmPtRGNp", "724204821"],
	["Firework", "Katy Perry", 2010, "USCA21001262", "0kUMtZVaYb7EETkBdrEXXA", "716084636"],
	["September", "Earth, Wind & Fire", 1978, "USSM17800845", "5UG9OGBFBDqIyaTxujZKay", "1456446747"],
	["Royals", "Lorde", 2013, "NZUM71200031", "4SDWMFvYJKtK1QPhIOeZhd", "1440818664"],
	["My Girl", "The Temptations", 1964, "USMO16490001", "5vTyLodCn4v4axuD8OPFZF", "1423301921"],
	["Toxic", "Britney Spears", 2003, "USJI10301005", "6I9VzXrHxO9rA9A5euc8Ak", "251948354"],
	["Levitating", "Dua Lipa", 2020, "GBAHT1901299", "39LLxExYz6ewLAcYrzQQyP", "1551179407"],
	["Vogue", "Madonna", 1990, "USWB19903855", "1oE3n4VAn4of5vlVzJGynm", "329064703"],
	["Happy", "Pharrell Williams", 2013, "USQ4E1300686", "3MZYcGc3SPV4gt06ZbTFEA", "863835363"],
	["Le Freak", "Chic", 1978, "USRH11803129", "7Kszjzps0xbQXyo1pO4KfE", "1442990560"],
	["Chandelier", "Sia", 2014, "USRC11400498", "2s1sdSqGcKxpPr5lCl7jAV", "882945383"],
	["Ring of Fire", "Johnny Cash", 1963, "USSM19917137", "6YffUZJ2R06kyxyK6onezL", "251002253"],
	["Gangnam Style", "PSY", 2012, "USUM71210283", "1R2SZUOGJqqBiLuvwKOT2Y", "1445144527"],
	["Girls Just Want to Have Fun", "Cyndi Lauper", 1983, "USSM18300548", "4y1LsJpmMti1PfRQV9AWWe", "400603693"],
	["One Dance", "Drake", 2016, "USCM51600028", "1zi7xx7UVEFkmKfv06H8x0", "1440843496"],
	["Dancing in the Dark", "Bruce Springsteen", 1984, "USSM18400416", "7FwBtcecmlpc1sLySPXeGE", "203709340"],
	["As It Was", "Harry Styles", 2022, "USSM12200612", "4Dvkj6JhhA12EX05fT7y2e", "1615585008"],
];

// biome-ignore format: one song per line keeps the list readable
const ROCK_TRACKS: TrackTuple[] = [
	["Smells Like Teen Spirit", "Nirvana", 1991, "USGF19942501", "1f3yAtsJtY87CTmM8RLnxf", "1440783625"],
	["Stairway to Heaven", "Led Zeppelin", 1971, "USAT21300959", "5CQ30WqJwcep0pYcV4AMNc", "902620521"],
	["Back in Black", "AC/DC", 1980, "AUAP08000046", "08mG3Y1vljYA6bvDt4Wqkj", "574050602"],
	["Sweet Child O' Mine", "Guns N' Roses", 1987, "USGF18714809", "50qma2LfxTfAILyNlZEnpP", "1377813701"],
	["Seven Nation Army", "The White Stripes", 2003, "USVT10300001", "03OGe1S2a7i35BmuKbWaHk", "1675379764"],
	["(I Can't Get No) Satisfaction", "The Rolling Stones", 1965, "USA176510160", "13KF3YaPAxbOYmMhFkT9ma", "1440743544"],
	["Hotel California", "Eagles", 1976, "USEE11300353", "40riOy7x9W7GXjyGp4pjAv", "1293903289"],
	["Enter Sandman", "Metallica", 1991, "QMKHM1900001", "1hKdDCpiI9mqz1jVHRKG0E", "1571983951"],
	["Born to Run", "Bruce Springsteen", 1975, "USSM17500423", "6hTcuIQa0sxrrByu9wTD7s", "310730214"],
	["Mr. Brightside", "The Killers", 2004, "USIR20400274", "003vvx7Niy0yvhvHt4a68B", "1526194192"],
	["Livin' on a Prayer", "Bon Jovi", 1986, "USPR38619998", "0ee1DiZF94NSqqpG0XHUzH", "1422955211"],
	["Wonderwall", "Oasis", 1995, "GBAAW9500189", "1qPbGZqppFwLwcBC1JQ6Vr", "1525933490"],
	["American Idiot", "Green Day", 2004, "USRE10400888", "5RPYcnToWBhrZ8d5KqjAry", "1161539471"],
	["Paranoid", "Black Sabbath", 1970, "GBAJE7000057", "1jzDzZWeSDBg5fhNc3tczV", "1440282325"],
	["Under the Bridge", "Red Hot Chili Peppers", 1991, "USWB19901576", "1I46qIw7zKQyCkWnogrmqT", "948460560"],
	["Baba O'Riley", "The Who", 1971, "GBUM72203480", "3qiyyUfYe7CRYLucrPmulD", "1706357930"],
	["Do I Wanna Know?", "Arctic Monkeys", 2013, "GBCEL1300362", "5FVd6KXrgO9B3JPmC8OPst", "663097965"],
	["Everlong", "Foo Fighters", 1997, "USRW29600011", "5UWwZ5lm5PKu6eKsHAGxOk", "334812013"],
	["Sultans of Swing", "Dire Straits", 1978, "GBF089601041", "37Tmv4NnfQeb0ZgUC4fOJj", "1506306900"],
	["Creep", "Radiohead", 1992, "GBAYE9200070", "70LcF31zb1H0PyJoS1Sx1r", "1097862231"],
	["Black Hole Sun", "Soundgarden", 1994, "USAM19400007", "1PWweee9xU2dA1p9w6bQuJ", "1440811686"],
	["Should I Stay or Should I Go", "The Clash", 1982, "GBARL1200670", "39shmbIHICJ2Wxnk1fPSdz", "685585941"],
	["Free Bird", "Lynyrd Skynyrd", 1973, "USMC17301722", "5EWPGh7jbTNO2wakv8LjUI", "1423285462"],
	["Use Somebody", "Kings of Leon", 2008, "USRC10800301", "2TYC9SaRhYypUQzB1ZVTG2", "290303018"],
	["Purple Haze", "Jimi Hendrix", 1967, "USMC16740589", "20US4JIykUvnFpxMXp0lWv", "344799464"],
	["Another Brick in the Wall", "Pink Floyd", 1979, "GBN9Y1100099", "1hNdtl89EmwISgW20cMJTw", "1065975638"],
	["Barracuda", "Heart", 1977, "USSM10016239", "4KfSdst7rW39C0sfhArdrz", "193520079"],
	["Roxanne", "The Police", 1978, "GBAAM7800003", "7avW5jZNXipvuB23HuwQ47", "1440797616"],
	["Zombie", "The Cranberries", 1994, "USIR29400443", "4Lcgud8i41K1maxmlsvNaQ", "1452858190"],
	["Song 2", "Blur", 1997, "GBAYE9600015", "1id6H6vcwSB9GGv9NXh5cl", "726416473"],
	["More Than a Feeling", "Boston", 1976, "USSM17600047", "1QEEqeFIZktqIpPI4jSVSF", "913902137"],
	["Alive", "Pearl Jam", 1991, "USSM19100003", "1L94M3KIu7QluZe63g64rv", "425465319"],
	["I Love Rock 'n' Roll", "Joan Jett & the Blackhearts", 1982, "USBH18100118", "4jTqsgDaffdNH0BMBwhjFv", "1881685586"],
	["Don't Stop Believin'", "Journey", 1981, "USSM18100116", "5RKQ5NdjSh2QzD4MaunT91", "355893481"],
	["Dream On", "Aerosmith", 1973, "USSM10011897", "1f12TjKd4AriHUtzzn9OXy", "1658644941"],
	["Killing in the Name", "Rage Against the Machine", 1992, "USSM19200317", "59WN2psjkt1tyaxjspN8fp", "191450927"],
	["Where Is My Mind?", "Pixies", 1988, "GBAFL0700145", "7wCmS9TTVUcIhRalDYFgPy", "1027465608"],
	["Chop Suey!", "System of a Down", 2001, "USSM10107256", "2DlHlPMa4M17kufBvI2lEN", "273714640"],
	["In the End", "Linkin Park", 2000, "USWB10002407", "5DXGHZ3QDh0FcLXPMWTv9U", "590431785"],
	["Take Me Out", "Franz Ferdinand", 2004, "GBCEL0300177", "20I8RduZC2PWMWTDCZuuAN", "315844084"],
	["Rebel Rebel", "David Bowie", 1974, "USJT11600006", "2EC9IJj7g0mN1Q5VrZkiYY", "1195108771"],
	["Fortunate Son", "Creedence Clearwater Revival", 1969, "USFI86900065", "4BP3uh0hFLFRb5cjsgLqDh", "1691827025"],
	["The Chain", "Fleetwood Mac", 1977, "USWB10400053", "2X6gdRlGOQgfaXU9ALUQFQ", "651871684"],
	["Last Nite", "The Strokes", 2001, "USRC10100765", "7kzKAuUzOITUauHAhoMoxA", "269080590"],
];

// biome-ignore format: one song per line keeps the list readable
const NINETIES_TRACKS: TrackTuple[] = [
	["Nothing Compares 2 U", "Sinéad O'Connor", 1990, "GBAYK9000017", "5GHY1DFWKz3Prg2V0Iodqo", "1629185307"],
	["U Can't Touch This", "MC Hammer", 1990, "USCA29000294", "1B75hgRqe7A4fwee3g3Wmu", "724647729"],
	["Losing My Religion", "R.E.M.", 1991, "USC4R1605373", "6bCPryuQjsts5cEybA3Nb5", "1442996689"],
	["I'm Too Sexy", "Right Said Fred", 1991, "GBBRL9290469", "1MQrMQwfqjgOjXEUaN9AMd", "1695878349"],
	["Jump Around", "House of Pain", 1992, "USTB10300119", "6JymsaWDHk2Yj4e0yNBIFH", "1604628161"],
	["End of the Road", "Boyz II Men", 1992, "USMO19200465", "0a2aZJbmcQb4ZPWJuiVvAB", "1444183399"],
	["What Is Love", "Haddaway", 1993, "DEC719300059", "2IHaGyfxNoFPLJnaEg4GTs", "1731434189"],
	["All That She Wants", "Ace of Base", 1992, "SEVJH0803401", "6kWJvPfC4DgUpRsXKNa9z9", "959563977"],
	["Juicy", "The Notorious B.I.G.", 1994, "USBB40706422", "4bKOuZB59Iox613GbeFdXo", "204669680"],
	["Waterfalls", "TLC", 1994, "USLF29400133", "6qspW4YKycviDFjHBOaqUY", "270246724"],
	["Gangsta's Paradise", "Coolio", 1995, "USTB10400128", "1DIXPcTDzTj8ZMHt3PDt8p", "1605189373"],
	["Killing Me Softly", "Fugees", 1996, "USSM19600055", "3r3S4jo83XHvl4fQoH9sce", "1054461710"],
	["Macarena", "Los del Río", 1995, "ES5109500537", "07DcH2UllHvVRKjD2HEJuC", "1565774462"],
	["No Diggity", "Blackstreet", 1996, "USIR19600978", "5eyIfIp6IafrdAjRnZF6ql", "1582877151"],
	["MMMBop", "Hanson", 1997, "USMR19786791", "0lnxrQAd9ZxbhBBe7d8FO8", "1440790544"],
	["Barbie Girl", "Aqua", 1997, "DKBKA9700403", "5ZrDlcxIDZyjOzHdYW1ydr", "1443758761"],
	["Torn", "Natalie Imbruglia", 1997, "GBARL9700412", "0KDaN0HL3TcJVTbXlQCEsS", "262141688"],
	["...Baby One More Time", "Britney Spears", 1998, "USJI19810404", "77dHhtHq8lz5NXMPZf2kDA", "273143820"],
	["Believe", "Cher", 1998, "GBAHT9803002", "1E8blvn6IDQXOQtfFDDtuF", "73273491"],
	["Genie in a Bottle", "Christina Aguilera", 1999, "USRC19900032", "0E4nanfPDIz7QqUC2pxyt1", "1308542773"],
	["Smooth", "Santana", 1999, "USAR19900033", "5YAffwDOmZ4qW0xknGzxEM", "354579303"],
	["Ice Ice Baby", "Vanilla Ice", 1990, "USSB29000129", "11d9oUiwHuYt216EFA2tiz", "716691562"],
	["Vision of Love", "Mariah Carey", 1990, "USSM19000412", "7amlFfa1NadsIJ8NzfEf3i", "169605940"],
	["Black or White", "Michael Jackson", 1991, "USSM19000733", "2Cy7QY8HPLk925AyNAt6OG", "322847191"],
	["November Rain", "Guns N' Roses", 1991, "USGF19141510", "3YRCqOhFifThpSRFJ1VWFM", "1440896193"],
	["Rhythm Is a Dancer", "Snap!", 1992, "DET189200600", "1IWzfq3sLedGQ3fb2hAMBA", "1437353056"],
	["Runaway Train", "Soul Asylum", 1992, "USSM19200235", "3TW48DvQ7ChwY1Yy1tkMaP", "158329911"],
	["Whatta Man", "Salt-N-Pepa", 1993, "USIR20300399", "7sJN693sYKEIEMu7fc5VnJ", "1458671742"],
	["Loser", "Beck", 1993, "USGF19463401", "5NTZM8YYeKM2YsGSffVIge", "1440636710"],
	["Basket Case", "Green Day", 1994, "USRE19900151", "1S0nJWp7w2vcbw1zkflvQ7", "1160082180"],
	["Say You'll Be There", "Spice Girls", 1996, "GBAAA9600211", "1yTQ39my3MoNROlFw3RDNy", "1582664925"],
	["1979", "The Smashing Pumpkins", 1995, "USVI21200910", "3h5zik31hTTat9jmpCZZNC", "721224621"],
	["Don't Speak", "No Doubt", 1995, "USIR19500279", "6urCAbunOQI4bLhmGpX7iS", "1440845557"],
	["Firestarter", "The Prodigy", 1996, "GBBKS9700080", "0ChfHpUPDcdXATAGjqtraC", "574422946"],
	["Bitter Sweet Symphony", "The Verve", 1997, "GBUM71601816", "0Dmao2oWlAZzIBX2Q1B5AH", "1440885120"],
	["Tubthumping", "Chumbawamba", 1997, "DEA349700542", "1AoqetLtVA9wa75359Xrb8", "690907204"],
	["My Heart Will Go On", "Céline Dion", 1997, "CAC229700123", "7F1yVPuJ4xRdrDvf8OL0HF", "205745391"],
	["Iris", "Goo Goo Dolls", 1998, "USWB19800160", "2mtVxf50BYsKNtQoz8sfzm", "329935736"],
	["One Week", "Barenaked Ladies", 1998, "USRE19800261", "16udibuu93pj6ZtqtSX190", "1391134555"],
	["Mambo No. 5", "Lou Bega", 1999, "DEH259900010", "6x4tKaOzfNJpEJHySoiJcs", "1322068804"],
	["Livin' la Vida Loca", "Ricky Martin", 1999, "NLB639920005", "0Ph6L4l8dYUuXFmb71Ajnd", "192821659"],
	["All Star", "Smash Mouth", 1999, "USIR19902220", "19fm0eNKTeg1JbHCHwPhLe", "1440719249"],
	["Freak on a Leash", "Korn", 1998, "USSM19801755", "6W21LNLz9Sw7sUSNWMSHRu", "1165631037"],
	["Jump", "Kris Kross", 1992, "USSM19200533", "4xvamHtWQmgJE6dK9tT6lO", "170147030"],
];

const PACKS: HitsterPack[] = [
	buildPack(
		"normal",
		"Normal",
		"A broad mix of decades and genres from the 1950s to now.",
		["pop", "mixed"],
		NORMAL_TRACKS,
	),
	buildPack(
		"rock",
		"Rock only",
		"Rock classics and anthems across six decades.",
		["rock"],
		ROCK_TRACKS,
	),
	buildPack(
		"nineties",
		"Nineties",
		"Every song released between 1990 and 1999.",
		["mixed", "90s"],
		NINETIES_TRACKS,
	),
];

export function listHitsterPacks(): HitsterPack[] {
	return PACKS;
}

export function getHitsterPack(packId: string): HitsterPack | undefined {
	return PACKS.find((pack) => pack.id === packId);
}

export function getHitsterCard(
	packId: string,
	cardId: string,
): HitsterCard | undefined {
	return getHitsterPack(packId)?.cards.find((card) => card.id === cardId);
}

/**
 * Tracks without usable audio for the selected playback mode are excluded
 * before game start. Host-device playback works for every card; preview mode
 * needs a preview URL.
 */
export function getPlayableHitsterCards(
	packId: string,
	playbackMode: HitsterPlaybackMode,
): HitsterCard[] {
	const pack = getHitsterPack(packId);
	if (!pack) {
		return [];
	}
	if (playbackMode === "preview") {
		return pack.cards.filter((card) => Boolean(card.previewUrl));
	}
	return pack.cards;
}

export function getSpotifyTrackUrl(card: HitsterCard): string {
	return `https://open.spotify.com/track/${card.spotifyTrackId}`;
}

/**
 * Ids belong to a store. Without one the link opens the US store, where some of
 * these songs are missing.
 */
export function getAppleMusicTrackUrl(card: HitsterCard): string {
	return `https://music.apple.com/nl/song/${card.appleMusicTrackId}`;
}
