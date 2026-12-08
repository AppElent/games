/* Arcade Club study kit (APP-1230): art, avatars, icons and the dark/light artboard renderer.
   Every illustration and avatar below is original work drawn for Arcade Club (see the contact sheet). */
(() => {
  const INK = "#0f172a";
  const ART_HUE = { cyan: "#22d3ee", green: "#34d399", pink: "#f472b6", orange: "#fb923c", amber: "#fbbf24", violet: "#a78bfa" };
  const HUES = ["cyan", "green", "pink", "orange", "amber", "violet"];

  /* ---------- game illustrations: flat, two-tone (art hue + ink), no text, viewBox 120 ---------- */
  const GAME_ART = {
    sudoku: { hue: "cyan", svg: (C, K) => `
      <rect x="18" y="18" width="84" height="84" rx="12" fill="${C}" stroke="${K}" stroke-width="7"/>
      <path d="M46 21v78M74 21v78M21 46h78M21 74h78" stroke="${K}" stroke-width="5"/>
      <rect x="26" y="26" width="13" height="13" rx="3" fill="${K}"/>
      <rect x="81" y="54" width="13" height="13" rx="3" fill="${K}"/>
      <rect x="54" y="81" width="13" height="13" rx="3" fill="${K}"/>
      <rect x="52" y="52" width="16" height="16" rx="4" fill="none" stroke="${K}" stroke-width="4.5"/>
      <circle cx="28" cy="82" r="2.6" fill="${K}"/><circle cx="37" cy="82" r="2.6" fill="${K}"/><circle cx="28" cy="91" r="2.6" fill="${K}"/>` },
    backgammon: { hue: "orange", svg: (C, K) => `
      <rect x="12" y="20" width="96" height="80" rx="10" fill="${C}" stroke="${K}" stroke-width="7"/>
      <path d="M60 22v76" stroke="${K}" stroke-width="5"/>
      <path d="M18 24h16l-8 30zM38 24h16l-8 30zM66 24h16l-8 30zM86 24h16l-8 30z" fill="${K}" stroke="${K}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M18 96h16l-8-30zM38 96h16l-8-30zM66 96h16l-8-30zM86 96h16l-8-30z" fill="none" stroke="${K}" stroke-width="4" stroke-linejoin="round"/>
      <circle cx="84" cy="76" r="13" fill="${C}" stroke="${K}" stroke-width="6"/><circle cx="84" cy="76" r="5" fill="none" stroke="${K}" stroke-width="3.5"/>
      <circle cx="84" cy="56" r="13" fill="${C}" stroke="${K}" stroke-width="6"/><circle cx="84" cy="56" r="5" fill="none" stroke="${K}" stroke-width="3.5"/>` },
    hitster: { hue: "pink", svg: (C, K) => `
      <rect x="62" y="12" width="44" height="60" rx="8" fill="${C}" stroke="${K}" stroke-width="6" transform="rotate(12 84 42)"/>
      <path d="M78 30v18" stroke="${K}" stroke-width="5" stroke-linecap="round" transform="rotate(12 84 42)"/>
      <circle cx="84" cy="48" r="5" fill="${K}" transform="rotate(12 84 42)"/>
      <circle cx="48" cy="58" r="36" fill="${K}"/>
      <circle cx="48" cy="58" r="26" fill="none" stroke="${C}" stroke-width="3"/>
      <circle cx="48" cy="58" r="13" fill="${C}"/><circle cx="48" cy="58" r="3.5" fill="${K}"/>
      <path d="M14 106h92" stroke="${K}" stroke-width="6" stroke-linecap="round"/>
      <circle cx="30" cy="106" r="6.5" fill="${C}" stroke="${K}" stroke-width="5"/><circle cx="60" cy="106" r="6.5" fill="${C}" stroke="${K}" stroke-width="5"/><circle cx="90" cy="106" r="6.5" fill="${K}"/>` },
    "beat-the-clock": { hue: "amber", svg: (C, K) => `
      <rect x="49" y="8" width="22" height="12" rx="4" fill="${K}"/><rect x="56" y="18" width="8" height="12" fill="${K}"/>
      <path d="M91 31l9-9" stroke="${K}" stroke-width="8" stroke-linecap="round"/>
      <circle cx="60" cy="68" r="42" fill="${C}" stroke="${K}" stroke-width="7"/>
      <path d="M60 68V34A34 34 0 0 1 89.4 51Z" fill="${K}"/>
      <path d="M95 68h-8M60 103v-8M25 68h8" stroke="${K}" stroke-width="5.5" stroke-linecap="round"/>
      <circle cx="60" cy="68" r="6" fill="${K}"/>` },
  };
  /* Card Club and Dice Club keep their existing felt art (cards-hub-screen.tsx, dice-hub-screen.tsx). Drawn here only as a reference. */
  const FELT = {
    "card-games": (s) => `<svg viewBox="0 0 120 120" width="${s}" height="${s}" aria-hidden="true">
      <defs><radialGradient id="fg${s}c" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#1e7053"/><stop offset=".6" stop-color="#0f4c38"/><stop offset="1" stop-color="#05221a"/></radialGradient></defs>
      <rect width="120" height="120" fill="url(#fg${s}c)"/>
      <g transform="rotate(-16 60 90)"><rect x="30" y="30" width="38" height="54" rx="5" fill="#f8f2e2" stroke="#b7a179"/><path d="M41 44l5 7-5 7-5-7z" fill="#ef5a65"/></g>
      <g transform="rotate(0 60 90)"><rect x="41" y="26" width="38" height="54" rx="5" fill="#f8f2e2" stroke="#b7a179"/><path d="M60 42c-6 6-10 9-6 13 2 2 5 1 6-1 1 2 4 3 6 1 4-4 0-7-6-13z" fill="#1c1207"/></g>
      <g transform="rotate(16 60 90)"><rect x="52" y="30" width="38" height="54" rx="5" fill="#f8f2e2" stroke="#b7a179"/><path d="M71 46c-3-5-10-2-7 4l7 7 7-7c3-6-4-9-7-4z" fill="#ef5a65"/></g></svg>`,
    "dice-games": (s) => `<svg viewBox="0 0 120 120" width="${s}" height="${s}" aria-hidden="true">
      <defs><radialGradient id="fg${s}d" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#27407d"/><stop offset=".6" stop-color="#172a58"/><stop offset="1" stop-color="#0a1229"/></radialGradient></defs>
      <rect width="120" height="120" fill="url(#fg${s}d)"/>
      <g transform="rotate(-14 38 64)"><rect x="18" y="44" width="40" height="40" rx="8" fill="#fdf6e6" stroke="#b7a179"/><circle cx="28" cy="54" r="4" fill="#1c1207"/><circle cx="38" cy="64" r="4" fill="#1c1207"/><circle cx="48" cy="74" r="4" fill="#1c1207"/></g>
      <g transform="rotate(12 80 58)"><rect x="60" y="38" width="40" height="40" rx="8" fill="#fdf6e6" stroke="#b7a179"/><circle cx="70" cy="48" r="4" fill="#1c1207"/><circle cx="90" cy="48" r="4" fill="#1c1207"/><circle cx="80" cy="58" r="4" fill="#1c1207"/><circle cx="70" cy="68" r="4" fill="#1c1207"/><circle cx="90" cy="68" r="4" fill="#1c1207"/></g></svg>`,
  };
  const GAME_HUE = { sudoku: "cyan", backgammon: "orange", hitster: "pink", "beat-the-clock": "amber", "card-games": "green", "dice-games": "orange" };

  function art(name, size) {
    if (FELT[name]) return FELT[name](size);
    const g = GAME_ART[name];
    return `<svg viewBox="0 0 120 120" width="${size}" height="${size}" aria-hidden="true" fill="none">${g.svg(ART_HUE[g.hue], INK)}</svg>`;
  }

  /* ---------- avatars: ink motif on the player's hue disc, viewBox 64 ---------- */
  const K = INK;
  const S = (d, w = 3.5) => `<path d="${d}" fill="none" stroke="${K}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const F = (d) => `<path d="${d}" fill="${K}" stroke="${K}" stroke-width="1.5" stroke-linejoin="round"/>`;
  const dot = (x, y, r = 3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${K}"/>`;
  const AVATARS = {
    cat: () => F("M16 27L19 11 30 20ZM48 27L45 11 34 20Z") + dot(25, 33, 3.2) + dot(39, 33, 3.2) + F("M30 39h4l-2 2.5z") + S("M26 44q3 3 6 0q3 3 6 0", 3),
    bear: () => dot(17, 18, 7.5) + dot(47, 18, 7.5) + dot(25, 31, 3) + dot(39, 31, 3) + `<ellipse cx="32" cy="43" rx="9.5" ry="7.5" fill="none" stroke="${K}" stroke-width="3.2"/>` + `<ellipse cx="32" cy="40.5" rx="3.2" ry="2.3" fill="${K}"/>`,
    fox: () => F("M12 31L16 9 29 20ZM52 31L48 9 35 20Z") + S("M13 37Q22 36 32 47Q42 36 51 37Q45 53 32 55Q19 53 13 37Z", 3.2) + dot(24, 31, 2.8) + dot(40, 31, 2.8) + dot(32, 47, 2.8),
    owl: () => `<circle cx="23" cy="30" r="9" fill="none" stroke="${K}" stroke-width="3.5"/><circle cx="41" cy="30" r="9" fill="none" stroke="${K}" stroke-width="3.5"/>` + dot(23, 30, 3.6) + dot(41, 30, 3.6) + F("M29 41h6l-3 6z") + S("M15 15l8 5M49 15l-8 5"),
    frog: () => `<circle cx="21" cy="22" r="8" fill="none" stroke="${K}" stroke-width="3.5"/><circle cx="43" cy="22" r="8" fill="none" stroke="${K}" stroke-width="3.5"/>` + dot(21, 22, 3.2) + dot(43, 22, 3.2) + S("M15 38q17 15 34 0") + dot(28, 33, 1.7) + dot(36, 33, 1.7),
    rabbit: () => `<rect x="20" y="5" width="8.5" height="22" rx="4.25" fill="${K}"/><rect x="35.5" y="5" width="8.5" height="22" rx="4.25" fill="${K}"/>` + dot(25, 36, 3) + dot(39, 36, 3) + F("M29.5 42h5l-2.5 3z") + S("M32 45v3M28 49q4 3 8 0", 2.6),
    panda: () => dot(16, 18, 7) + dot(48, 18, 7) + `<ellipse cx="23" cy="33" rx="6" ry="8.5" transform="rotate(28 23 33)" fill="${K}"/><ellipse cx="41" cy="33" rx="6" ry="8.5" transform="rotate(-28 41 33)" fill="${K}"/>` + `<circle cx="24" cy="32" r="2.3" fill="var(--ha)"/><circle cx="40" cy="32" r="2.3" fill="var(--ha)"/>` + `<ellipse cx="32" cy="43" rx="3.6" ry="2.6" fill="${K}"/>`,
    robot: () => `<rect x="16" y="20" width="32" height="28" rx="6" fill="none" stroke="${K}" stroke-width="3.5"/>` + S("M32 20v-7M12 30v8M52 30v8") + dot(32, 10, 3.5) + `<rect x="22" y="27" width="7" height="7" rx="1.5" fill="${K}"/><rect x="35" y="27" width="7" height="7" rx="1.5" fill="${K}"/>` + S("M24 41h16", 3),
    ghost: () => S("M18 50V30a14 14 0 0 1 28 0v20l-4.7-4-4.6 4-4.7-4-4.7 4-4.6-4z") + `<ellipse cx="27" cy="31" rx="2.6" ry="3.6" fill="${K}"/><ellipse cx="37" cy="31" rx="2.6" ry="3.6" fill="${K}"/>` + dot(32, 40, 2.6),
    alien: () => S("M20 31Q18 17 32 16Q46 17 44 31Q42 46 32 50Q22 46 20 31Z", 3.2) + `<ellipse cx="26" cy="31" rx="5.5" ry="3.2" transform="rotate(32 26 31)" fill="${K}"/><ellipse cx="38" cy="31" rx="5.5" ry="3.2" transform="rotate(-32 38 31)" fill="${K}"/>` + S("M24 17l-4-8M40 17l4-8", 3) + dot(20, 8, 3) + dot(44, 8, 3) + S("M29 42h6", 2.6),
    octopus: () => S("M16 38a16 16 0 0 1 32 0z", 3.4) + S("M18 39q-2 8-7 10M25 39q0 10-3 14M32 39v14M39 39q0 10 3 14M46 39q2 8 7 10", 3.2) + dot(26, 30, 2.8) + dot(38, 30, 2.8),
    chick: () => S("M27 14q3-7 6 1q4-5 5 3", 3) + dot(24, 30, 3) + dot(40, 30, 3) + F("M26 37l6 7 6-7z") + S("M15 40q4 4 9 2M49 40q-4 4-9 2", 3),
    rocket: () => S("M32 10C42 18 44 30 40 42H24C20 30 22 18 32 10Z") + dot(32, 26, 4.5) + S("M24 35l-8 10 8-1M40 35l8 10-8-1") + F("M28 46l4 8 4-8z"),
    planet: () => `<circle cx="32" cy="32" r="12.5" fill="none" stroke="${K}" stroke-width="3.5"/><ellipse cx="32" cy="32" rx="25" ry="8" transform="rotate(-22 32 32)" fill="none" stroke="${K}" stroke-width="3.5"/>` + dot(14, 15, 2) + dot(51, 50, 1.8),
    star: () => S("M32 12l5.9 12 13.1 1.9-9.5 9.3 2.2 13.1L32 42.1l-11.7 6.2 2.2-13.1L13 25.9 26.1 24z") + dot(28.3, 31, 1.9) + dot(35.7, 31, 1.9),
    moon: () => F("M38 12A20 20 0 1 0 51 44 16 16 0 1 1 38 12Z") + S("M47 16v6M44 19h6", 2.8),
    sun: () => dot(32, 32, 10) + S("M32 11v6M32 47v6M11 32h6M47 32h6M17 17l4 4M43 43l4 4M47 17l-4 4M21 43l-4 4"),
    bolt: () => F("M35 10L18 36h12l-3 18 19-28H34z"),
    crown: () => S("M14 42l2-22 9 10 7-14 7 14 9-10 2 22z") + S("M14 49h36") + dot(16, 18, 2.6) + dot(32, 14, 2.6) + dot(48, 18, 2.6),
    die: () => `<rect x="16" y="16" width="32" height="32" rx="7" fill="${K}"/><circle cx="24" cy="24" r="3.2" fill="var(--ha)"/><circle cx="32" cy="32" r="3.2" fill="var(--ha)"/><circle cx="40" cy="40" r="3.2" fill="var(--ha)"/>`,
    cactus: () => S("M27 51V18a5 5 0 0 1 10 0v33M27 37h-5a4 4 0 0 1-4-4v-7M37 32h5a4 4 0 0 0 4-4v-6M19 51h26"),
    mushroom: () => F("M12 32a20 18 0 0 1 40 0z") + `<circle cx="24" cy="24" r="3.5" fill="var(--ha)"/><circle cx="38" cy="21" r="3" fill="var(--ha)"/><circle cx="41" cy="29" r="2" fill="var(--ha)"/>` + S("M25 32v12a4 4 0 0 0 4 4h6a4 4 0 0 0 4-4V32"),
    headphones: () => S("M16 41v-9a16 16 0 0 1 32 0v9") + `<rect x="12" y="36" width="9.5" height="15" rx="3.5" fill="${K}"/><rect x="42.5" y="36" width="9.5" height="15" rx="3.5" fill="${K}"/>`,
    pawn: () => dot(32, 19, 6.8) + F("M27 28h10l-2 3q1 9 5 13H24q4-4 5-13z") + `<rect x="19" y="45" width="26" height="6" rx="3" fill="${K}"/>`,
  };
  const AV_NAMES = Object.keys(AVATARS);
  function hueFor(name) { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HUES[h % 6]; }
  function avatar(motif, size, hue, extra = "") {
    const draw = AVATARS[motif];
    const inner = draw ? draw() : "";
    return `<span class="av h-${hue} ${extra}" style="width:${size}px;height:${size}px"><svg viewBox="0 0 64 64" aria-hidden="true">${inner}</svg></span>`;
  }
  /* A player without an avatar: initial on the name hue */
  function initialAv(name, size, hue) {
    return `<span class="av h-${hue}" style="width:${size}px;height:${size}px;color:${INK};font-weight:800;font-size:${Math.round(size * 0.44)}px;font-family:-apple-system,system-ui,sans-serif">${name[0]}</span>`;
  }

  /* ---------- icons, 24 viewBox, stroke currentColor ---------- */
  const IC = {
    chev: "<path d='M9 6l6 6-6 6'/>", back: "<path d='M15 6l-6 6 6 6'/>", menu: "<path d='M4 7h16M4 12h16M4 17h16'/>",
    share: "<path d='M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5'/>",
    qr: "<rect x='3' y='3' width='7' height='7' rx='1'/><rect x='14' y='3' width='7' height='7' rx='1'/><rect x='3' y='14' width='7' height='7' rx='1'/><path d='M14 14h3v3M21 14v7h-4'/>",
    x: "<path d='M6 6l12 12M18 6L6 18'/>", check: "<path d='M5 12.5l4.5 4.5L19 7.5'/>", plus: "<path d='M12 5v14M5 12h14'/>",
    tv: "<rect x='3' y='5' width='18' height='12' rx='2'/><path d='M8 21h8M12 17v4'/>",
    users: "<circle cx='9' cy='8' r='3.5'/><path d='M2.5 20a6.5 6.5 0 0 1 13 0'/><path d='M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6'/>",
    useradd: "<circle cx='9' cy='8' r='3.5'/><path d='M2.5 20a6.5 6.5 0 0 1 13 0'/><path d='M19 8v6M16 11h6'/>",
    trophy: "<path d='M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8 21h8M9.5 17h5'/>",
    flame: "<path d='M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2.5-5 .5 2 1.5 2.5 2.5 2.5-.5-3 0-5.5 0-7.5z'/>",
    clock: "<circle cx='12' cy='12' r='9'/><path d='M12 7v5l3 2'/>",
    gear: "<circle cx='12' cy='12' r='3'/><path d='M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1'/>",
    wifioff: "<path d='M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0M3 3l18 18'/><circle cx='12' cy='19' r='1'/>",
    pad: "<path d='M6 8h12a4 4 0 0 1 3.9 4.9l-1.1 4.3a2.4 2.4 0 0 1-4.2.9L15 16H9l-1.6 2.1a2.4 2.4 0 0 1-4.2-.9L2.1 12.9A4 4 0 0 1 6 8z'/><path d='M7.5 10.5v3.5M5.75 12.25h3.5'/><circle cx='15.5' cy='11' r='.9'/><circle cx='17.5' cy='13.2' r='.9'/>",
    person: "<circle cx='12' cy='8' r='4'/><path d='M4 21a8 8 0 0 1 16 0'/>",
    edit: "<path d='M4 20h4L19 9l-4-4L4 16z'/>", music: "<path d='M9 18V5l11-2v13'/><circle cx='6' cy='18' r='3'/><circle cx='17' cy='16' r='3'/>",
    calendar: "<rect x='3' y='5' width='18' height='16' rx='2'/><path d='M3 10h18M8 3v4M16 3v4'/>",
    dots: "<circle cx='5' cy='12' r='1.2'/><circle cx='12' cy='12' r='1.2'/><circle cx='19' cy='12' r='1.2'/>",
    info: "<circle cx='12' cy='12' r='9'/><path d='M12 11v5M12 8h.01'/>", alert: "<circle cx='12' cy='12' r='9'/><path d='M12 7.5v5.5M12 16.5h.01'/>",
    refresh: "<path d='M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7'/>", smile: "<circle cx='12' cy='12' r='9'/><path d='M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01'/>",
    star: "<path d='M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z'/>",
    link: "<path d='M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'/>",
    pause: "<path d='M9 5v14M15 5v14'/>", play: "<path d='M7 4.5v15l12-7.5z'/>", ticket: "<path d='M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z'/><path d='M14 6v12' stroke-dasharray='2 2'/>",
    globe: "<circle cx='12' cy='12' r='9'/><path d='M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18'/>",
    moon: "<path d='M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'/>", out: "<path d='M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 8l-4 4 4 4M5 12h11'/>",
    lock: "<rect x='5' y='11' width='14' height='10' rx='2'/><path d='M8 11V8a4 4 0 0 1 8 0v3'/>", phone: "<rect x='7' y='2.5' width='10' height='19' rx='2.5'/><path d='M11 18.5h2'/>",
    sparkle: "<path d='M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18'/>",
    medal: "<circle cx='12' cy='15' r='5'/><path d='M8.5 11L6 3h4l2 5 2-5h4l-2.5 8'/>", hash: "<path d='M5 9h14M5 15h14M10 4L8 20M16 4l-2 16'/>",
    trash: "<path d='M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'/>", download: "<path d='M12 3v12M7 10l5 5 5-5M5 19h14'/>",
    filter: "<path d='M4 6h16M7 12h10M10 18h4'/>",
  };
  function icon(n, s = 20, w = 2.2) {
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || ""}</svg>`;
  }
  const SB = `<div class="sb"><span>9:41</span><span class="ind">
    <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
    <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor"><path d="M8 2.5c2.3 0 4.4.9 6 2.3l1.1-1.2A10.4 10.4 0 0 0 8 .8 10.4 10.4 0 0 0 .9 3.6L2 4.8c1.6-1.4 3.7-2.3 6-2.3zm0 3.4c1.4 0 2.6.5 3.6 1.3l1.1-1.2A7 7 0 0 0 8 4.2 7 7 0 0 0 3.3 6l1.1 1.2c1-.8 2.2-1.3 3.6-1.3zM8 9.2l1.9-2a3 3 0 0 0-3.8 0z"/></svg>
    <svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.5" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2" fill="currentColor"/><path d="M25 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2z" fill="currentColor" opacity=".5"/></svg></span></div>`;
  function tabs(on) {
    const t = [["play", "pad", "Play"], ["join", "qr", "Join"], ["profile", "person", "Profile"]];
    return `<div class="tabbar">${t.map(([k, i, l]) => `<div class="tab ${k === on ? "on" : ""}">${icon(i, 24, 2)}<span>${l}</span></div>`).join("")}</div><div class="homebar"></div>`;
  }

  /* The one shared game card. data-card = game id, or "icon:<icon>:<hue>" for a web-only game's icon chip. */
  function card(el) {
    const d = el.dataset;
    const [kind, ic, ih] = d.card.split(":");
    const hue = kind === "icon" ? ih : GAME_HUE[d.card];
    const tile = +(d.tile || 64);
    const lead = kind === "icon"
      ? `<span class="icn h-${hue}" style="width:${tile}px;height:${tile}px;border-radius:14px">${icon(ic, Math.round(tile * 0.44), 2.2)}</span>`
      : `<i data-art="${d.card}" data-tile="${tile}"></i>`;
    const chips = (d.chips || "").split("|").filter(Boolean).map((c, i) => {
      const cls = c.startsWith("!") ? "chip live" : c.startsWith("*") ? `chip hue h-${hue}` : "chip";
      return `<span class="${cls}">${c.replace(/^[!*]/, "")}</span>`;
    }).join("");
    let trail = `<i data-i="chev" data-s="18"></i>`;
    if (d.trail === "none") trail = "";
    else if (d.trail && d.trail.startsWith("btn:")) trail = `<button class="tonal h-${hue}" style="background:var(--hd);color:var(--text);min-height:40px">${d.trail.slice(4)}</button>`;
    const wide = d.wide !== undefined;
    if (wide) {
      const big = kind === "icon" ? `<span class="icn h-${hue}" style="width:100%;height:148px;border-radius:0">${icon(ic, 56, 2)}</span>` : `<span class="art h-${hue}" style="width:100%;height:148px;border-radius:0;overflow:hidden">${FELT[d.card] ? `<span style="display:block;width:100%;height:148px;overflow:hidden">${FELT[d.card](400).replace('width="400" height="400"', 'width="100%" height="148" preserveAspectRatio="xMidYMid slice"')}</span>` : art(d.card, 124)}</span>`;
      el.outerHTML = `<div class="gcard wide h-${hue}">${big}<div class="txt"><div class="rowx"><div class="grow"><div class="t">${d.title}</div><div class="s">${d.sub || ""}</div></div>${trail}</div>${chips ? `<div class="meta">${chips}</div>` : ""}</div></div>`;
      return;
    }
    el.outerHTML = `<div class="gcard h-${hue}${d.stack !== undefined ? " stacked" : ""}">${lead}<div class="grow"><div class="t">${d.title}</div>${d.sub ? `<div class="s">${d.sub}</div>` : ""}${chips ? `<div class="meta">${chips}</div>` : ""}</div>${d.stack !== undefined ? "" : `<span class="chev">${trail}</span>`}</div>`;
  }
  function hydrate(root) {
    root.querySelectorAll("i[data-card]").forEach(card);
    root.querySelectorAll("[data-sb]").forEach((el) => { el.outerHTML = SB; });
    root.querySelectorAll("[data-tabs]").forEach((el) => { el.outerHTML = tabs(el.dataset.tabs); });
    root.querySelectorAll("[data-home]").forEach((el) => { el.outerHTML = `<div class="homebar"></div>`; });
    root.querySelectorAll("i[data-i]").forEach((el) => { el.outerHTML = icon(el.dataset.i, +(el.dataset.s || 20), +(el.dataset.w || 2.2)); });
    root.querySelectorAll("i[data-art]").forEach((el) => {
      const tile = el.dataset.tile;
      const s = +(el.dataset.s || (tile ? Math.round(+tile * 0.74) : 64));
      const hue = GAME_HUE[el.dataset.art];
      const felt = !!FELT[el.dataset.art];
      if (tile === undefined) { el.outerHTML = art(el.dataset.art, s); return; }
      const t = +(tile || s);
      const radius = el.dataset.r || Math.round(t * 0.22);
      el.outerHTML = `<span class="art h-${hue}" style="width:${t}px;height:${t}px;border-radius:${radius}px;${felt ? "overflow:hidden;" : ""}">${art(el.dataset.art, felt ? t : s)}</span>`;
    });
    root.querySelectorAll("i[data-av]").forEach((el) => {
      const s = +(el.dataset.s || 32);
      const name = el.dataset.name || el.dataset.av;
      const hue = el.dataset.h || hueFor(name);
      if (el.dataset.av === "initial") { el.outerHTML = initialAv(name, s, hue); return; }
      el.outerHTML = avatar(el.dataset.av, s, hue, el.dataset.ring !== undefined ? "ring" : "");
    });
  }

  const KIND = { phone: [390, 844, 0.86], se: [375, 667, 0.86], web: [1280, 0, 0.5], web390: [390, 0, 0.86], tv: [1920, 1080, 0.42], sheet: [0, 0, 1] };
  function render() {
    document.querySelectorAll("template[data-pair]").forEach((tpl) => {
      const kind = tpl.dataset.kind || "phone";
      const [w, h, sc0] = KIND[kind];
      const sc = +(tpl.dataset.scale || sc0);
      const themes = tpl.dataset.only ? [tpl.dataset.only] : ["dark", "light"];
      const pair = document.createElement("section");
      pair.className = "pair";
      if (tpl.id) pair.id = tpl.id;
      pair.innerHTML = `<div class="cap">${tpl.dataset.pair}</div><div class="frames"></div>`;
      const frames = pair.querySelector(".frames");
      for (const th of themes) {
        const wrap = document.createElement("div");
        wrap.className = "frame-wrap";
        wrap.innerHTML = `<small>${th === "dark" ? "Dark" : "Light"}</small><div class="scale"><div class="inner t-${th}"></div></div>`;
        const inner = wrap.querySelector(".inner");
        inner.appendChild(tpl.content.cloneNode(true));
        hydrate(inner);
        const outer = wrap.querySelector(".scale");
        outer.dataset.sc = sc; outer.dataset.w = w; outer.dataset.h = h;
        if (kind === "tv") outer.style.borderRadius = "10px";
        if (kind === "web" || kind === "sheet") outer.style.borderRadius = "12px";
        frames.appendChild(wrap);
      }
      tpl.replaceWith(pair);
    });
    hydrate(document.body);
    size();
  }
  function size() {
    document.querySelectorAll(".scale").forEach((outer) => {
      const inner = outer.querySelector(".inner");
      const sc = +outer.dataset.sc;
      inner.style.transform = `scale(${sc})`;
      const el = inner.firstElementChild;
      const w = el ? el.offsetWidth : +outer.dataset.w;
      const h = el ? el.offsetHeight : +outer.dataset.h;
      outer.style.width = `${Math.ceil(w * sc)}px`;
      outer.style.height = `${Math.ceil(h * sc)}px`;
    });
  }
  window.AC = { size, art, avatar, icon, AV_NAMES, HUES, hueFor, GAME_HUE, ART_HUE, hydrate };
  document.addEventListener("DOMContentLoaded", () => { render(); if (document.fonts) document.fonts.ready.then(size); window.addEventListener("load", size); });
})();
