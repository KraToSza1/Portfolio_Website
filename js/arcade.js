// js/arcade.js - "INFERNO" - a complete retro FPS built from scratch.
// Raycast renderer (DDA, textured walls, sliding doors, sprite billboards,
// per-column z-clipping) + full game: title screen, 6 weapons (incl. BFG),
// 19 enemy types incl. a boss, themed props, secret alcoves, armor, themed floors, projectiles, barrels,
// keycards, auto + locked doors, pickups, particles, minimap, synth sound,
// score/tally screens, persistent hi-score, 5 themed levels.
// Gun viewmodels: procedural Doom-style weapons (pistol/shotgun/plasma/BFG).
// API: window.initArcade(id) / window.destroyArcade().
(function () {
  "use strict";

  // ============================ LEVELS ============================
  // walls: # brick · T tech · S slime · M metal · X exit(needs red key)
  //        D auto sliding door · G red-locked door · = blue-locked door
  //        + yellow-locked door
  // floor: . or space · ~ hazard(theme: toxic/lava) · @ / $ teleporter pair
  //        ! ambush trigger · ^ crusher · < / > lift pad pair
  // enemies: E imp · C caster · U brute · F wraith · R gunner · L lurker
  //          N nightmare · H hound · O ogre · J jelly · Z boss
  //          A arachnid · I cultist · V vulture · K knight · g egg · 1/2/3 minibosses
  // pickups: h health · v armor · a bullets · s shells · c cells · o rockets
  //          k RED key · b BLUE key · y YELLOW key
  //          W shotgun · Q plasma · Y BFG · n chainsaw · m rocket · e berserk
  //          p rapid-fire mod · x spread mod · l lifesteal mod · z mine pack
  //          B exploding barrel · props: t r i u f
  // Every level is checked by a flood fill before it ships: all keys, doors,
  // items and monsters reachable, the main route free of secrets, and enough
  // ammunition on the map for what lives there. Rows must all be one width.
  const LEVELS = [
    // A crashed-in supply base. Blue key in the cargo hold, red key behind the reactor, out through the airlock.
    {
      "name": "E1: STEEL HANGAR",
      "theme": "hangar",
      "par": 170,
      "rows": [
        "TTTTTTTTTTTTTTTTTTTXTTTTTTTTTTTTTTTTTTTT",
        "Tn.*.....r.T...............TE.T.....T.ET",
        "Tv.T.......T.R.........R...T..D..k..D..T",
        "TTTT...MM..T...MM.....MM...TA.TTT!TTT.AT",
        "T......MM..T...MM.....MM...TTTT.....TTTT",
        "T..a.......T......h...s....T.C.......C.T",
        "T.....E....T...............T....~~~....T",
        "T.MM......sT....E.....E....T...~MMM~...T",
        "T.MM..A....T...............T...~MMM~...T",
        "T......h...TTTTTTTTGTTTTTTTT....~~~....T",
        "T......E...T...............T...........T",
        "TTTTTDTTTTTT.M...........M.T.B...U...B.T",
        "T.......E..T......E........=...........T",
        "T.MM....MM.T...............T..h..a..s..T",
        "T..........T.....MMMMM.....TTTTTTTTTTTTT",
        "T...v......D..H..MMMMM..H..TTTTTTTEAETTT",
        "T.MM....MM.T...............TTTTTTTTDTTTT",
        "T......A...T......E...C....T..MM....MbMT",
        "T.h....s...T...............T..MM....M!MT",
        "TTTTDTTTTTTT.M...........M.T....r......T",
        "T........E.T......a.h......T.R...MM....T",
        "T..........TTTTTTTTDTTTTTTTT.....MM..R.T",
        "T..MM......T...............T.r.......r.T",
        "T..MM...B..D.W..A.....H....D...B.......T",
        "T.P......r.T...............T.......MM..T",
        "T......a...TTTTT*TTTTTTTTTTT.s.....MM.hT",
        "T..........TTTT.v.TTTTTTTTTT....a...a..T",
        "TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT"
      ]
    },
    // A drowned valley. Yellow key in the cult camp opens the sunken temple; the Swamp Lord holds the red key.
    {
      "name": "E2: THE BLACK MIRE",
      "theme": "swamp",
      "par": 230,
      "rows": [
        "SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS",
        "S.........SSS..h..t.....SSSS#....k....@#",
        "S.P.......SS...L.........SSS#..........#",
        "S....t....S......SS....L...S#..#....#..#",
        "S.........D......SS........S#..~....~..#",
        "S..a......S..t.......n....SS#..........#",
        "S......h..SS......E..s.t..SS#....1.....#",
        "S.........SSSS...E.......SSS#..........#",
        "SSSSSGSSSSSSSSSSSSSDSSSSSSSS#..#....#..#",
        "S.........SS...............S#.J......J.#",
        "X......$..S...J..a......L...#..........#",
        "S..h...s..S.................#...h..s...#",
        "S.........S....~~~~~~~~~....#..........#",
        "SSSSSSSSSSS....~.......~....#####D######",
        "S.........S..F.~..p.v..~.F..#..........#",
        "S.I..y..I.S....~...!...~....#.I......I.#",
        "S.........S....~~~~.~~~~....#...#..#...#",
        "S....f....D.................#..........#",
        "S.C.....s.S..t....s......t..+..........#",
        "S..##.....S...~~.......~~...#...#..#...#",
        "S..##..I..SS..~~...L...~~..S#.s......v.#",
        "S.a.......SSS...h.........SS#....h.....#",
        "SSSSSDSSSSSSSSSSSSSDSSSSSSSS############",
        "S..............~~..............SSSSSSSSS",
        "S..H....~~....~~~~.......g.....S......SS",
        "S.......~~.....~~...e..g.......*..l.s.SS",
        "S.~~...a..................A....S......SS",
        "S.~~~....H...~~~........g...s..SSSSSSSSS",
        "S..~..........~....h...........SSSSSSSSS",
        "SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS"
      ]
    },
    // A crypt. Blue key in the ossuary, plasma rifle and yellow key in the chapel, then the presses and the Bone Warden.
    {
      "name": "E3: BONE CATACOMBS",
      "theme": "dungeon",
      "par": 290,
      "rows": [
        "###################X####################",
        "#@.*.........#............#.y....c.....#",
        "####.K....u..#.M...k....M.#...C....C...#",
        "#....b.......#.M........M.########D#####",
        "#..A......A..#.F........F.####.MMM.#####",
        "#..##....##..#.....2......#N.D.MQM.D.O##",
        "#..##....##..#.I........I.####.M!M.#####",
        "#............#..M......M..#............#",
        "#.H........H.#...h....s...#.MM......MM.#",
        "#............######D#######....c.......#",
        "#..##....##..#####....#####.MM......MM.#",
        "#..##.i..##..#####^^^^#####............#",
        "#.....I......#####....#####.MM..F...MM.#",
        "#....E..E....#####^^^^#####............#",
        "#.a...s....h.#####....#####..I..h...I..#",
        "#............#####....#####............#",
        "######D############+#############=######",
        "######.###I.##.A###.###A.###.I###.######",
        "######.###D####D###.###D#####D###.######",
        "#............#............#............#",
        "#....E..a....!....H..s....!.....E..h...#",
        "#..A.........#.......I....#.........A..#",
        "##########D####D###.###D#####D##########",
        "##########H.##.E###.###E.###.H##########",
        "###################D####################",
        "#..........#...............#############",
        "#..MM...s..#..i.........i..##.........##",
        "#..E...E...D...............##.$..l..v.##",
        "#.z....MM..#......a.h......##....c..c.##",
        "#......MM.h#.......P.......##.........##",
        "#.a........#...............#############",
        "########################################"
      ]
    },
    // A foundry. A lift reaches the control room (blue key, rockets); the Slag Titan holds the red key in the furnace core.
    {
      "name": "E4: SLAG FOUNDRY",
      "theme": "foundry",
      "par": 330,
      "rows": [
        "MMMMMXMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM",
        "M.........M.................M.h......v.M",
        "M..H...H..M..MMM..C..MMM....M....k.....M",
        "M^^^^^^^^^M.....m..b........M..........M",
        "M.........M..R...........R..M.~~....~~.M",
        "M^^^^^^^^^M......K..........M.~~....~~.M",
        "M.........M....MM.....MM....M..........M",
        "M^^^^^^^^^M.>...............M....3.....M",
        "M.........M......c...h...s..M..........M",
        "M....K....M.................M.~~....~~.M",
        "MMMMMGMMMMMMMMMMMMMMMMMMMMMMM.~~....~~.M",
        "M.........M<......~~~.......M..........M",
        "M..MM.....M.......~~~...N...M..U....U..M",
        "M..MM..a..M...E.........E...M..........M",
        "M.........M.......~~~.......M..M....M..M",
        "M.........M..B....~~~....R..M.R......R.M",
        "M.P.......D.......~~~.......=..........M",
        "M.........M..E....~~~....R..M..M....M..M",
        "M....B....M.......~~~..B....M.h......s.M",
        "M..MM.....M...H.........H...M....o.....M",
        "M..MM..h..M.......~~~.......M.c......c.M",
        "M.........M..s.h..~~~....a..M..........M",
        "MMMMMDMMMMMMMMDMMMMMMMMMDMMMMMMMMMMMMMMM",
        "M.........M........h........M..........M",
        "M.MM...s..M..~~~.....~~~....M..MM..MM..M",
        "M.MM......M..~~~..O..~~~..N.M..MM..MM..M",
        "M.........D......~.~........D..........M",
        "M..E.U.E..M..H...~e~....H...M.I..K...I.M",
        "M.........M......~.~........M..........M",
        "M.v..a..z.%..~~~.....~~~..O.M.o.#####..M",
        "M.........M..~~~..o..~~~....M...*.x.#.hM",
        "MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM"
      ]
    },
    // The last climb. Both vault keys open the gate, the BFG waits behind it, and the Cinder King beyond. No exit: kill him.
    {
      "name": "E5: THRONE OF CINDER",
      "theme": "throne",
      "par": 400,
      "rows": [
        "########################################",
        "#######..........................#######",
        "######....V..................V....######",
        "#####.....#..................#.....#####",
        "####......#........Z.........#......####",
        "####...~~......................~~...####",
        "####...~~......#........#......~~...####",
        "####................................####",
        "####...~~......#........#......~~...####",
        "####...~~......................~~...####",
        "#####.....#..................#.....#####",
        "######...h......c......c......h...######",
        "#######..........................#######",
        "###################++###################",
        "################.c....h.################",
        "################..Y..c..################",
        "###################==###################",
        "#..........#...E........E...#..........#",
        "#.O......I.#.#..~......~..#.#.R..~~..R.#",
        "#..##..##..#....~..K...~....#....~~....#",
        "#...E..E...#.#..~......~..#.#...I..I...#",
        "#.b........D..H....N.....H..D........y.#",
        "#..........#.#..~......~..#.#..........#",
        "#..##..##..#....~...K..~....#....~~....#",
        "#.N..h...I.#.#..~......~..#.#.V..~~..K.#",
        "#..........#..I..........I..#...s..c...#",
        "###################DD###################",
        "#..........#................#..........#",
        "#.s..c..o..#..f..........f..#.h..h..v..#",
        "#..........D................D..........#",
        "#.MM....MM.#......a..h......#.MM....MM.#",
        "####.s...v.#.......P........#.z..o...e.#",
        "#l.*....a..#................#..........#",
        "########################################"
      ]
    }
  ];
  const WALLS = { "#": 1, "T": 2, "S": 3, "M": 4, "X": 5, "D": 6, "G": 7, "*": 8, "%": 9, "=": 10, "+": 11 };
  const DOOR_SPEED = 2.2;   // openness units per second
  const DOOR_HOLD = 4;      // seconds a door stays open
  let diff = 1; // 0 recruit / 1 normal / 2 nightmare
  const DIFF_NAMES = ["RECRUIT", "NORMAL", "NIGHTMARE"];
  const DIFF_MUL  = [0.75, 1.0, 1.35]; // hp/dmg scale

  // ---- daily challenge / deterministic RNG ----
  let dailyMode = false, dailySeed = 0;
  function todaySeed() {
    const d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }
  // small deterministic PRNG (mulberry32) - used only for daily enemy jitter
  function seededRng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ============================ CONFIG ============================
  // Base ("chrome") space: HUD/menus are authored in 320x200 coordinates and
  // drawn through a scale transform. The 3D view renders at SCALE x that -
  // up to 960x600 - chosen from the display and stepped down automatically
  // if the device can't keep up.
  const BW = 320, BH = 200, BHUD = 36, VIEW_B = BH - BHUD;
  let SCALE = 2, W = BW * 2, H = BH * 2, VIEW_H = VIEW_B * 2;
  const FOV_PLANE = 0.66;
  const TEX = 128; // art is authored in 64-space and rendered at 2x

  const WEAPONS = [
    { name: "PISTOL",   ammo: "bullets", rate: 0.32, pellets: 1, spread: 0.012, dmg: [12, 18],  kick: 4,  color: "#ffe6a0" },
    { name: "SHOTGUN",  ammo: "shells",  rate: 0.95, pellets: 6, spread: 0.085, dmg: [8, 13],   kick: 9,  color: "#ffd07a" },
    { name: "PLASMA",   ammo: "cells",   rate: 0.15, proj: true, cost: 1,  dmg: [18, 26],  kick: 2,  color: "#9fe8ff" },
    { name: "BFG",      ammo: "cells",   rate: 1.35, proj: true, cost: 40, bfg: true, dmg: [90, 130], splash: 2.8, kick: 16, color: "#7dff9a" },
    { name: "CHAINSAW", ammo: "none",    rate: 0.12, melee: true, range: 1.15, dmg: [18, 28],  kick: 2,  color: "#88cc44" },
    { name: "ROCKET",   ammo: "rockets", rate: 0.90, proj: true, cost: 1, rocket: true, dmg: [55, 80], splash: 2.2, kick: 12, color: "#ff7722" }
  ];

  const ETYPES = {
    imp:    { hp: 30,  sp: 1.7,  scale: 1.0,  mdmg: [8, 14],  mrange: 1.05, score: 100,
              pal: { body: "#7a2d1c", skin: "#8f3a24", eye: "#ffe14a" } },
    caster: { hp: 24,  sp: 1.3,  scale: 0.95, mdmg: [6, 10],  mrange: 0.9,  score: 150,
              ranged: { cd: 1.7, speed: 4.2, dmg: [10, 16], hold: 4.2 },
              pal: { body: "#3a2050", skin: "#5a3a80", eye: "#c88aff" } },
    brute:  { hp: 90,  sp: 1.05, scale: 1.28, mdmg: [18, 26], mrange: 1.15, score: 250,
              pal: { body: "#2f4032", skin: "#48604a", eye: "#a6ffbf" } },
    wraith: { hp: 16,  sp: 2.7,  scale: 0.9,  mdmg: [6, 10],  mrange: 0.95, score: 150, ghost: true,
              pal: { body: "#3e5a6e", skin: "#7da8c0", eye: "#d5f4ff" } },
    gunner: { hp: 40,  sp: 1.4,  scale: 1.05, mdmg: [6, 10],  mrange: 0.9,  score: 200,
              ranged: { cd: 1.15, speed: 7, dmg: [6, 10], hold: 5.5 },
              pal: { body: "#4a3a20", skin: "#8a6b3a", eye: "#ffb04a" } },
    lurker: { hp: 22,  sp: 3.1,  scale: 0.85, mdmg: [10, 16], mrange: 0.85, score: 175,
              pal: { body: "#1a2a18", skin: "#3a5a32", eye: "#9dff7a" } },
    nightmare: { hp: 110, sp: 1.15, scale: 1.35, mdmg: [16, 24], mrange: 1.2, score: 320,
              ranged: { cd: 2.1, speed: 3.6, dmg: [12, 18], hold: 5.0 },
              pal: { body: "#2a1038", skin: "#5a2080", eye: "#ff66cc" } },
    hound:  { hp: 18,  sp: 3.6,  scale: 0.78, mdmg: [8, 14],  mrange: 0.95, score: 140,
              pal: { body: "#4a2010", skin: "#7a3a18", eye: "#ff9040" } },
    ogre:   { hp: 140, sp: 0.9,  scale: 1.45, mdmg: [20, 28], mrange: 1.25, score: 350,
              pal: { body: "#3a3020", skin: "#6a5840", eye: "#ffe08a" } },
    jelly:  { hp: 36,  sp: 1.1,  scale: 0.92, mdmg: [6, 10],  mrange: 0.85, score: 180, hover: 0.13,
              ranged: { cd: 1.4, speed: 3.2, dmg: [8, 14], hold: 4.0 },
              pal: { body: "#1a4030", skin: "#3a9060", eye: "#b0ff80" } },
    arachnid: { hp: 20, sp: 3.4, scale: 0.72, mdmg: [7, 12], mrange: 0.8, score: 130,
              pal: { body: "#3a1018", skin: "#6a2030", eye: "#ff4060" } },
    cultist: { hp: 48, sp: 1.35, scale: 1.0, mdmg: [8, 12], mrange: 0.95, score: 190,
              ranged: { cd: 1.6, speed: 5.0, dmg: [9, 14], hold: 5.0 },
              pal: { body: "#2a1828", skin: "#5a3048", eye: "#ff90c0" } },
    vulture: { hp: 28, sp: 2.9, scale: 0.88, mdmg: [7, 11], mrange: 0.9, score: 160, ghost: true,
              pal: { body: "#3a2a18", skin: "#6a4a28", eye: "#ffd070" } },
    knight: { hp: 160, sp: 0.85, scale: 1.4, mdmg: [18, 26], mrange: 1.2, score: 380,
              pal: { body: "#2a3038", skin: "#5a6878", eye: "#8ad8ff" } },
    boss:      { hp: 480, sp: 0.95, scale: 2.15, mdmg: [22, 30], mrange: 1.4,  score: 1000, boss: true,
              ranged: { cd: 1.5, speed: 4.6, dmg: [12, 18], hold: 7, burst: 3 },
              pal: { body: "#5a1010", skin: "#8a1f14", eye: "#ffd75e" } },
    egg:       { hp: 12,  sp: 0,    scale: 0.6,  mdmg: [0, 0],   mrange: 0,    score: 50,
              pal: { body: "#c8b898", skin: "#e0d0a8", eye: "#88aa44" } },
    swampLord: { hp: 160, sp: 0.85,  scale: 1.4, mdmg: [16, 24], mrange: 1.2, score: 500, miniboss: true, title: "SWAMP LORD",
              ranged: { cd: 1.8, speed: 3.5, dmg: [14, 20], hold: 4.5 },
              pal: { body: "#1a4020", skin: "#3a6840", eye: "#88ff66" } },
    boneWarden:{ hp: 200, sp: 0.85, scale: 1.4,  mdmg: [18, 26], mrange: 1.2,  score: 500, miniboss: true, title: "BONE WARDEN", shield: true,
              pal: { body: "#3a3028", skin: "#6a5838", eye: "#88ccff" } },
    slagTitan: { hp: 250, sp: 1.0,  scale: 1.5,  mdmg: [20, 30], mrange: 1.3,  score: 500, miniboss: true, title: "SLAG TITAN",
              ranged: { cd: 1.8, speed: 4.0, dmg: [15, 22], hold: 5.0 },
              pal: { body: "#4a2010", skin: "#7a3818", eye: "#ff8844" } }
  };
  const ECHARS = {
    E: "imp", C: "caster", U: "brute", Z: "boss", F: "wraith", R: "gunner",
    L: "lurker", N: "nightmare", H: "hound", O: "ogre", J: "jelly",
    A: "arachnid", I: "cultist", V: "vulture", K: "knight",
    g: "egg", "1": "swampLord", "2": "boneWarden", "3": "slagTitan"
  };

  // ============================ AUDIO (synth) ============================
  let actx = null;
  function audio() {
    if (window.__RVDW_MUTED) return null;
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { actx = new AC(); } catch (e) { return null; }
    }
    if (actx.state === "suspended") { try { actx.resume(); } catch (e) {} }
    return actx;
  }
  function tone(f0, f1, dur, type, vol) {
    const a = audio(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || "square";
    o.frequency.setValueAtTime(f0, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), a.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.08, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + dur + 0.02);
  }
  function noiseBurst(dur, vol, cutoff) {
    const a = audio(); if (!a) return;
    const len = (a.sampleRate * dur) | 0;
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = cutoff || 900;
    const g = a.createGain(); g.gain.value = vol || 0.12;
    src.connect(f); f.connect(g); g.connect(a.destination);
    src.start();
  }
  const SFX = {
    // punchy gunshots: sharp crack (noise) + tonal snap + low thump for body
    pistol:  function () { noiseBurst(0.05, 0.24, 3400); tone(520, 110, 0.07, "square", 0.16); tone(150, 45, 0.08, "sine", 0.14); },
    shotgun: function () { noiseBurst(0.10, 0.42, 3200); noiseBurst(0.34, 0.34, 1300); tone(95, 38, 0.30, "triangle", 0.24); },
    plasma:  function () { tone(880, 230, 0.13, "sawtooth", 0.16); tone(1500, 500, 0.07, "square", 0.08); },
    bfg:     function () { noiseBurst(0.22, 0.55, 900); tone(70, 40, 0.55, "sawtooth", 0.35); tone(180, 90, 0.4, "square", 0.2); tone(40, 30, 0.7, "triangle", 0.28); },
    hurt:    function () { tone(180, 55, 0.24, "sawtooth", 0.13); noiseBurst(0.08, 0.08, 1200); },
    edie:    function () { tone(300, 42, 0.34, "square", 0.11); noiseBurst(0.18, 0.09, 700); },
    boom:    function () { noiseBurst(0.55, 0.34, 520); tone(85, 28, 0.5, "sine", 0.26); tone(200, 40, 0.3, "sawtooth", 0.12); },
    pickup:  function () { tone(620, 990, 0.1, "sine", 0.09); },
    key:     function () { tone(520, 780, 0.12, "sine", 0.1); tone(780, 1170, 0.14, "sine", 0.07); },
    nokey:   function () { tone(120, 110, 0.16, "square", 0.09); },
    switch:  function () { tone(240, 360, 0.05, "square", 0.07); noiseBurst(0.03, 0.05, 2600); },
    fireball:function () { tone(440, 150, 0.18, "sawtooth", 0.08); },
    roar:    function () { tone(95, 38, 0.8, "sawtooth", 0.2); noiseBurst(0.6, 0.14, 380); tone(60, 30, 0.7, "sine", 0.18); },
    empty:    function () { tone(90, 80, 0.05, "square", 0.06); },
    step:     function () {},
    chainsaw: function () { noiseBurst(0.08, 0.28, 2800); tone(280, 220, 0.08, "sawtooth", 0.12); },
    rocket:   function () { noiseBurst(0.14, 0.40, 2000); tone(130, 52, 0.22, "sine", 0.24); tone(80, 38, 0.28, "sawtooth", 0.14); },
    teleport: function () { tone(440, 1200, 0.18, "sine", 0.13); tone(880, 440, 0.12, "square", 0.07); },
    buzz:     function () { noiseBurst(0.06, 0.18, 3200); tone(320, 260, 0.06, "square", 0.08); },
    dash:     function () { noiseBurst(0.12, 0.16, 1800); tone(240, 520, 0.1, "sine", 0.05); },
    tick:     function () { tone(1500, 950, 0.03, "square", 0.03); },
    kill:     function () { tone(700, 1400, 0.07, "triangle", 0.06); }
  };

  // ============================ ART (procedural) ============================
  // art is authored in 64-unit space but rasterized at TEX (128) resolution -
  // the 2x oversampling is what keeps walls/sprites clean at high render scale
  function mkTex(size, draw) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    g.scale(size / 64, size / 64);
    draw(g);
    return c;
  }
  // raw-pixel-space copy helpers (NOT via mkTex - that would re-scale the art)
  function darken(tex) {
    const c = document.createElement("canvas");
    c.width = c.height = tex.width;
    const g = c.getContext("2d");
    g.drawImage(tex, 0, 0);
    g.fillStyle = "rgba(0,0,0,0.36)";
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }
  // subtle top-light / bottom-shade - sells depth on flat procedural walls
  function polish(tex) {
    const g = tex.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    const gr = g.createLinearGradient(0, 0, 0, tex.height);
    gr.addColorStop(0,   "rgba(255,255,255,0.07)");
    gr.addColorStop(0.5, "rgba(255,255,255,0)");
    gr.addColorStop(1,   "rgba(0,0,0,0.28)");
    g.fillStyle = gr;
    g.fillRect(0, 0, tex.width, tex.height);
    return tex;
  }
  function buildTextures() {
    const brick = mkTex(TEX, function (g) {
      g.fillStyle = "#4a1f16"; g.fillRect(0, 0, TEX, TEX);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const off = (y % 2) * 8;
        g.fillStyle = ["#6b2a1c", "#75301f", "#61261a", "#70392a"][(x + y * 3) % 4];
        g.fillRect(x * 16 + off - 8, y * 16, 15, 15);
      }
      g.fillStyle = "rgba(0,0,0,.35)";
      for (let y = 0; y < 4; y++) g.fillRect(0, y * 16 + 15, 64, 1);
      speckle(g, 42, 80, ["#3a150e", "#8a4530", "#2a0f0a", "#93503a"], 1, 2.5);
    });
    const tech = mkTex(TEX, function (g) {
      g.fillStyle = "#1a2236"; g.fillRect(0, 0, TEX, TEX);
      g.fillStyle = "#232c47"; g.fillRect(4, 4, 56, 56);
      g.fillStyle = "#2c3a5e"; g.fillRect(8, 8, 48, 20);
      g.fillStyle = "#ffd75e"; g.fillRect(8, 32, 48, 3);
      g.fillStyle = "#8ad8ff"; g.fillRect(12, 42, 8, 8); g.fillRect(28, 42, 8, 8); g.fillRect(44, 42, 8, 8);
      speckle(g, 91, 36, ["#101624", "#324260", "#0c1020"], 1, 2);
    });
    const slime = mkTex(TEX, function (g) {
      g.fillStyle = "#242e24"; g.fillRect(0, 0, TEX, TEX);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = ["#2e402c", "#39543a", "#1d271d", "#456349"][i % 4];
        const s = 4 + (i * 7) % 12;
        g.fillRect((i * 23) % TEX, (i * 41) % TEX, s, s);
      }
      g.fillStyle = "rgba(90,200,120,.25)";
      for (let i = 0; i < 6; i++) g.fillRect((i * 31) % 64, (i * 17) % 64, 3, 10 + (i * 5) % 12);
      speckle(g, 7, 70, ["#557a50", "#1a231a", "#6a9660", "#131a13"], 1, 2.2);
    });
    const metal = mkTex(TEX, function (g) {
      g.fillStyle = "#20242e"; g.fillRect(0, 0, TEX, TEX);
      for (let x = 0; x < 4; x++) {
        g.fillStyle = x % 2 ? "#272c38" : "#1b1f28";
        g.fillRect(x * 16, 0, 16, TEX);
        g.fillStyle = "#3a4254"; g.fillRect(x * 16, 0, 1, TEX);
      }
      g.fillStyle = "#4a5468";
      for (let i = 0; i < 8; i++) g.fillRect(6 + (i % 4) * 16, 8 + ((i / 4) | 0) * 44, 3, 3);
      speckle(g, 133, 55, ["#12151d", "#556077", "#0e1118"], 1, 2);
    });
    const exit = mkTex(TEX, function (g) {
      g.fillStyle = "#0c0d12"; g.fillRect(0, 0, TEX, TEX);
      g.strokeStyle = "#ffd75e"; g.lineWidth = 4; g.strokeRect(4, 4, 56, 56);
      g.fillStyle = "#ffd75e";
      g.font = "bold 16px monospace"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("EXIT", 32, 24);
      g.fillStyle = "#8ad8ff"; g.fillRect(20, 38, 24, 14);
      g.fillStyle = "#0c0d12"; g.fillRect(29, 41, 6, 8); // keyhole
    });
    const door = mkTex(TEX, function (g) {
      g.fillStyle = "#20303f"; g.fillRect(0, 0, 64, 64);
      g.fillStyle = "#2c4356"; g.fillRect(3, 2, 58, 60);
      g.fillStyle = "#12202b"; g.fillRect(30, 2, 4, 60);      // centre seam (slides apart)
      g.fillStyle = "#8ad8ff"; g.fillRect(8, 8, 48, 4);       // hazard stripe
      g.fillStyle = "#12202b";
      for (let i = 0; i < 6; i++) g.fillRect(10 + i * 8, 8, 4, 4);
      g.fillStyle = "#8ad8ff";                                 // arrows pointing to seam
      g.beginPath(); g.moveTo(20, 34); g.lineTo(26, 30); g.lineTo(26, 38); g.fill();
      g.beginPath(); g.moveTo(44, 34); g.lineTo(38, 30); g.lineTo(38, 38); g.fill();
      g.fillStyle = "#3a5568"; g.fillRect(3, 2, 58, 2); g.fillRect(3, 58, 58, 2);
    });
    const gold = mkTex(TEX, function (g) { // RED-locked door (needs red keycard)
      g.fillStyle = "#2a0e0c"; g.fillRect(0, 0, 64, 64);
      g.fillStyle = "#5e1a16"; g.fillRect(3, 2, 58, 60);
      g.fillStyle = "#8a2a22"; g.fillRect(6, 6, 52, 52);
      g.fillStyle = "#1a0806"; g.fillRect(30, 2, 4, 60);      // seam
      g.fillStyle = "#ff6a5e"; g.fillRect(8, 8, 48, 4);
      // big keyhole medallion
      g.fillStyle = "#ff6a5e"; g.beginPath(); g.arc(32, 32, 10, 0, 7); g.fill();
      g.fillStyle = "#1a0806"; g.beginPath(); g.arc(32, 30, 3.5, 0, 7); g.fill();
      g.fillRect(30, 30, 4, 10);
    });
    const secret = mkTex(TEX, function (g) {
      g.drawImage(brick, 0, 0);
      g.fillStyle = "rgba(255,215,94,0.18)";
      g.fillRect(30, 8, 4, 48);
      g.fillStyle = "rgba(0,0,0,0.2)";
      g.fillRect(28, 20, 2, 24); g.fillRect(34, 20, 2, 24);
    });
    // colored locked doors (blue / yellow) - same slab as gold but tinted
    function lockedDoor(base, trim, gem, dark) {
      return mkTex(TEX, function (g) {
        g.fillStyle = dark; g.fillRect(0, 0, 64, 64);
        g.fillStyle = base; g.fillRect(3, 2, 58, 60);
        g.fillStyle = dark; g.fillRect(30, 2, 4, 60);          // seam
        g.fillStyle = trim; g.fillRect(8, 8, 48, 4);
        g.fillStyle = trim; g.beginPath(); g.arc(32, 32, 10, 0, 7); g.fill();
        g.fillStyle = gem;  g.beginPath(); g.arc(32, 30, 4, 0, 7); g.fill();
        g.fillStyle = dark; g.fillRect(30, 30, 4, 10);
        g.fillStyle = trim; g.fillRect(3, 2, 58, 2); g.fillRect(3, 58, 58, 2);
      });
    }
    const blueDoor   = lockedDoor("#1a2c48", "#5aa0e8", "#d5f0ff", "#0c1626");
    const yellowDoor = lockedDoor("#4a4210", "#ffe14a", "#fff8c0", "#20200a");
    const crackedBrick = mkTex(TEX, function (g) {
      g.drawImage(brick, 0, 0);
      // cracks overlaid on brick
      g.strokeStyle = "#110602"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(12, 6); g.lineTo(22, 24); g.lineTo(15, 40); g.stroke();
      g.beginPath(); g.moveTo(42, 4); g.lineTo(48, 22); g.lineTo(40, 36); g.stroke();
      g.beginPath(); g.moveTo(26, 32); g.lineTo(34, 52); g.lineTo(28, 62); g.stroke();
      g.strokeStyle = "rgba(200,80,40,0.35)"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(10, 10); g.lineTo(20, 22); g.stroke();
      g.beginPath(); g.moveTo(44, 6); g.lineTo(50, 18); g.stroke();
      g.fillStyle = "rgba(0,0,0,0.25)";
      g.fillRect(18, 20, 3, 12); g.fillRect(44, 18, 3, 10);
    });
    const light = [null, brick, tech, slime, metal, exit, door, gold, secret, crackedBrick, blueDoor, yellowDoor].map(function (t) { return t && polish(t); });
    return { light: light, dark: [null].concat(light.slice(1).map(darken)) };
  }

  // ============================ MONSTER ART ============================
  // Every monster is painted in code, in the same 64-unit space as the rest of
  // the art: feet on y = 60, light from the upper left, and a dark ink line
  // round each form so it reads against any wall. Each type has its own
  // drawing; nothing is a recolour of something else.
  const SPR = (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches) ? 160 : 256;
  const INK = "rgba(10,5,8,0.88)";
  const BONE = "#e6dcc2";
  const TAU = 6.2832;
  let mDead = false;               // true while a corpse is painted: eyes go dark, glows go out

  // lighter (k > 0) or darker (k < 0) version of a #rrggbb colour
  function mTint(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16 & 255, gg = n >> 8 & 255, b = n & 255;
    if (k < 0) { const f = 1 + k; r *= f; gg *= f; b *= f; }
    else { r += (255 - r) * k; gg += (255 - gg) * k; b += (255 - b) * k; }
    return "rgb(" + (r | 0) + "," + (gg | 0) + "," + (b | 0) + ")";
  }
  function mRgba(hex, a) { return "rgba(" + hexRgb(hex) + "," + a + ")"; }
  function mInk(g) { g.lineWidth = 0.7; g.strokeStyle = INK; g.stroke(); }

  // a rounded mass: highlight, body colour, shadowed rim
  function mBall(g, cx, cy, rx, ry, col, rot, noInk) {
    g.save();
    g.translate(cx, cy);
    if (rot) g.rotate(rot);
    g.save();
    g.scale(1, ry / rx);
    const gr = g.createRadialGradient(-rx * 0.34, -rx * 0.42, rx * 0.06, 0, 0, rx * 1.04);
    gr.addColorStop(0, mTint(col, 0.44)); gr.addColorStop(0.42, col); gr.addColorStop(1, mTint(col, -0.64));
    g.fillStyle = gr;
    g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill();
    g.restore();
    if (!noInk) { g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); mInk(g); }
    g.restore();
  }
  // a limb: a tapered capsule shaded across its width like a cylinder
  function mLimb(g, x0, y0, x1, y1, w0, w1, col) {
    const a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a), ny = Math.cos(a);
    const lit = (nx * -0.6 + ny * -0.8) >= 0 ? 1 : -1;
    const gr = g.createLinearGradient(x0 + nx * w0 * lit, y0 + ny * w0 * lit, x0 - nx * w0 * lit, y0 - ny * w0 * lit);
    gr.addColorStop(0, mTint(col, 0.32)); gr.addColorStop(0.42, col); gr.addColorStop(1, mTint(col, -0.62));
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x0 + nx * w0, y0 + ny * w0);
    g.lineTo(x1 + nx * w1, y1 + ny * w1);
    g.arc(x1, y1, w1, a + Math.PI / 2, a - Math.PI / 2, true);
    g.lineTo(x0 - nx * w0, y0 - ny * w0);
    g.arc(x0, y0, w0, a - Math.PI / 2, a + Math.PI / 2, true);
    g.closePath(); g.fill(); mInk(g);
  }
  // any outline, filled light at the top and dark at the bottom
  function mFill(g, y0, y1, col, path, ink) {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, mTint(col, 0.3)); gr.addColorStop(0.5, col); gr.addColorStop(1, mTint(col, -0.58));
    g.fillStyle = gr;
    g.beginPath(); path(); g.closePath(); g.fill();
    if (ink !== false) mInk(g);
  }
  function mPoly(g, pts, col, ink) {
    let y0 = 99, y1 = -99;
    for (let i = 0; i < pts.length; i++) { if (pts[i][1] < y0) y0 = pts[i][1]; if (pts[i][1] > y1) y1 = pts[i][1]; }
    mFill(g, y0, y1, col, function () {
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    }, ink);
  }
  function mLine(g, pts, col, w) {
    g.strokeStyle = col; g.lineWidth = w;
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.stroke();
  }
  // a horn, tusk, spine or tail: wide at (x, y), curving to a point at (tx, ty)
  function mHorn(g, x, y, tx, ty, w, bend, col) {
    const a = Math.atan2(ty - y, tx - x), nx = -Math.sin(a), ny = Math.cos(a);
    const mx = (x + tx) / 2 + nx * bend, my = (y + ty) / 2 + ny * bend;
    mFill(g, Math.min(y, ty) - 1, Math.max(y, ty) + 1, col, function () {
      g.moveTo(x + nx * w, y + ny * w);
      g.quadraticCurveTo(mx + nx * w * 0.6, my + ny * w * 0.6, tx, ty);
      g.quadraticCurveTo(mx - nx * w * 0.6, my - ny * w * 0.6, x - nx * w, y - ny * w);
    });
  }
  function mGlow(g, x, y, r, rgb, a) {
    if (mDead) return;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, "rgba(" + rgb + "," + a + ")");
    gr.addColorStop(0.4, "rgba(" + rgb + "," + (a * 0.38).toFixed(3) + ")");
    gr.addColorStop(1, "rgba(" + rgb + ",0)");
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  // a glowing eye: halo, lit iris, slit pupil, a glint
  function mEye(g, x, y, r, col, slit) {
    g.fillStyle = "#0a0406";
    g.beginPath(); g.ellipse(x, y, r * 1.28, r * 1.08, 0, 0, TAU); g.fill();
    if (mDead) { mLine(g, [[x - r, y], [x + r, y]], "#3a2a2c", 0.5); return; }
    mGlow(g, x, y, r * 3.4, hexRgb(col), 0.5);
    const gr = g.createRadialGradient(x - r * 0.2, y - r * 0.25, 0, x, y, r);
    gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.35, mTint(col, 0.4)); gr.addColorStop(1, col);
    g.fillStyle = gr;
    g.beginPath(); g.ellipse(x, y, r, r * 0.84, 0, 0, TAU); g.fill();
    if (slit !== false) { g.fillStyle = "#14060a"; g.beginPath(); g.ellipse(x, y, r * 0.2, r * 0.7, 0, 0, TAU); g.fill(); }
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.beginPath(); g.arc(x - r * 0.36, y - r * 0.32, r * 0.2, 0, TAU); g.fill();
  }
  // a mouth: a dark cavity, with fangs top and bottom once it opens
  function mMouth(g, x, y, rx, ry, n) {
    g.fillStyle = "#120406";
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
    if (ry > 2.3) { g.fillStyle = "#8a1620"; g.beginPath(); g.ellipse(x, y + ry * 0.45, rx * 0.55, ry * 0.4, 0, 0, TAU); g.fill(); }
    if (!n) return;
    g.fillStyle = "#f2ead6";
    const w = rx * 1.7 / n, x0 = x - rx * 0.85, h = Math.max(1, ry * 0.75);
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const cx = x0 + i * w, dy = ry * Math.sqrt(Math.max(0, 1 - Math.pow((cx + w / 2 - x) / rx, 2)));
      g.moveTo(cx, y - dy); g.lineTo(cx + w / 2, y - dy + h); g.lineTo(cx + w, y - dy);
      if (ry > 2.3) { g.moveTo(cx + w * 0.25, y + dy); g.lineTo(cx + w * 0.7, y + dy - h * 0.8); g.lineTo(cx + w * 1.15, y + dy); }
    }
    g.fill();
  }
  // n claws fanned round direction a (radians) from a hand or foot
  function mClaws(g, x, y, a, n, len, col) {
    for (let i = 0; i < n; i++) {
      const an = a + (i - (n - 1) / 2) * 0.42, c = Math.cos(an), s = Math.sin(an);
      mPoly(g, [[x - s * 0.75, y + c * 0.75], [x + c * len, y + s * len], [x + s * 0.75, y - c * 0.75]], col);
    }
  }
  function mShadow(g, w, off) {
    if (off) return;
    g.fillStyle = "rgba(0,0,0,0.4)";
    g.beginPath(); g.ellipse(32, 61.2, w, 2.6, 0, 0, TAU); g.fill();
  }
  // a molten seam: soft glow, hot line, white core
  function mCrack(g, pts, col) {
    if (mDead) { mLine(g, pts, "#1a0c08", 0.9); return; }
    mLine(g, pts, mRgba(col, 0.32), 2.6);
    mLine(g, pts, col, 1.0);
    mLine(g, pts, "rgba(255,246,220,0.9)", 0.35);
  }
  // a blade from a grip at (x, y) pointing along a
  function mBlade(g, x, y, a, len, w, col) {
    const c = Math.cos(a), s = Math.sin(a), nx = -s, ny = c;
    mPoly(g, [[x + nx * w, y + ny * w], [x + c * len * 0.86 + nx * w, y + s * len * 0.86 + ny * w],
              [x + c * len, y + s * len], [x + c * len * 0.86 - nx * w, y + s * len * 0.86 - ny * w],
              [x - nx * w, y - ny * w]], col);
    mLine(g, [[x + c * 1.5, y + s * 1.5], [x + c * len * 0.9, y + s * len * 0.9]], "rgba(255,255,255,0.5)", 0.35);
    mLimb(g, x + nx * w * 2.6, y + ny * w * 2.6, x - nx * w * 2.6, y - ny * w * 2.6, 0.9, 0.9, "#8a6a2a");   // guard
  }

  // Shared two-legged frame: legs, torso and arms in one of three poses.
  // Returns where the hands ended up so each monster can add its own face,
  // claws and kit. o.atk === "low" keeps the arms down while attacking.
  function mBiped(g, o, pose) {
    const st = pose === 1 ? 1 : 0, atk = pose === 2;
    const cx = 32, hipY = o.hipY, lw = o.legW, sp = o.stance, ft = 59.4;
    const kneeY = (hipY + ft) / 2;
    const footCol = o.foot || mTint(o.body, -0.4);
    const leg = function (s, sw) {
      const fx = cx + s * sp, kx = fx + sw;
      mLimb(g, cx + s * sp * 0.55, hipY, kx, kneeY, lw, lw * 0.84, o.body);
      mLimb(g, kx, kneeY, fx + sw * 0.35, ft - 1.6, lw * 0.82, lw * 0.64, o.body);
      mBall(g, fx + sw * 0.35 + s * lw * 0.35, ft, lw * 1.15, lw * 0.56, footCol);
    };
    leg(-1, st ? 2.3 : -1.1);
    leg(1, st ? -2.3 : 1.1);
    if (!o.noTorso) {
      mBall(g, cx, o.torsoY, o.torsoRx, o.torsoRy, o.torso || o.body);
      if (o.belly) {
        g.globalAlpha = 0.5;
        mBall(g, cx, o.torsoY + o.torsoRy * 0.2, o.torsoRx * 0.6, o.torsoRy * 0.62, o.skin, 0, true);
        g.globalAlpha = 1;
      }
    }
    const shY = o.torsoY - o.torsoRy * 0.55, shX = o.torsoRx * 0.92, aw = o.armW, al = o.armLen;
    const arm = function (s, e, h) {
      mLimb(g, cx + s * shX, shY, e[0], e[1], aw, aw * 0.86, o.skin);
      mLimb(g, e[0], e[1], h[0], h[1], aw * 0.84, aw * 0.7, o.skin);
      mBall(g, cx + s * shX, shY, aw * 1.28, aw * 1.16, o.shoulder || o.body);
    };
    const hands = [];
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      let e, h;
      if (atk && o.atk !== "low") {
        e = [cx + s * (shX + al * 0.42), shY - al * 0.2];
        h = [cx + s * (shX + al * 0.6), shY - al * 0.76];
      } else {
        const sw = (st ? 1 : -1) * s;
        e = [cx + s * (shX + al * 0.22), shY + al * 0.46 - sw];
        h = [cx + s * (shX + al * 0.12) + sw * 0.8, shY + al * 0.98 - sw * 1.5];
      }
      arm(s, e, h);
      hands.push(h);
    }
    return { hands: hands, atk: atk, st: st, shY: shY, shX: shX };
  }

  const MONSTERS = {};

  // IMP: a lean, hunched demon. Big horns, long arms, a whip of a tail.
  MONSTERS.imp = { draw: function (g, P, pose, dead) {
    const st = pose === 1 ? 1 : 0;
    mShadow(g, 11, dead);
    mHorn(g, 37, 46, 54, 40 - st * 3, 1.7, 5, P.body);
    mPoly(g, [[54, 40 - st * 3], [57.5, 37 - st * 3], [56, 42 - st * 3]], P.body);
    const b = mBiped(g, { hipY: 44, legW: 3.1, stance: 6.5, torsoY: 34, torsoRx: 9.5, torsoRy: 11.5,
                          armW: 2.5, armLen: 17, body: P.body, skin: P.skin, belly: true }, pose);
    for (let i = 0; i < 3; i++) mLine(g, [[27, 31 + i * 3.2], [32, 32.4 + i * 3.2], [37, 31 + i * 3.2]], "rgba(20,6,6,0.42)", 0.55);
    for (let k = 0; k < 2; k++) {
      const h = b.hands[k];
      mBall(g, h[0], h[1], 2.6, 2.4, P.skin);
      mClaws(g, h[0], h[1], b.atk ? -1.57 : 1.57, 3, 3.8, BONE);
    }
    mHorn(g, 25.5, 15, 14.5, 2.5, 2.6, -3, BONE); mHorn(g, 38.5, 15, 49.5, 2.5, 2.6, 3, BONE);
    mPoly(g, [[23, 17], [16, 13.5], [22.5, 21.5]], P.skin); mPoly(g, [[41, 17], [48, 13.5], [41.5, 21.5]], P.skin);
    mBall(g, 32, 19, 9.2, 8.4, P.skin);
    mPoly(g, [[23.5, 15.8], [32, 17.8], [40.5, 15.8], [39, 13.2], [32, 15.2], [25, 13.2]], P.body, false);
    mEye(g, 28, 19, 2.1, P.eye); mEye(g, 36, 19, 2.1, P.eye);
    mLine(g, [[31, 21.6], [31.4, 22.4]], "#140608", 0.5); mLine(g, [[33, 21.6], [32.6, 22.4]], "#140608", 0.5);
    mMouth(g, 32, 24.4, 5.2, b.atk ? 3.3 : 1.7, 5);
  } };

  // CASTER: a gaunt demon mage. High collar, coat tails, a staff with a live crystal.
  MONSTERS.caster = { draw: function (g, P, pose, dead) {
    const st = pose === 1 ? 1 : 0;
    mShadow(g, 11, dead);
    const b = mBiped(g, { hipY: 45, legW: 2.5, stance: 5.5, torsoY: 33, torsoRx: 8.5, torsoRy: 12,
                          armW: 2.2, armLen: 17, body: P.body, skin: P.skin }, pose);
    mFill(g, 36, 57, P.body, function () {
      g.moveTo(24, 38); g.lineTo(40, 38); g.quadraticCurveTo(43, 49, 44 + st, 56);
      g.lineTo(38, 52.5); g.lineTo(32, 57); g.lineTo(26, 52.5); g.lineTo(20 - st, 56);
      g.quadraticCurveTo(21, 49, 24, 38);
    });
    mLine(g, [[24.5, 39.5], [39.5, 39.5]], "#c9a23c", 1);
    mBall(g, 32, 39.5, 1.5, 1.5, P.eye);
    mLine(g, [[32, 26], [32, 38]], mTint(P.body, -0.5), 0.6);
    mPoly(g, [[24.5, 26], [19.5, 14.5], [28.5, 24.5]], mTint(P.skin, -0.25));
    mPoly(g, [[39.5, 26], [44.5, 14.5], [35.5, 24.5]], mTint(P.skin, -0.25));
    // staff in the right hand
    const h = b.hands[1], top = b.atk ? [h[0] - 5, h[1] - 9] : [h[0] + 1.5, 7];
    const foot = b.atk ? [h[0] + 3, h[1] + 12] : [h[0] - 1, 60];
    mLimb(g, foot[0], foot[1], top[0], top[1], 0.85, 0.85, "#5a3a22");
    mGlow(g, top[0], top[1] - 2.5, b.atk ? 13 : 7, hexRgb(P.eye), b.atk ? 0.95 : 0.6);
    mPoly(g, [[top[0], top[1] - 6.5], [top[0] + 2.6, top[1] - 2.5], [top[0], top[1] + 1.2], [top[0] - 2.6, top[1] - 2.5]], P.eye);
    mBall(g, h[0], h[1], 2.1, 2, P.skin);
    const hl = b.hands[0];
    mBall(g, hl[0], hl[1], 2.1, 2, P.skin);
    mClaws(g, hl[0], hl[1], b.atk ? -1.57 : 1.57, 3, 3, BONE);
    if (b.atk) mGlow(g, hl[0], hl[1] - 3, 8, hexRgb(P.eye), 0.85);
    // narrow horned head with a third eye
    mHorn(g, 27.5, 12.5, 22, 0.5, 1.9, -2.2, BONE); mHorn(g, 36.5, 12.5, 42, 0.5, 1.9, 2.2, BONE);
    mBall(g, 32, 17, 6.6, 8.2, P.skin);
    g.fillStyle = "rgba(10,4,14,0.4)";
    g.beginPath(); g.ellipse(27.6, 20.5, 1.4, 2.6, 0.2, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(36.4, 20.5, 1.4, 2.6, -0.2, 0, TAU); g.fill();
    mEye(g, 29, 16.8, 1.6, P.eye); mEye(g, 35, 16.8, 1.6, P.eye);
    mEye(g, 32, 11.8, 1.2, P.eye, false);
    mMouth(g, 32, 22.6, 2.8, b.atk ? 2.4 : 0.9, 0);
    mHorn(g, 30.5, 25, 30, 30, 0.9, 0.5, P.body); mHorn(g, 33.5, 25, 34, 30, 0.9, -0.5, P.body);
  } };

  // BRUTE: a wall of muscle. Tiny head, bone plates on the shoulders, fists like anvils.
  MONSTERS.brute = { draw: function (g, P, pose, dead) {
    mShadow(g, 15, dead);
    const b = mBiped(g, { hipY: 46, legW: 4.6, stance: 8.5, torsoY: 34, torsoRx: 15.5, torsoRy: 14,
                          armW: 4.7, armLen: 21, body: P.body, skin: P.skin, belly: true }, pose);
    mHorn(g, 14.5, 23, 8.5, 11.5, 2.6, 1.6, BONE); mHorn(g, 49.5, 23, 55.5, 11.5, 2.6, -1.6, BONE);
    mHorn(g, 20.5, 20, 17.5, 10.5, 2, 1, BONE);    mHorn(g, 43.5, 20, 46.5, 10.5, 2, -1, BONE);
    const sh = "rgba(8,14,10,0.5)";
    mLine(g, [[21.5, 30.5], [32, 34], [42.5, 30.5]], sh, 0.8);
    mLine(g, [[32, 34], [32, 45.5]], sh, 0.7);
    mLine(g, [[26.5, 38.4], [37.5, 38.4]], sh, 0.6); mLine(g, [[27, 42.2], [37, 42.2]], sh, 0.6);
    mLine(g, [[24, 27], [28.5, 31]], "rgba(180,30,30,0.55)", 0.7);       // an old scar
    for (let k = 0; k < 2; k++) {
      const h = b.hands[k];
      mBall(g, h[0], h[1], 4.7, 4.3, P.skin);
      for (let i = -1; i <= 1; i++) mLine(g, [[h[0] + i * 1.8, h[1] - 1.2], [h[0] + i * 1.8, h[1] + 2]], "rgba(8,14,10,0.45)", 0.5);
    }
    mBall(g, 32, 20.5, 7, 6.6, P.skin);
    mPoly(g, [[25.5, 18.2], [32, 20.2], [38.5, 18.2], [37.5, 15.6], [32, 17.4], [26.5, 15.6]], P.body, false);
    mEye(g, 29, 20.6, 1.5, P.eye); mEye(g, 35, 20.6, 1.5, P.eye);
    mMouth(g, 32, 25.2, 4.6, b.atk ? 2.8 : 1.4, 0);
    mHorn(g, 28, 26.2, 26, 20.4, 1.25, -0.6, BONE); mHorn(g, 36, 26.2, 38, 20.4, 1.25, 0.6, BONE);
  } };

  // WRAITH: a hooded skull adrift in a cloak that frays away to nothing.
  MONSTERS.wraith = { draw: function (g, P, pose) {
    const st = pose === 1 ? 1 : 0, atk = pose === 2, bone = "#cdd9e2";
    mGlow(g, 32, 30, 27, hexRgb(P.eye), 0.16);
    const cl = g.createLinearGradient(0, 14, 0, 62);
    cl.addColorStop(0, mTint(P.body, 0.12)); cl.addColorStop(0.5, P.body); cl.addColorStop(1, mRgba(P.body, 0));
    g.fillStyle = cl;
    g.beginPath();
    g.moveTo(20, 20); g.quadraticCurveTo(11, 40, 13 - st * 2, 58);
    g.lineTo(18.5, 50); g.lineTo(22 + st, 61); g.lineTo(27, 51); g.lineTo(31 - st, 62.5);
    g.lineTo(36, 51); g.lineTo(41 + st, 61); g.lineTo(45, 50); g.lineTo(51 + st * 2, 58);
    g.quadraticCurveTo(53, 40, 44, 20);
    g.closePath(); g.fill();
    g.globalAlpha = 0.5; mInk(g); g.globalAlpha = 1;
    mLine(g, [[27, 30], [25, 46]], mRgba("#000000", 0.3), 0.8);
    mLine(g, [[37, 30], [39, 46]], mRgba("#000000", 0.3), 0.8);
    mLine(g, [[32, 31], [32, 50]], mRgba("#000000", 0.25), 0.7);
    if (atk) {
      mLimb(g, 23, 27, 13, 24, 1.5, 1.2, bone); mClaws(g, 12, 24, 3.4, 4, 6, bone);
      mLimb(g, 41, 27, 51, 24, 1.5, 1.2, bone); mClaws(g, 52, 24, -0.26, 4, 6, bone);
    } else {
      mLimb(g, 23, 28, 17, 40 + st, 1.5, 1.2, bone); mClaws(g, 17, 41 + st, 1.9, 4, 4.6, bone);
      mLimb(g, 41, 28, 47, 40 - st, 1.5, 1.2, bone); mClaws(g, 47, 41 - st, 1.25, 4, 4.6, bone);
    }
    mFill(g, 3, 31, P.skin, function () {
      g.moveTo(19.5, 26); g.quadraticCurveTo(17, 8, 32, 3); g.quadraticCurveTo(47, 8, 44.5, 26);
      g.quadraticCurveTo(32, 32, 19.5, 26);
    });
    g.fillStyle = "#05080d";
    g.beginPath(); g.ellipse(32, 19, 8.2, 9.4, 0, 0, TAU); g.fill();
    mBall(g, 32, 17.5, 5.6, 5.8, bone, 0, true);
    mPoly(g, [[28, 21], [36, 21], [35, 25.5 + (atk ? 2.2 : 0)], [29, 25.5 + (atk ? 2.2 : 0)]], bone, false);
    g.fillStyle = "#05080d";
    g.beginPath(); g.ellipse(29.4, 17.4, 1.9, 2.3, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(34.6, 17.4, 1.9, 2.3, 0, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(32, 19.6); g.lineTo(31.1, 21.6); g.lineTo(32.9, 21.6); g.fill();
    if (atk) { g.beginPath(); g.ellipse(32, 24.4, 2.2, 2.4, 0, 0, TAU); g.fill(); }
    else for (let i = 0; i < 4; i++) mLine(g, [[29.6 + i * 1.6, 22.6], [29.6 + i * 1.6, 25]], "#05080d", 0.4);
    mEye(g, 29.4, 17.4, 1.2, P.eye, false); mEye(g, 34.6, 17.4, 1.2, P.eye, false);
    mGlow(g, 16, 16, 3, "213,244,255", 0.5); mGlow(g, 49, 12, 2.4, "213,244,255", 0.5); mGlow(g, 44, 44, 2.6, "213,244,255", 0.4);
  }, dead: function (g, P) {
    g.fillStyle = mRgba(P.body, 0.8);
    g.beginPath(); g.ellipse(32, 58, 18, 4.2, 0, 0, TAU); g.fill();
    g.fillStyle = mRgba(P.skin, 0.75);
    g.beginPath(); g.moveTo(17, 58); g.quadraticCurveTo(24, 49, 33, 54); g.quadraticCurveTo(42, 50, 47, 58); g.closePath(); g.fill();
    mBall(g, 37, 54.5, 3.6, 3.2, "#b9c5cd");
    g.fillStyle = "#05080d";
    g.beginPath(); g.arc(35.8, 54.4, 0.9, 0, TAU); g.arc(38.4, 54.4, 0.9, 0, TAU); g.fill();
  } };

  // GUNNER: an armoured trooper with a cannon where its right arm used to be.
  MONSTERS.gunner = { draw: function (g, P, pose, dead) {
    const plate = "#56627a", dark = "#252c39", atk = pose === 2;
    mShadow(g, 12, dead);
    const b = mBiped(g, { hipY: 45, legW: 3.8, stance: 7, torsoY: 33.5, torsoRx: 11.5, torsoRy: 12.5,
                          armW: 3.3, armLen: 17, body: P.body, skin: P.skin, shoulder: plate, foot: dark, atk: "low" }, pose);
    mPoly(g, [[21.5, 25], [42.5, 25], [41, 39.5], [23, 39.5]], plate);
    mLine(g, [[23, 29.4], [41, 29.4]], mTint(plate, 0.4), 0.5);
    mLine(g, [[23.6, 34.4], [40.4, 34.4]], mTint(plate, -0.45), 0.6);
    mPoly(g, [[30, 30.6], [34, 30.6], [34, 33.4], [32, 34.6], [30, 33.4]], "#ffd75e");      // rank
    for (let i = 0; i < 7; i++) {                                                            // ammo belt
      const t = i / 6, x = 23.5 + t * 16.5, y = 26.5 + t * 12;
      mPoly(g, [[x - 0.9, y - 1.3], [x + 0.9, y - 1.3], [x + 0.9, y + 1.3], [x - 0.9, y + 1.3]], "#c9a23c", false);
    }
    mPoly(g, [[22.5, 40.5], [41.5, 40.5], [41.5, 43.4], [22.5, 43.4]], dark);
    mPoly(g, [[23, 43.4], [27.5, 43.4], [27.5, 47.5], [23, 47.5]], "#4a3a20");
    mPoly(g, [[36.5, 43.4], [41, 43.4], [41, 47.5], [36.5, 47.5]], "#4a3a20");
    // cannon
    mLimb(g, 43.5, 29, 52, 37.5, 4.4, 4.8, "#3a4250");
    mLine(g, [[45.4, 26.6], [50.8, 32]], mTint(plate, 0.45), 0.6);
    mBall(g, 53.4, 39, 4.9, 4.9, "#1c212b");
    g.fillStyle = "#05070b"; g.beginPath(); g.arc(53.8, 39.4, 2.5, 0, TAU); g.fill();
    mBall(g, 47, 32.6, 1.5, 1.5, P.eye, 0, true);
    if (atk) {
      mGlow(g, 54, 39.6, 14, "255,176,74", 0.95);
      g.fillStyle = "#fff6d8";
      g.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * 0.785, r = i % 2 ? 2.4 : 6.5; g.lineTo(54 + Math.cos(a) * r, 39.6 + Math.sin(a) * r); }
      g.closePath(); g.fill();
    }
    const hl = b.hands[0];
    mBall(g, hl[0], hl[1], 2.9, 2.7, dark);
    // helmet
    mBall(g, 32, 18.6, 7.4, 7.2, P.skin);
    mFill(g, 9, 19, plate, function () { g.moveTo(23.4, 18.5); g.arc(32, 17.5, 8.7, Math.PI, 0); g.lineTo(40.6, 18.5); });
    mPoly(g, [[24, 16.4], [40, 16.4], [39.4, 20], [24.6, 20]], "#10151c");
    if (!mDead) { mGlow(g, 32, 18.2, 9, hexRgb(P.eye), 0.45); mLine(g, [[25.4, 18.2], [38.6, 18.2]], P.eye, 1.1); }
    for (let i = 0; i < 3; i++) mLine(g, [[29.6 + i * 2.4, 22.4], [29.6 + i * 2.4, 24.6]], "#1a1410", 0.55);
    mLine(g, [[38.5, 10.6], [41.5, 3.5]], "#8d99b8", 0.5);
    mBall(g, 41.6, 3.2, 0.9, 0.9, "#ff5d52", 0, true);
  } };

  // LURKER: slung low on frog legs, a grin full of needles and four eyes above it.
  MONSTERS.lurker = { draw: function (g, P, pose, dead) {
    const st = pose === 1 ? 1 : 0, atk = pose === 2;
    mShadow(g, 16, dead);
    for (let i = 0; i < 5; i++) mHorn(g, 24 + i * 4, 31, 23 + i * 4.5, 20 - (i === 2 ? 3.5 : i % 2 ? 0 : 1.5), 1.4, 0, mTint(P.skin, -0.1));
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1, ky = 34 - st * s * 1.5;
      mLimb(g, 32 + s * 8, 43, 32 + s * 17.5, ky, 3.2, 2.6, P.body);
      mLimb(g, 32 + s * 17.5, ky, 32 + s * 18.5, 58, 2.4, 1.8, P.body);
      mClaws(g, 32 + s * 18.5, 58.6, 1.57 - s * 0.35, 3, 3.6, BONE);
    }
    mBall(g, 32, 42, 12, 8.6, P.body);
    g.globalAlpha = 0.45; mBall(g, 32, 45, 7.5, 4.6, P.skin, 0, true); g.globalAlpha = 1;
    mLimb(g, 24, 40, 16.5, 48 + st, 2.6, 2.1, P.skin);
    mLimb(g, 16.5, 48 + st, 19.5 + st * 2, 57.5, 2, 1.6, P.skin);
    mClaws(g, 19.5 + st * 2, 58.4, 1.57, 3, 4.6, BONE);
    if (atk) {
      mLimb(g, 40, 39, 50, 29, 2.6, 2.1, P.skin);
      mLimb(g, 50, 29, 54.5, 17, 2, 1.6, P.skin);
      mClaws(g, 54.8, 16, -1.25, 3, 6, BONE);
    } else {
      mLimb(g, 40, 40, 47.5, 48 - st, 2.6, 2.1, P.skin);
      mLimb(g, 47.5, 48 - st, 44.5 - st * 2, 57.5, 2, 1.6, P.skin);
      mClaws(g, 44.5 - st * 2, 58.4, 1.57, 3, 4.6, BONE);
    }
    mBall(g, 32, 33.5, 9.6, 7.3, P.skin);
    mHorn(g, 32, 28, 32, 21, 1.7, 0, mTint(P.skin, -0.2));
    mMouth(g, 32, 36.6, 7.4, atk ? 3.3 : 2, 8);
    mEye(g, 26.2, 31, 1.15, P.eye, false); mEye(g, 30, 29.8, 1.15, P.eye, false);
    mEye(g, 34, 29.8, 1.15, P.eye, false); mEye(g, 37.8, 31, 1.15, P.eye, false);
  } };

  // NIGHTMARE: a gaunt thing under a deer skull, its ribs open round a burning heart.
  MONSTERS.nightmare = { draw: function (g, P, pose, dead) {
    mShadow(g, 13, dead);
    mFill(g, 18, 56, "#1c0c28", function () {
      g.moveTo(20, 20); g.lineTo(44, 20); g.lineTo(49.5, 50); g.lineTo(44, 46); g.lineTo(41, 55);
      g.lineTo(36, 48); g.lineTo(32, 56); g.lineTo(28, 48); g.lineTo(23, 55); g.lineTo(20, 46); g.lineTo(14.5, 50);
    });
    const b = mBiped(g, { hipY: 44, legW: 2.4, stance: 5.5, torsoY: 31.5, torsoRx: 8.6, torsoRy: 12.5,
                          armW: 2.1, armLen: 23, body: P.body, skin: P.skin }, pose);
    for (let i = 0; i < 5; i++) { g.globalAlpha = 0.5; mBall(g, 20 + i * 6, 57.5 - (i % 2) * 2, 5.5, 4, "#140a1c", 0, true); }
    g.globalAlpha = 1;
    g.fillStyle = "#0a0410";
    g.beginPath(); g.ellipse(32, 32, 5.3, 7.4, 0, 0, TAU); g.fill();
    mGlow(g, 32, 32, 9, hexRgb(P.eye), 0.9);
    mBall(g, 32, 32, 2.4, 3, mDead ? "#2a1422" : P.eye, 0, true);
    for (let i = 0; i < 4; i++) {
      const y = 27 + i * 3;
      g.strokeStyle = BONE; g.lineWidth = 0.95;
      g.beginPath(); g.moveTo(25.8, y); g.quadraticCurveTo(28.6, y + 1.6, 30.6, y + 0.6); g.stroke();
      g.beginPath(); g.moveTo(38.2, y); g.quadraticCurveTo(35.4, y + 1.6, 33.4, y + 0.6); g.stroke();
    }
    for (let k = 0; k < 2; k++) {
      const h = b.hands[k];
      mClaws(g, h[0], h[1], b.atk ? -1.57 : 1.57, 4, 6.6, "#d8c8e8");
      if (b.atk) mGlow(g, h[0], h[1] - 5, 9, hexRgb(P.eye), 0.85);
    }
    mEye(g, 22.4, 23, 1, P.eye, false); mEye(g, 41.6, 23, 1, P.eye, false);
    // antlers and skull
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      mHorn(g, 32 + s * 4, 11, 32 + s * 13.5, -1, 1.5, -2 * s, BONE);
      mHorn(g, 32 + s * 7.5, 6.5, 32 + s * 13, 6.5, 0.9, 0, BONE);
      mHorn(g, 32 + s * 10, 3.5, 32 + s * 9, -2, 0.8, 0, BONE);
    }
    mFill(g, 7, 27, BONE, function () {
      g.moveTo(26, 12.5); g.quadraticCurveTo(32, 6.5, 38, 12.5); g.lineTo(37, 18.5);
      g.lineTo(34.6, 26.5); g.lineTo(29.4, 26.5); g.lineTo(27, 18.5);
    });
    g.fillStyle = "#0a0410";
    g.beginPath(); g.ellipse(29.2, 15.4, 2, 2.3, 0.2, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(34.8, 15.4, 2, 2.3, -0.2, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(32, 22.6, 0.9, 1.8, 0, 0, TAU); g.fill();
    mEye(g, 29.2, 15.4, 1.2, P.eye, false); mEye(g, 34.8, 15.4, 1.2, P.eye, false);
    for (let i = 0; i < 4; i++) mLine(g, [[30.2 + i * 1.2, 25.2], [30.2 + i * 1.2, 26.5]], "#0a0410", 0.35);
  } };

  // HOUND: a hellhound seen three quarters on. Head low, jaws wide, a ridge of fire down its back.
  MONSTERS.hound = { draw: function (g, P, pose, dead) {
    const st = pose === 1 ? 1 : 0, atk = pose === 2;
    mShadow(g, 15, dead);
    mHorn(g, 45, 37, 57, 27 - st * 2.5, 1.9, -4, P.body);
    mBall(g, 41, 41, 9.5, 8.6, P.body);
    mLimb(g, 46, 45, 48.5 + st * 2, 53, 3, 2.3, P.body);
    mLimb(g, 48.5 + st * 2, 53, 46.5 + st, 59, 2, 1.6, P.body);
    mBall(g, 45.5 + st, 59.6, 2.6, 1.5, mTint(P.body, -0.4));
    mBall(g, 27.5, 40, 10.5, 10, P.body);
    for (let i = 0; i < 6; i++) {
      const x = 23 + i * 4.6, y = 31.5 + i * 0.5;
      mGlow(g, x + 1, y - 5, 5, hexRgb(P.eye), 0.45);
      mHorn(g, x, y, x + 2, y - 8.5 - (i % 2) * 2.5, 1.5, -0.6, mDead ? "#3a2018" : P.eye);
    }
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1, sw = st * s;
      const hx = k ? 32 : 21, kx = hx - sw * 2.2;
      mLimb(g, hx, 45, kx, 53, 3.2, 2.4, P.skin);
      mLimb(g, kx, 53, kx + sw, 58.8, 2.2, 1.8, P.skin);
      mBall(g, kx + sw - 0.6, 59.6, 2.9, 1.6, mTint(P.skin, -0.3));
      mClaws(g, kx + sw - 2.2, 60, 2.6, 3, 2.2, BONE);
    }
    mPoly(g, [[16.5, 27.5], [13, 17.5], [20.5, 25]], P.skin);
    mPoly(g, [[26, 26], [29.5, 16.5], [30, 26.5]], P.skin);
    mBall(g, 22.5, 31, 8.4, 7.4, P.skin);
    mBall(g, 20, 36.4, 5.8, 4.5, mTint(P.skin, 0.1));
    mBall(g, 17.2, 34.2, 1.5, 1.2, "#120608");
    mMouth(g, 20, 38.8, 4.7, atk ? 3.5 : 1.6, 5);
    mPoly(g, [[16.5, 28.4], [21.5, 29.8], [21, 28], [17, 26.6]], P.body, false);
    mPoly(g, [[24, 29.8], [29, 28.4], [28.5, 26.6], [24.5, 28]], P.body, false);
    mEye(g, 19, 30.4, 1.7, P.eye); mEye(g, 26.5, 30.4, 1.7, P.eye);
  } };

  // OGRE: all belly and jaw. A spiked club, a broken horn, a rope belt.
  MONSTERS.ogre = { draw: function (g, P, pose, dead) {
    mShadow(g, 17, dead);
    const b = mBiped(g, { hipY: 47, legW: 5, stance: 8.5, torsoY: 35.5, torsoRx: 16.5, torsoRy: 15.5,
                          armW: 4.6, armLen: 19, body: P.body, skin: P.skin, belly: true }, pose);
    mPoly(g, [[20.5, 46.5], [43.5, 46.5], [40.5, 55], [32, 52.4], [23.5, 55]], "#4a3020");
    mLine(g, [[19.5, 46.4], [44.5, 46.4]], "#c8a040", 1.2);
    mBall(g, 32, 46.6, 2.1, 1.9, "#c8a040");
    g.fillStyle = "rgba(20,12,6,0.6)"; g.beginPath(); g.ellipse(32, 41, 0.9, 1.2, 0, 0, TAU); g.fill();
    mLine(g, [[24, 30], [29, 33.5]], "rgba(20,12,6,0.35)", 0.7); mLine(g, [[40, 30], [35, 33.5]], "rgba(20,12,6,0.35)", 0.7);
    const h = b.hands[1], up = b.atk;
    const tip = up ? [h[0] - 5, h[1] - 19] : [h[0] + 5.5, h[1] - 20];
    mLimb(g, h[0], h[1] + 2, tip[0], tip[1], 1.6, 4.5, "#7a4f28");
    mHorn(g, tip[0] - 3, tip[1] + 1, tip[0] - 8, tip[1] - 1.5, 1.2, 0, BONE);
    mHorn(g, tip[0] + 3, tip[1] - 1, tip[0] + 8, tip[1] - 3, 1.2, 0, BONE);
    mHorn(g, tip[0], tip[1] - 3.5, tip[0] + 0.5, tip[1] - 9, 1.2, 0, BONE);
    for (let k = 0; k < 2; k++) mBall(g, b.hands[k][0], b.hands[k][1], 4.4, 4.1, P.skin);
    mBall(g, 22.4, 19.5, 2.3, 2.9, P.skin); mBall(g, 41.6, 19.5, 2.3, 2.9, P.skin);
    mHorn(g, 26, 13.5, 20.5, 5.5, 2.3, -1.4, BONE);
    mPoly(g, [[36, 13], [40.5, 9], [41.5, 14]], BONE);
    mBall(g, 32, 19, 9.4, 8.4, P.skin);
    mBall(g, 32, 25, 7.8, 4.4, mTint(P.skin, -0.14));
    mPoly(g, [[24.5, 16.6], [32, 18.6], [39.5, 16.6], [38, 14], [32, 15.8], [26, 14]], P.body, false);
    mEye(g, 28.6, 18.6, 1.5, P.eye); mEye(g, 35.4, 18.6, 1.5, P.eye);
    mBall(g, 32, 21.4, 1.9, 1.4, mTint(P.skin, -0.25));
    mMouth(g, 32, 25, 5.4, up ? 2.7 : 1.3, 0);
    mHorn(g, 28.4, 26, 27.6, 21.4, 1.15, 0, BONE); mHorn(g, 35.6, 26, 36.4, 21.4, 1.15, 0, BONE);
  } };

  // JELLY: a drifting bell of slime. You can see the nucleus through it.
  MONSTERS.jelly = { draw: function (g, P, pose) {
    const st = pose === 1 ? 1 : 0, atk = pose === 2;
    const sq = atk ? 0.84 : st ? 1.06 : 1;
    mGlow(g, 32, 26, 25, hexRgb(P.eye), 0.14);
    g.globalAlpha = 0.82;
    for (let i = 0; i < 6; i++) {
      const x = 19 + i * 5.2, sway = ((i % 2) ? 1 : -1) * (st ? 2.4 : -2.4), len = 19 + (i % 3) * 5 - (atk ? 4 : 0);
      g.strokeStyle = mTint(P.skin, i % 2 ? 0.12 : -0.25); g.lineWidth = 2.1 - (i % 2) * 0.7;
      g.beginPath(); g.moveTo(x, 33);
      g.bezierCurveTo(x + sway, 33 + len * 0.35, x - sway, 33 + len * 0.7, x + sway * 0.6, 33 + len);
      g.stroke();
    }
    g.globalAlpha = 1;
    const bw = 17 * (2 - sq), bh = 17 * sq;
    const gr = g.createRadialGradient(26, 15, 2, 32, 24, 22);
    gr.addColorStop(0, "rgba(225,255,238,0.95)"); gr.addColorStop(0.4, mRgba(P.skin, 0.8)); gr.addColorStop(1, mRgba(P.body, 0.88));
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(32 - bw, 33);
    g.bezierCurveTo(32 - bw, 33 - bh * 1.5, 32 + bw, 33 - bh * 1.5, 32 + bw, 33);
    for (let i = 0; i < 6; i++) { const x1 = 32 + bw - (i + 1) * (bw / 3); g.quadraticCurveTo(x1 + bw / 6, 37.6, x1, 33); }
    g.closePath(); g.fill();
    g.globalAlpha = 0.6; mInk(g); g.globalAlpha = 1;
    mGlow(g, 32, 23, 10, hexRgb(P.eye), 0.8);
    mBall(g, 32, 23, 4.2, 4.6 * sq, mDead ? "#2a4a30" : P.eye, 0, true);
    g.fillStyle = "#06140c";
    g.beginPath(); g.ellipse(26.2, 27, 1.9, 2.5, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(37.8, 27, 1.9, 2.5, 0, 0, TAU); g.fill();
    g.fillStyle = "rgba(255,255,255,0.8)";
    g.beginPath(); g.arc(25.6, 26.2, 0.6, 0, TAU); g.arc(37.2, 26.2, 0.6, 0, TAU); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 1.1;
    g.beginPath(); g.arc(32, 26, 13.5 * (2 - sq), 3.75, 4.5); g.stroke();
    if (atk) mGlow(g, 32, 37, 8, hexRgb(P.eye), 0.95);
  }, dead: function (g, P) {
    g.fillStyle = mRgba(P.body, 0.8);
    g.beginPath(); g.ellipse(32, 58.5, 21, 4.4, 0, 0, TAU); g.fill();
    g.fillStyle = mRgba(P.skin, 0.75);
    g.beginPath(); g.ellipse(30, 57.6, 13, 2.8, 0, 0, TAU); g.fill();
    g.fillStyle = "rgba(225,255,238,0.5)";
    g.beginPath(); g.arc(24, 57, 1.4, 0, TAU); g.arc(36, 58, 1, 0, TAU); g.arc(41, 56.8, 0.8, 0, TAU); g.fill();
  } };

  // ARACHNID: a spider the size of a dog. Six eyes, eight legs, a warning mark on its back.
  MONSTERS.arachnid = { draw: function (g, P, pose, dead) {
    const st = pose === 1 ? 1 : 0, atk = pose === 2;
    const KN = [[11, 38], [17, 30], [22, 26], [24.5, 21]], FT = [[9.5, 60], [18.5, 60], [25.5, 59], [30.5, 55.5]];
    mShadow(g, 19, dead);
    mBall(g, 32, 28, 11.5, 10.4, P.body);
    mPoly(g, [[29.4, 21.6], [34.6, 21.6], [32, 26]], mDead ? "#3a1a20" : P.eye, false);
    mPoly(g, [[32, 26], [34.6, 30.4], [29.4, 30.4]], mDead ? "#3a1a20" : P.eye, false);
    for (let i = 0; i < 5; i++) mLine(g, [[24 + i * 4, 19.5 - (i === 2 ? 1 : 0)], [23.4 + i * 4.3, 17]], "rgba(10,4,6,0.6)", 0.4);
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      for (let i = 3; i >= 0; i--) {
        const lift = ((i + k + st) % 2) ? 2.6 : 0, rear = atk && i === 0;
        const kx = 32 + s * KN[i][0], ky = KN[i][1] - lift - (rear ? 9 : 0);
        const fx = 32 + s * (FT[i][0] + (rear ? 4 : 0)), fy = FT[i][1] - lift * 1.3 - (rear ? 30 : 0);
        mLimb(g, 32 + s * 6, 41.5, kx, ky, 1.8, 1.35, P.skin);
        mLimb(g, kx, ky, fx, fy, 1.35, 0.7, P.skin);
      }
    }
    mBall(g, 32, 42, 9.2, 7.6, P.skin);
    mBall(g, 27.6, 47.4, 1.8, 2.2, P.body); mBall(g, 36.4, 47.4, 1.8, 2.2, P.body);
    mHorn(g, 29.6, 46.5, 30.4 - (atk ? 1.6 : 0), 52.5 + (atk ? 1.6 : 0), 1.5, -0.8, "#1a0a0c");
    mHorn(g, 34.4, 46.5, 33.6 + (atk ? 1.6 : 0), 52.5 + (atk ? 1.6 : 0), 1.5, 0.8, "#1a0a0c");
    mEye(g, 29, 40.4, 1.7, P.eye, false); mEye(g, 35, 40.4, 1.7, P.eye, false);
    mEye(g, 25.4, 41.8, 1, P.eye, false); mEye(g, 38.6, 41.8, 1, P.eye, false);
    mEye(g, 30.5, 37, 0.9, P.eye, false); mEye(g, 33.5, 37, 0.9, P.eye, false);
  } };

  // CULTIST: a hooded zealot. No face in the hood, only two lights, and a knife held like a candle.
  MONSTERS.cultist = { draw: function (g, P, pose, dead) {
    const st = pose === 1 ? 1 : 0, atk = pose === 2, flesh = "#c9a58c";
    mShadow(g, 13, dead);
    mFill(g, 22, 61, P.body, function () {
      g.moveTo(23, 26); g.quadraticCurveTo(18, 44, 16.5 - st, 59.5);
      g.quadraticCurveTo(32, 63, 47.5 + st, 59.5); g.quadraticCurveTo(46, 44, 41, 26);
    });
    g.strokeStyle = P.skin; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(17 - st, 58); g.quadraticCurveTo(32, 61.5, 47 + st, 58); g.stroke();
    mLine(g, [[28, 42], [26.5 - st, 58]], "rgba(0,0,0,0.3)", 0.8);
    mLine(g, [[36, 42], [37.5 + st, 58]], "rgba(0,0,0,0.3)", 0.8);
    mLine(g, [[22.5, 40], [41.5, 40]], "#c9a23c", 1.1);
    mLine(g, [[34, 40], [35, 47]], "#c9a23c", 0.7);
    mBall(g, 35.1, 48, 1.2, 1.2, P.eye, 0, true);
    if (!mDead) mLine(g, [[32, 30.5], [29, 36], [35, 36], [32, 30.5]], mRgba(P.eye, 0.75), 0.6);
    if (atk) {
      mLimb(g, 24, 28, 14.5, 18.5, 3.6, 4.5, P.body); mLimb(g, 40, 28, 49.5, 18.5, 3.6, 4.5, P.body);
      mBall(g, 13.6, 15.4, 2.3, 2.3, flesh); mBall(g, 50.4, 15.4, 2.3, 2.3, flesh);
      mGlow(g, 32, 6, 13, hexRgb(P.eye), 0.95);
      mBall(g, 32, 6, 3.4, 3.4, P.eye, 0, true);
      mLine(g, [[14.5, 13.5], [28.8, 6.4]], mRgba(P.eye, 0.6), 0.6); mLine(g, [[49.5, 13.5], [35.2, 6.4]], mRgba(P.eye, 0.6), 0.6);
    } else {
      mLimb(g, 24, 28, 27.5 + st, 40.5, 3.6, 4.3, P.body); mLimb(g, 40, 28, 36.5 - st, 40.5, 3.6, 4.3, P.body);
      mBlade(g, 32, 43.5, 1.5708, 10, 1.2, "#cfd6e4");
      mBall(g, 32, 42.4, 2.8, 2.3, flesh);
    }
    mFill(g, 4, 31, P.body, function () {
      g.moveTo(21.5, 27); g.quadraticCurveTo(19, 10, 32, 4.5); g.quadraticCurveTo(45, 10, 42.5, 27);
      g.quadraticCurveTo(32, 31.5, 21.5, 27);
    });
    g.strokeStyle = P.skin; g.lineWidth = 0.9;
    g.beginPath(); g.moveTo(24.6, 24.5); g.quadraticCurveTo(23.5, 12, 32, 9.5); g.quadraticCurveTo(40.5, 12, 39.4, 24.5); g.stroke();
    g.fillStyle = "#07040a";
    g.beginPath(); g.ellipse(32, 19.4, 6.4, 7.5, 0, 0, TAU); g.fill();
    mEye(g, 29.2, 19, 1.5, P.eye, false); mEye(g, 34.8, 19, 1.5, P.eye, false);
  } };

  // VULTURE: a carrion bird with a wingspan wider than a doorway. Bald red head, hooked beak.
  MONSTERS.vulture = { draw: function (g, P, pose) {
    const up = pose !== 1, atk = pose === 2;
    const tipY = up ? 7 : 47, midY = up ? 13 : 37, wing = mTint(P.body, -0.25);
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1, X = function (d) { return 32 + s * d; };
      const dir = up ? 1 : -1;                                 // feathers hang below a raised wing, above a lowered one
      mFill(g, Math.min(tipY, 22), Math.max(tipY, 42) + 6, wing, function () {
        g.moveTo(X(5), 25); g.quadraticCurveTo(X(17), midY - 9 * dir, X(31.5), tipY);
        g.lineTo(X(30), tipY + 9 * dir); g.lineTo(X(27.5), tipY + 6 * dir);
        g.lineTo(X(26), midY + 13 * dir); g.lineTo(X(23), midY + 8 * dir);
        g.lineTo(X(21), midY + 16 * dir); g.lineTo(X(18), midY + 10 * dir);
        g.lineTo(X(15.5), midY + 17 * dir); g.lineTo(X(12.5), midY + 11 * dir);
        g.lineTo(X(10), 39); g.lineTo(X(5), 38);
      });
      mLine(g, [[X(6), 26.5], [X(17), midY - 3 * dir], [X(30), tipY + 2 * dir]], P.skin, 1.3);
      for (let i = 0; i < 4; i++) {
        const d = 13 + i * 4.4, y0 = midY - 2 * dir - (i * (midY - tipY)) / 7;
        mLine(g, [[X(d), y0], [X(d + 1.5), y0 + 12 * dir]], "rgba(0,0,0,0.32)", 0.5);
      }
    }
    mPoly(g, [[27.5, 42], [36.5, 42], [39, 54], [35, 50.5], [32, 55.5], [29, 50.5], [25, 54]], wing);
    mBall(g, 32, 34, 8, 10.5, P.body);
    for (let i = 0; i < 3; i++) mLine(g, [[27 + i * 2.5, 33 + i], [32, 36 + i * 2.2], [37 - i * 2.5, 33 + i]], "rgba(0,0,0,0.3)", 0.5);
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1, fx = 32 + s * (4.5 + (atk ? 3 : 0)), fy = atk ? 48 : 51;
      mLimb(g, 32 + s * 3, 43, fx, fy, 1.3, 1.05, "#8a7a4a");
      mClaws(g, fx, fy + 0.6, 1.57 + s * 0.25, 3, atk ? 5.4 : 3.8, "#1c1410");
    }
    // ruff of pale feathers, then the long bare neck bent forward
    for (let i = 0; i < 7; i++) mHorn(g, 25.5 + i * 2.2, 25.5, 24 + i * 2.7, 30.5 + (i % 2), 1.5, 0, "#e3dccb");
    mBall(g, 32, 25, 6.8, 3.4, "#e3dccb");
    mLimb(g, 32, 24.5, 31.4, 17.5, 2.5, 2.1, "#8a2a2a");
    mBall(g, 32, 13.6, 5.4, 5, "#9a2f2c");
    mLine(g, [[28, 10.5], [36, 10.5]], "rgba(0,0,0,0.3)", 0.5);
    mPoly(g, [[26, 12.4], [31, 13.6], [30.6, 12], [26.6, 10.8]], "#3a0e0e", false);
    mPoly(g, [[38, 12.4], [33, 13.6], [33.4, 12], [37.4, 10.8]], "#3a0e0e", false);
    mEye(g, 29, 13.4, 1.35, P.eye); mEye(g, 35, 13.4, 1.35, P.eye);
    // hooked beak: wide at the face, curling to a point
    mFill(g, 14, 25, "#d8c9a0", function () {
      g.moveTo(29.2, 15); g.lineTo(34.8, 15); g.quadraticCurveTo(35.2, 20, 32.4, 22);
      g.quadraticCurveTo(31.4, 24.6 + (atk ? 0.6 : 0), 30.2, 23.4); g.quadraticCurveTo(31.6, 21.4, 30.6, 19.6);
    });
    mPoly(g, [[32.4, 21.6], [33.6, 20], [32, 24.8]], "#2a2018", false);
    if (atk) { mPoly(g, [[30, 22.6], [33.8, 22.6], [32, 27.6]], "#b8a878"); mMouth(g, 32, 23.4, 1.6, 1, 0); }
  } };

  // KNIGHT: plate from crown to boot. A light behind the visor, a sword, a kite shield.
  MONSTERS.knight = { draw: function (g, P, pose, dead) {
    const steel = P.skin, dark = P.body;
    mShadow(g, 15, dead);
    const b = mBiped(g, { hipY: 45, legW: 4.2, stance: 7.5, torsoY: 33, torsoRx: 12.5, torsoRy: 13,
                          armW: 3.9, armLen: 18, body: dark, skin: steel, shoulder: steel, foot: steel }, pose);
    mPoly(g, [[21, 24], [43, 24], [41.5, 40], [32, 45], [22.5, 40]], steel);
    mLine(g, [[32, 25], [32, 44]], mTint(steel, -0.5), 0.7);
    mLine(g, [[23, 30.5], [41, 30.5]], mTint(steel, 0.4), 0.5);
    mGlow(g, 32, 34, 6, hexRgb(P.eye), 0.55);
    mPoly(g, [[32, 31.4], [34, 34], [32, 36.6], [30, 34]], mDead ? dark : P.eye, false);
    mPoly(g, [[22.5, 41], [31.4, 45.6], [31.4, 51.5], [23.5, 48.5]], dark);
    mPoly(g, [[41.5, 41], [32.6, 45.6], [32.6, 51.5], [40.5, 48.5]], dark);
    mBall(g, 18.5, 24, 6.2, 5.2, steel); mBall(g, 45.5, 24, 6.2, 5.2, steel);
    mHorn(g, 16, 21, 12.5, 13.5, 1.7, 0.6, steel); mHorn(g, 48, 21, 51.5, 13.5, 1.7, -0.6, steel);
    const hr = b.hands[1], hl = b.hands[0];
    if (b.atk) mBlade(g, hr[0], hr[1], -1.9, 22, 1.5, "#cfd8e6");
    else mBlade(g, hr[0], hr[1], -1.28, 21, 1.5, "#cfd8e6");
    mBall(g, hr[0], hr[1], 3.3, 3.1, steel);
    const sx = b.atk ? hl[0] + 6 : hl[0] + 1.5, sy = b.atk ? hl[1] + 16 : hl[1] - 7;
    mPoly(g, [[sx - 7, sy - 9.5], [sx + 7, sy - 9.5], [sx + 7, sy + 2], [sx, sy + 11], [sx - 7, sy + 2]], dark);
    mPoly(g, [[sx - 5, sy - 7.5], [sx + 5, sy - 7.5], [sx + 5, sy + 1.2], [sx, sy + 8], [sx - 5, sy + 1.2]], steel);
    mLine(g, [[sx, sy - 6], [sx, sy + 5.5]], mDead ? dark : P.eye, 1);
    mLine(g, [[sx - 3.6, sy - 2], [sx + 3.6, sy - 2]], mDead ? dark : P.eye, 1);
    mHorn(g, 32, 9.5, 33, 0, 2.3, 1.6, "#9a2a2a");
    mBall(g, 32, 17.5, 8.3, 8.9, steel);
    mPoly(g, [[24.5, 15.6], [39.5, 15.6], [38.5, 19.8], [32, 21.8], [25.5, 19.8]], "#0a0d12", false);
    if (!mDead) {
      mGlow(g, 32, 17.8, 9, hexRgb(P.eye), 0.5);
      mPoly(g, [[26.4, 17], [30.6, 17.8], [30.6, 18.8], [26.6, 18.6]], P.eye, false);
      mPoly(g, [[37.6, 17], [33.4, 17.8], [33.4, 18.8], [37.4, 18.6]], P.eye, false);
    }
    mLine(g, [[32, 9], [32, 15.6]], mTint(steel, 0.45), 0.6);
    for (let i = 0; i < 3; i++) mLine(g, [[29.6 + i * 2.4, 22.8], [29.6 + i * 2.4, 24.8]], "#0a0d12", 0.5);
  } };

  // EGG: a sac rooted in slime. Something inside it turns over as you watch.
  MONSTERS.egg = { draw: function (g, P, pose, dead) {
    const st = pose === 1 ? 1 : 0, atk = pose === 2;
    mShadow(g, 13, dead);
    g.fillStyle = "rgba(96,140,60,0.78)";
    g.beginPath(); g.ellipse(32, 59.6, 16, 3.5, 0, 0, TAU); g.fill();
    mLimb(g, 26, 52, 16.5, 59, 2.5, 1.2, "#6a5a3a"); mLimb(g, 38, 52, 47.5, 59, 2.5, 1.2, "#6a5a3a"); mLimb(g, 32, 54, 33, 60, 2.2, 1.2, "#6a5a3a");
    mBall(g, 32, 38, 13 + st * 0.7, 18 - st * 0.7, P.body);
    mGlow(g, 32, 40, 13, hexRgb(P.eye), atk ? 0.95 : 0.6);
    g.fillStyle = "rgba(20,30,10,0.55)";
    g.beginPath(); g.ellipse(32 + st, 41, 5.4, 7, 0.3, 0, TAU); g.fill();
    for (let i = 0; i < 3; i++) mLine(g, [[34 + st, 37 + i * 3], [39 + st, 35.5 + i * 3.4]], "rgba(20,30,10,0.5)", 0.6);
    mLine(g, [[24, 27], [27, 36], [24, 46.5]], "rgba(120,40,50,0.6)", 0.7);
    mLine(g, [[40.5, 27], [37.5, 37], [41, 47]], "rgba(120,40,50,0.6)", 0.7);
    mLine(g, [[32, 20.5], [31, 30]], "rgba(120,40,50,0.5)", 0.6);
    g.fillStyle = "rgba(255,255,255,0.36)";
    g.beginPath(); g.ellipse(26.4, 28, 2.5, 5.2, -0.4, 0, TAU); g.fill();
    if (atk) { mCrack(g, [[28, 25.5], [31, 33], [28, 40.5]], P.eye); mCrack(g, [[36.5, 30], [34, 38], [37.5, 46.5]], P.eye); }
  }, dead: function (g, P) {
    g.fillStyle = "rgba(96,140,60,0.78)";
    g.beginPath(); g.ellipse(32, 59.4, 19, 3.8, 0, 0, TAU); g.fill();
    mFill(g, 44, 60, P.body, function () {
      g.moveTo(19, 59); g.quadraticCurveTo(17, 47, 24, 45); g.lineTo(26, 51); g.lineTo(29, 46.5); g.lineTo(31, 59);
    });
    mFill(g, 46, 60, P.body, function () {
      g.moveTo(34, 59); g.lineTo(36.5, 49); g.lineTo(39, 53); g.lineTo(42, 47); g.quadraticCurveTo(47, 50, 45.5, 59);
    });
    mLine(g, [[26, 51], [36.5, 49.5]], "rgba(150,190,90,0.6)", 0.6);
    mLine(g, [[29, 47], [39, 53]], "rgba(150,190,90,0.5)", 0.5);
  } };

  // SWAMP LORD: bark and moss on two legs. Antlers, hanging vines, a green light in its chest.
  MONSTERS.swampLord = { draw: function (g, P, pose, dead) {
    const st = pose === 1 ? 1 : 0, wood = "#6a4a2a";
    mShadow(g, 17, dead);
    const b = mBiped(g, { hipY: 46, legW: 4.8, stance: 8.5, torsoY: 34, torsoRx: 15, torsoRy: 14.5,
                          armW: 4.4, armLen: 21, body: P.body, skin: P.skin, belly: true }, pose);
    mGlow(g, 32, 37.5, 9, hexRgb(P.eye), 0.8);
    mBall(g, 32, 37.5, 2.8, 3.5, mDead ? "#1a3018" : P.eye, 0, true);
    for (let i = 0; i < 3; i++) {
      g.strokeStyle = wood; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(24.5, 34 + i * 3.4); g.quadraticCurveTo(28, 35.6 + i * 3.4, 29.6, 34.6 + i * 3.4); g.stroke();
      g.beginPath(); g.moveTo(39.5, 34 + i * 3.4); g.quadraticCurveTo(36, 35.6 + i * 3.4, 34.4, 34.6 + i * 3.4); g.stroke();
    }
    mFill(g, 17, 33, "#2f5a2a", function () {
      g.moveTo(13.5, 26); g.quadraticCurveTo(32, 13.5, 50.5, 26); g.quadraticCurveTo(47, 31, 43, 28);
      g.quadraticCurveTo(40, 33, 36, 28.5); g.quadraticCurveTo(32, 34, 28, 28.5);
      g.quadraticCurveTo(24, 33, 21, 28); g.quadraticCurveTo(17, 31, 13.5, 26);
    });
    const VX = [17.5, 23.5, 40.5, 46.5];
    for (let i = 0; i < 4; i++) {
      const x = VX[i], sw = (i % 2 ? 1 : -1) * (st ? 1.6 : -1.6), len = 14 + (i % 2) * 5;
      g.strokeStyle = "#3f7a3a"; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(x, 28); g.bezierCurveTo(x + sw, 28 + len * 0.4, x - sw, 28 + len * 0.7, x + sw, 28 + len); g.stroke();
      mBall(g, x + sw, 28 + len, 1.2, 0.9, "#5aa04a", 0.6, true);
    }
    mBall(g, 17, 21.6, 2.6, 1.7, "#b0452e"); mBall(g, 20.6, 19.4, 1.9, 1.3, "#b0452e"); mBall(g, 46, 21, 2.4, 1.6, "#b0452e");
    for (let k = 0; k < 2; k++) {
      const h = b.hands[k];
      mBall(g, h[0], h[1], 4.4, 4.1, P.skin);
      mClaws(g, h[0], h[1], b.atk ? -1.57 : 1.57, 3, 4.6, wood);
    }
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      mHorn(g, 32 + s * 5, 14, 32 + s * 17, 3, 2, -2 * s, wood);
      mHorn(g, 32 + s * 11.5, 8.5, 32 + s * 18.5, 9.5, 1.1, 0, wood);
      mHorn(g, 32 + s * 9.5, 10, 32 + s * 9, 2.5, 1.1, 0, wood);
    }
    mBall(g, 32, 19.5, 7.8, 8.2, mTint(P.skin, -0.2));
    mPoly(g, [[26, 12.6], [38, 12.6], [39.5, 21], [32, 27.5], [24.5, 21]], "#7a6040");
    mLine(g, [[32, 13], [32, 17]], "rgba(20,12,6,0.5)", 0.5);
    mEye(g, 29, 18.4, 1.7, P.eye, false); mEye(g, 35, 18.4, 1.7, P.eye, false);
    g.fillStyle = "#140c06";
    g.beginPath(); g.moveTo(32, 20); g.lineTo(31.2, 22); g.lineTo(32.8, 22); g.fill();
    if (b.atk) { mMouth(g, 32, 24.4, 2.6, 1.9, 0); mGlow(g, 32, 24.4, 5, hexRgb(P.eye), 0.8); }
    else mLine(g, [[29.4, 24], [30.6, 24.8], [32, 24], [33.4, 24.8], [34.6, 24]], "#140c06", 0.6);
  } };

  // BONE WARDEN: a crowned skeleton behind a shield of fused ribs. A cold fire where its heart was.
  MONSTERS.boneWarden = { draw: function (g, P, pose, dead) {
    const bone = "#d9cfb4", iron = "#5a6070";
    mShadow(g, 16, dead);
    mFill(g, 20, 59, "#3a1c22", function () {
      g.moveTo(18, 22); g.lineTo(46, 22); g.lineTo(50.5, 56); g.lineTo(44, 51); g.lineTo(39, 58.5);
      g.lineTo(32, 52); g.lineTo(25, 58.5); g.lineTo(20, 51); g.lineTo(13.5, 56);
    });
    const b = mBiped(g, { hipY: 45, legW: 2.3, stance: 6.5, torsoY: 33, torsoRx: 11.5, torsoRy: 12.5, torso: "#1a1418",
                          armW: 2.3, armLen: 19, body: bone, skin: bone, shoulder: iron, foot: bone }, pose);
    mGlow(g, 32, 33, 8.5, hexRgb(P.eye), 0.8);
    mHorn(g, 32, 36.5, 32.4, 28, 2.2, 0.8, mDead ? "#1a1418" : P.eye);
    mLine(g, [[32, 23], [32, 46]], bone, 2);
    for (let i = 0; i < 5; i++) {
      const y = 26 + i * 3.6, w = 10.4 - Math.abs(i - 1.5) * 1.3;
      for (let p = 0; p < 2; p++) {
        g.strokeStyle = p ? bone : INK; g.lineWidth = p ? 1.5 : 2.4;
        g.beginPath(); g.moveTo(32 - w, y - 1.6); g.quadraticCurveTo(32, y + 2.6, 32 + w, y - 1.6); g.stroke();
      }
    }
    mPoly(g, [[24, 43.5], [32, 46], [40, 43.5], [37, 49], [32, 47.4], [27, 49]], bone);
    const hr = b.hands[1], hl = b.hands[0];
    mBlade(g, hr[0], hr[1], b.atk ? -1.85 : -1.3, 20, 2.3, "#c9c0a8");
    mBall(g, hr[0], hr[1], 2.6, 2.4, bone);
    const sx = b.atk ? hl[0] + 7 : hl[0] + 2, sy = b.atk ? hl[1] + 17 : hl[1] - 6;
    mBall(g, sx, sy, 8.6, 10, "#8a7a5a");
    for (let i = 0; i < 4; i++) {
      g.strokeStyle = bone; g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(sx - 6.5, sy - 5 + i * 3.4); g.quadraticCurveTo(sx, sy - 2.6 + i * 3.4, sx + 6.5, sy - 5 + i * 3.4); g.stroke();
    }
    mBall(g, sx, sy - 0.5, 3, 3.1, bone);
    g.fillStyle = "#14100c";
    g.beginPath(); g.arc(sx - 1.1, sy - 0.8, 0.8, 0, TAU); g.arc(sx + 1.1, sy - 0.8, 0.8, 0, TAU); g.fill();
    mBall(g, 32, 17, 8, 8.2, bone);
    mPoly(g, [[26.6, 22.4], [37.4, 22.4], [36, 26.6 + (b.atk ? 1.8 : 0)], [28, 26.6 + (b.atk ? 1.8 : 0)]], bone);
    for (let i = 0; i < 5; i++) mLine(g, [[28.6 + i * 1.7, 22.6], [28.6 + i * 1.7, 24.4]], "#14100c", 0.4);
    g.fillStyle = "#14100c";
    g.beginPath(); g.ellipse(28.8, 17.2, 2.4, 2.8, 0.15, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(35.2, 17.2, 2.4, 2.8, -0.15, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(32, 19.6); g.lineTo(31, 21.8); g.lineTo(33, 21.8); g.fill();
    mEye(g, 28.8, 17.2, 1.3, P.eye, false); mEye(g, 35.2, 17.2, 1.3, P.eye, false);
    mPoly(g, [[24.4, 12.6], [39.6, 12.6], [40.6, 8.6], [37.6, 11], [35, 6.6], [32, 10.4], [29, 6.6], [26.4, 11], [23.4, 8.6]], iron);
    mBall(g, 32, 11.6, 1, 1, P.eye, 0, true);
  } };

  // SLAG TITAN: a furnace that got up and walked. Basalt plates over seams of live metal.
  MONSTERS.slagTitan = { draw: function (g, P, pose, dead) {
    const rock = "#3a2c28", rock2 = "#5a443c", hot = P.eye;
    mShadow(g, 18, dead);
    const b = mBiped(g, { hipY: 46, legW: 5.2, stance: 9, torsoY: 34, torsoRx: 16, torsoRy: 14.5,
                          armW: 5, armLen: 20, body: rock, skin: rock2 }, pose);
    mGlow(g, 32, 35, 12, hexRgb(hot), 0.75);
    mPoly(g, [[18, 26], [30, 22], [31, 34], [21, 37]], rock2);
    mPoly(g, [[34, 22], [46, 26], [43, 37], [33, 34]], rock2);
    mPoly(g, [[22, 39.5], [31, 36.5], [33, 36.5], [42, 39.5], [38, 47.5], [26, 47.5]], rock);
    mCrack(g, [[31.6, 22], [32, 35.4], [21.6, 38.4]], hot);
    mCrack(g, [[32, 35.4], [42.4, 38.4]], hot);
    mCrack(g, [[26, 47.5], [29, 41.5], [35, 41.5], [38, 47.5]], hot);
    mCrack(g, [[22, 29], [26, 31], [24.5, 34]], hot); mCrack(g, [[41, 28.5], [38, 31.5]], hot);
    mPoly(g, [[11, 25], [14.5, 14], [18, 21], [21, 15.5], [22.5, 25]], rock);
    mPoly(g, [[53, 25], [49.5, 14], [46, 21], [43, 15.5], [41.5, 25]], rock);
    for (let k = 0; k < 2; k++) {
      const h = b.hands[k];
      mBall(g, h[0], h[1], 5.7, 5.3, rock2);
      mCrack(g, [[h[0] - 3, h[1] - 1.5], [h[0], h[1] + 0.6], [h[0] + 2.6, h[1] - 2]], hot);
      if (b.atk) mGlow(g, h[0], h[1], 11, hexRgb(hot), 0.8);
    }
    mPoly(g, [[24, 10.5], [40, 10.5], [42, 20], [38, 27.5], [26, 27.5], [22, 20]], rock2);
    mPoly(g, [[26, 10.5], [28, 5.5], [30.5, 10.5]], rock); mPoly(g, [[33.5, 10.5], [36, 4.5], [38, 10.5]], rock);
    if (!mDead) {
      mGlow(g, 28, 17.6, 5, hexRgb(hot), 0.8); mGlow(g, 36, 17.6, 5, hexRgb(hot), 0.8);
      mPoly(g, [[25.4, 16.4], [30.4, 17.8], [30.4, 19.2], [25.6, 18.8]], "#fff0c0", false);
      mPoly(g, [[38.6, 16.4], [33.6, 17.8], [33.6, 19.2], [38.4, 18.8]], "#fff0c0", false);
    }
    const jaw = b.atk ? 2 : 0;
    mPoly(g, [[27.4, 21.6], [36.6, 21.6], [35.6, 25.4 + jaw], [28.4, 25.4 + jaw]], "#200a04", false);
    mGlow(g, 32, 23.6 + jaw / 2, 5.5 + jaw, hexRgb(hot), 0.85);
    for (let i = 0; i < 4; i++) mPoly(g, [[28.2 + i * 2.2, 21.6], [29.9 + i * 2.2, 21.6], [29, 23.2]], rock, false);
    mCrack(g, [[24.5, 12], [27, 14.5]], hot); mCrack(g, [[39.6, 12.4], [37.4, 14.6]], hot);
  } };

  // THE CINDER KING: crowned, winged, and burning from the inside.
  MONSTERS.boss = { draw: function (g, P, pose, dead) {
    const st = pose === 1 ? 1 : 0, hot = "#ff8a30", gold = "#e2b23c", armour = "#7a1a14";
    mShadow(g, 20, dead);
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1, X = function (d) { return 32 + s * d; };
      mFill(g, 2, 46, "#3a0a0c", function () {
        g.moveTo(X(10), 22); g.quadraticCurveTo(X(25), 0 - st, X(31), 13);
        g.lineTo(X(27), 21); g.lineTo(X(31.5), 30); g.lineTo(X(25.5), 33.5); g.lineTo(X(28.5), 44.5);
        g.quadraticCurveTo(X(16), 40, X(10), 34);
      });
      mLine(g, [[X(11), 23], [X(24), 6], [X(30.5), 13.5]], "#7a1a1c", 0.8);
      mLine(g, [[X(24), 6], [X(27), 21]], "#7a1a1c", 0.6); mLine(g, [[X(18), 14], [X(25.5), 33]], "#7a1a1c", 0.6);
    }
    const b = mBiped(g, { hipY: 47, legW: 5, stance: 9, torsoY: 34, torsoRx: 16, torsoRy: 15,
                          armW: 4.8, armLen: 20, body: P.body, skin: P.skin, belly: true, foot: "#1a0808" }, pose);
    mGlow(g, 32, 36, 10, "255,150,50", 0.75);
    mCrack(g, [[24, 27], [29, 32], [27, 39.5]], hot); mCrack(g, [[40, 27], [35, 32], [37, 39.5]], hot);
    mCrack(g, [[29, 32], [35, 32]], hot); mCrack(g, [[32, 32], [32, 43]], hot);
    mPoly(g, [[21.5, 23], [42.5, 23], [38.5, 28.5], [32, 30.5], [25.5, 28.5]], gold);
    mBall(g, 32, 26.4, 1.7, 1.7, "#d8303a", 0, true);
    mBall(g, 15.5, 24, 6.6, 5.3, armour); mBall(g, 48.5, 24, 6.6, 5.3, armour);
    mHorn(g, 12.5, 21.5, 8, 12, 1.8, 1, BONE);  mHorn(g, 16.5, 20, 15, 11, 1.6, 0.6, BONE);
    mHorn(g, 51.5, 21.5, 56, 12, 1.8, -1, BONE); mHorn(g, 47.5, 20, 49, 11, 1.6, -0.6, BONE);
    mPoly(g, [[25, 46], [39, 46], [36.5, 56], [32, 58.5], [27.5, 56]], armour);
    mLine(g, [[21, 45.6], [43, 45.6]], gold, 1.4);
    mBall(g, 32, 47.4, 2.9, 2.8, BONE);
    g.fillStyle = "#140608";
    g.beginPath(); g.arc(30.9, 47, 0.8, 0, TAU); g.arc(33.1, 47, 0.8, 0, TAU); g.fill();
    for (let k = 0; k < 2; k++) {
      const h = b.hands[k];
      mBall(g, h[0], h[1], 4.9, 4.5, P.skin);
      mClaws(g, h[0], h[1], b.atk ? -1.57 : 1.57, 4, 5.4, BONE);
      if (b.atk) { mGlow(g, h[0], h[1] - 5, 13, "255,170,60", 0.95); mBall(g, h[0], h[1] - 5, 3.6, 3.6, "#ffd75e", 0, true); }
    }
    mHorn(g, 24, 13.5, 7.5, -1, 3.7, -5.5, BONE); mHorn(g, 40, 13.5, 56.5, -1, 3.7, 5.5, BONE);
    mHorn(g, 23, 19, 15, 23.5, 2, 2, BONE);       mHorn(g, 41, 19, 49, 23.5, 2, -2, BONE);
    mBall(g, 32, 17.4, 10.5, 9.6, P.skin);
    mPoly(g, [[22.5, 14.6], [32, 17], [41.5, 14.6], [40, 11.4], [32, 13.8], [24, 11.4]], P.body, false);
    mEye(g, 27.4, 17.2, 2.3, P.eye); mEye(g, 36.6, 17.2, 2.3, P.eye);
    mLine(g, [[31, 19.6], [31.3, 20.8]], "#140608", 0.5); mLine(g, [[33, 19.6], [32.7, 20.8]], "#140608", 0.5);
    mMouth(g, 32, 23.6, 6.6, b.atk ? 4 : 2.2, 6);
    if (b.atk) mGlow(g, 32, 24.4, 6, "255,150,50", 0.9);
    mHorn(g, 29.5, 27, 29, 31, 1, 0.4, P.body); mHorn(g, 32, 27.4, 32, 32.5, 1.1, 0, P.body); mHorn(g, 34.5, 27, 35, 31, 1, -0.4, P.body);
    mPoly(g, [[23.4, 10.6], [40.6, 10.6], [42, 4.4], [37.6, 8], [35, 2.4], [32, 7], [29, 2.4], [26.4, 8], [22, 4.4]], gold);
    mBall(g, 32, 8.8, 1.3, 1.3, "#d8303a", 0, true); mBall(g, 27, 9.2, 0.9, 0.9, "#8ad8ff", 0, true); mBall(g, 37, 9.2, 0.9, 0.9, "#8ad8ff", 0, true);
    mGlow(g, 12, 44, 2.6, "255,170,60", 0.7); mGlow(g, 53, 38, 2.2, "255,170,60", 0.7); mGlow(g, 46, 52, 2.4, "255,170,60", 0.6);
  } };

  // What is left: a pool of blood and the body on its side, flattened as if seen from above.
  function mCorpse(g, P, def) {
    g.fillStyle = def.blood || "rgba(58,8,10,0.9)";
    g.beginPath(); g.ellipse(32, 59, 24, 4.4, 0, 0, TAU); g.fill();
    g.fillStyle = "rgba(120,16,20,0.55)";
    g.beginPath(); g.ellipse(29, 58.6, 15, 2.6, 0, 0, TAU); g.fill();
    g.save();
    g.translate(32, 57.4); g.scale(1, 0.37); g.rotate(-1.43); g.translate(-32, -38);
    mDead = true;
    try { def.draw(g, P, 0, true); } finally { mDead = false; }
    g.restore();
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = "rgba(20,4,6,0.4)"; g.fillRect(0, 0, 64, 64);
    g.globalCompositeOperation = "source-over";
  }

  // Five frames per monster: two walk frames, an attack, a pain flash, the remains.
  function buildMonster(type) {
    const def = MONSTERS[type] || MONSTERS.imp, P = (ETYPES[type] || ETYPES.imp).pal;
    const frame = function (paint) {
      const c = document.createElement("canvas");
      c.width = c.height = SPR;
      const g = c.getContext("2d");
      g.scale(SPR / 64, SPR / 64);
      g.lineJoin = "round"; g.lineCap = "round";
      paint(g);
      return c;
    };
    return [
      frame(function (g) { def.draw(g, P, 0, false); }),
      frame(function (g) { def.draw(g, P, 1, false); }),
      frame(function (g) { def.draw(g, P, 2, false); }),
      frame(function (g) {
        g.save(); g.translate(32, 60); g.rotate(0.09); g.translate(-30.5, -60);
        def.draw(g, P, 0, false);
        g.restore();
        g.globalCompositeOperation = "source-atop";
        g.fillStyle = "rgba(255,236,224,0.46)"; g.fillRect(0, 0, 64, 64);
      }),
      frame(function (g) { if (def.dead) def.dead(g, P); else mCorpse(g, P, def); })
    ];
  }

  function buildItems() {
    const out = {};
    out.h = mkTex(TEX, function (g) {
      g.fillStyle = "#e8e8f0"; g.fillRect(18, 34, 28, 22);
      g.fillStyle = "#c9333f"; g.fillRect(28, 38, 8, 14); g.fillRect(22, 42, 20, 6);
      g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(18, 52, 28, 4);
    });
    out.a = mkTex(TEX, function (g) {
      g.fillStyle = "#8a6b2a"; g.fillRect(18, 40, 28, 16);
      g.fillStyle = "#ffd75e"; g.fillRect(18, 36, 28, 6);
      g.fillStyle = "#5e4718"; g.fillRect(20, 44, 24, 2); g.fillRect(20, 50, 24, 2);
    });
    out.s = mkTex(TEX, function (g) {
      g.fillStyle = "#5e2a1a"; g.fillRect(16, 42, 32, 14);
      g.fillStyle = "#c9333f"; g.fillRect(16, 38, 32, 6);
      g.fillStyle = "#ffd75e";
      for (let i = 0; i < 4; i++) g.fillRect(19 + i * 8, 45, 4, 8);
    });
    out.c = mkTex(TEX, function (g) {
      g.fillStyle = "#12303e"; g.fillRect(20, 34, 24, 22);
      g.fillStyle = "#8ad8ff"; g.fillRect(24, 38, 16, 6); g.fillRect(24, 48, 16, 4);
      g.fillStyle = "#d5f4ff"; g.fillRect(28, 39, 8, 4);
    });
    function keycard(face, edge) {
      return mkTex(TEX, function (g) {
        g.fillStyle = "#1a1520"; g.fillRect(14, 28, 36, 24);
        g.fillStyle = face;      g.fillRect(16, 30, 32, 20);
        g.fillStyle = edge;      g.fillRect(16, 30, 32, 5);
        g.fillStyle = "#0c0d12"; g.fillRect(20, 42, 14, 4);         // chip
        g.fillStyle = "#fff8d0"; g.fillRect(38, 42, 6, 6);          // hologram square
      });
    }
    out.k = keycard("#c9333f", "#ff8a70"); // RED keycard
    out.b = keycard("#3a6ad8", "#8ad8ff"); // BLUE keycard
    out.y = keycard("#e0c020", "#fff08a"); // YELLOW keycard
    out.p = mkTex(TEX, function (g) { // rapid-fire mod (yellow bolt)
      g.fillStyle = "#1a1e28"; g.beginPath(); g.arc(32, 38, 15, 0, 7); g.fill();
      g.fillStyle = "#ffd75e"; g.beginPath();
      g.moveTo(34, 26); g.lineTo(26, 40); g.lineTo(32, 40); g.lineTo(30, 50); g.lineTo(40, 36); g.lineTo(34, 36); g.closePath(); g.fill();
    });
    out.x = mkTex(TEX, function (g) { // spread mod (fan of pellets)
      g.fillStyle = "#281c1a"; g.beginPath(); g.arc(32, 38, 15, 0, 7); g.fill();
      g.fillStyle = "#ff9a50";
      for (let i = -2; i <= 2; i++) g.fillRect(32 + i * 4, 44 - Math.abs(i) * 3, 3, 6 + (2 - Math.abs(i)) * 4);
    });
    out.l = mkTex(TEX, function (g) { // lifesteal mod (green heart)
      g.fillStyle = "#101f14"; g.beginPath(); g.arc(32, 38, 15, 0, 7); g.fill();
      g.fillStyle = "#63d97a";
      g.beginPath(); g.arc(28, 34, 5, 0, 7); g.arc(36, 34, 5, 0, 7);
      g.moveTo(23, 36); g.lineTo(32, 48); g.lineTo(41, 36); g.closePath(); g.fill();
    });
    out.z = mkTex(TEX, function (g) { // mine pack
      g.fillStyle = "#1a1a1e"; g.fillRect(20, 36, 24, 18);
      g.fillStyle = "#3a3a44"; g.fillRect(22, 38, 20, 14);
      g.fillStyle = "#c9333f"; g.beginPath(); g.arc(32, 34, 6, 0, 7); g.fill();
      g.fillStyle = "#ffd75e"; g.fillRect(24, 44, 16, 3);
      g.fillStyle = "#0c0d12"; g.fillRect(28, 48, 8, 3);
    });
    out.W = mkTex(TEX, function (g) {
      g.fillStyle = "#3a2a18"; g.fillRect(14, 44, 14, 8);
      g.fillStyle = "#4a4f5e"; g.fillRect(24, 42, 28, 5); g.fillRect(24, 48, 28, 4);
      g.fillStyle = "#ffd75e"; g.fillRect(48, 41, 4, 12);
    });
    out.Q = mkTex(TEX, function (g) {
      g.fillStyle = "#1c2f42"; g.fillRect(16, 42, 32, 10);
      g.fillStyle = "#8ad8ff"; g.fillRect(20, 44, 8, 6); g.fillRect(40, 44, 8, 6);
      g.fillStyle = "#d5f4ff"; g.fillRect(44, 40, 6, 4);
    });
    out.Y = mkTex(TEX, function (g) { // BFG
      g.fillStyle = "#14301c"; g.fillRect(12, 38, 40, 16);
      g.fillStyle = "#2a6040"; g.fillRect(14, 40, 36, 12);
      g.fillStyle = "#7dff9a"; g.fillRect(18, 42, 10, 8); g.fillRect(36, 42, 10, 8);
      g.fillStyle = "#d5ffe0"; g.beginPath(); g.arc(32, 34, 6, 0, 7); g.fill();
      g.fillStyle = "#ffd75e"; g.fillRect(12, 52, 40, 3);
    });
    out.v = mkTex(TEX, function (g) { // combat armor chestplate
      g.fillStyle = "#1a2430"; g.fillRect(16, 22, 32, 36);
      g.fillStyle = "#3a5068"; g.fillRect(18, 24, 28, 30);          // plate
      g.fillStyle = "#5a7a98"; g.fillRect(20, 26, 24, 10);          // collar
      g.fillStyle = "#8ad8ff"; g.fillRect(22, 28, 20, 3);           // trim
      g.fillStyle = "#2a3848"; g.fillRect(18, 38, 12, 14); g.fillRect(34, 38, 12, 14); // abs
      g.fillStyle = "#4a90b8"; g.fillRect(28, 40, 8, 10);           // core gem
      g.fillStyle = "#ffd75e"; g.fillRect(26, 36, 12, 3);
      // shoulder pads
      g.fillStyle = "#4a6078"; g.fillRect(10, 24, 10, 12); g.fillRect(44, 24, 10, 12);
      g.fillStyle = "#8ad8ff"; g.fillRect(12, 26, 6, 2); g.fillRect(46, 26, 6, 2);
    });
    out.t = mkTex(TEX, function (g) { // swamp tree
      g.fillStyle = "#3a2810"; g.fillRect(28, 36, 8, 24);
      g.fillStyle = "#1a4020";
      g.beginPath(); g.ellipse(32, 28, 18, 16, 0, 0, 7); g.fill();
      g.fillStyle = "#2a6030";
      g.beginPath(); g.ellipse(32, 22, 14, 12, 0, 0, 7); g.fill();
      g.fillStyle = "#4a8050";
      g.beginPath(); g.ellipse(32, 18, 9, 8, 0, 0, 7); g.fill();
    });
    out.r = mkTex(TEX, function (g) { // supply crate
      g.fillStyle = "#5e3a18"; g.fillRect(16, 30, 32, 28);
      g.fillStyle = "#8a5a28"; g.fillRect(18, 32, 28, 24);
      g.fillStyle = "#2a1808"; g.fillRect(16, 42, 32, 3);
      g.fillStyle = "#ffd75e"; g.fillRect(28, 36, 8, 8);
      g.fillStyle = "#0c0d12"; g.fillRect(30, 38, 4, 4);
    });
    out.i = mkTex(TEX, function (g) { // bone idol
      g.fillStyle = "#d8c9a8"; g.fillRect(26, 20, 12, 10);
      g.fillStyle = "#c8b898"; g.fillRect(22, 30, 20, 24);
      g.fillStyle = "#1a1010"; g.fillRect(28, 24, 3, 3); g.fillRect(35, 24, 3, 3);
      g.fillStyle = "#8a7a60"; g.fillRect(30, 40, 4, 12);
      g.fillStyle = "#e8dcc0"; g.fillRect(18, 48, 6, 10); g.fillRect(40, 48, 6, 10);
    });
    out.u = mkTex(TEX, function (g) { // burial urn
      g.fillStyle = "#4a3a28"; g.fillRect(22, 28, 20, 28);
      g.fillStyle = "#6a5040"; g.fillRect(24, 30, 16, 24);
      g.fillStyle = "#ffd75e"; g.fillRect(26, 36, 12, 3);
      g.fillStyle = "#2a2018"; g.beginPath(); g.ellipse(32, 28, 12, 4, 0, 0, 7); g.fill();
    });
    out.f = mkTex(TEX, function (g) { // slag / furnace pile
      g.fillStyle = "#2a1810"; g.fillRect(14, 40, 36, 18);
      g.fillStyle = "#5a2810"; g.fillRect(18, 34, 28, 16);
      g.fillStyle = "#ff7043"; g.fillRect(24, 30, 16, 10);
      g.fillStyle = "#ffd75e"; g.fillRect(28, 28, 8, 6);
    });
    out.B = mkTex(TEX, function (g) { // barrel
      g.fillStyle = "#3a4254"; g.fillRect(20, 26, 24, 34);
      g.fillStyle = "#2a2f3d"; g.fillRect(20, 26, 24, 4); g.fillRect(20, 56, 24, 4);
      g.fillStyle = "#ffd75e"; g.fillRect(20, 40, 24, 6);
      g.fillStyle = "#0c0d12";
      for (let i = 0; i < 3; i++) g.fillRect(22 + i * 8, 41, 5, 4);
      g.fillStyle = "#63d97a"; g.beginPath(); g.ellipse(32, 27, 10, 3, 0, 0, 7); g.fill();
    });
    out.n = mkTex(TEX, function (g) { // chainsaw pickup
      g.fillStyle = "#3a3a3a"; g.fillRect(14, 38, 36, 10); // body
      g.fillStyle = "#88cc44"; g.fillRect(42, 36, 8, 14);  // blade guard
      g.fillStyle = "#cccc44"; // chain teeth
      for (let i = 0; i < 5; i++) g.fillRect(14 + i * 7, 34, 4, 4);
      g.fillStyle = "#2a1808"; g.fillRect(16, 46, 20, 8);  // handle
      g.fillStyle = "#444"; g.fillRect(44, 40, 4, 6);      // tip
    });
    out.m = mkTex(TEX, function (g) { // rocket launcher pickup
      g.fillStyle = "#5a2810"; g.fillRect(12, 40, 40, 10);
      g.fillStyle = "#8a4820"; g.fillRect(14, 42, 36, 6);
      g.fillStyle = "#1a0c06"; g.fillRect(48, 41, 4, 8);   // barrel hole
      g.fillStyle = "#ff7722"; g.beginPath(); g.arc(50, 45, 3, 0, 7); g.fill();
      g.fillStyle = "#4a3020"; g.fillRect(16, 48, 24, 8);  // grip
      g.fillStyle = "#ffd75e"; g.fillRect(12, 40, 40, 2);  // stripe
    });
    out.o = mkTex(TEX, function (g) { // rocket ammo
      g.fillStyle = "#5a2810"; g.fillRect(22, 28, 8, 26);
      g.fillStyle = "#ff7722"; g.beginPath(); g.moveTo(26, 20); g.lineTo(20, 30); g.lineTo(32, 30); g.fill();
      g.fillStyle = "#ffd75e"; g.fillRect(22, 48, 8, 4);
      for (let i = 0; i < 3; i++) g.fillRect(24 + i * 2, 54 + i, 2, 3);
    });
    out.mineFloor = mkTex(TEX, function (g) { // armed sticky mine on the floor
      g.fillStyle = "#12141a"; g.beginPath(); g.arc(32, 44, 12, 0, 7); g.fill();
      g.fillStyle = "#2a2c34"; g.beginPath(); g.arc(32, 42, 9, 0, 7); g.fill();
      g.fillStyle = "#c9333f"; g.beginPath(); g.arc(32, 40, 3.5, 0, 7); g.fill();
      g.fillStyle = "#1a1a1e";
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; g.fillRect(32 + Math.cos(a) * 12 - 1, 44 + Math.sin(a) * 12 - 3, 3, 5); }
    });
    out.e = mkTex(TEX, function (g) { // berserk sphere
      g.fillStyle = "rgba(200,30,30,0.9)";
      g.beginPath(); g.arc(32, 36, 16, 0, 7); g.fill();
      g.fillStyle = "#ff8a50"; g.beginPath(); g.arc(32, 32, 10, 0, 7); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(32, 30, 5, 0, 7); g.fill();
      g.fillStyle = "#c9333f"; g.font = "bold 10px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("!", 32, 44);
    });
    return out;
  }

  // deterministic speckle/grime - cheap way to add a lot of texture detail
  function speckle(g, seed, n, colors, sMin, sMax) {
    let s = seed | 0 || 7;
    const rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < n; i++) {
      g.fillStyle = colors[(rnd() * colors.length) | 0];
      g.globalAlpha = 0.18 + rnd() * 0.3;
      const sz = sMin + rnd() * (sMax - sMin);
      g.fillRect(rnd() * 64, rnd() * 64, sz, sz);
    }
    g.globalAlpha = 1;
  }

  // ---- floor & ceiling textures (themed per level) ----
  function buildFloorTex(theme) {
    const pals = {
      hangar:  { base: "#2a3038", tints: ["#323840", "#2e343c", "#383e48", "#262c34"], grout: "#1a1e24", speck: ["#1a1e24", "#3a4250", "#12161c"] },
      swamp:   { base: "#1a2818", tints: ["#243820", "#1e301c", "#2a4024", "#162416"], grout: "#0e160c", speck: ["#0e160c", "#3a6040", "#102010"] },
      dungeon: { base: "#2a2420", tints: ["#3a3228", "#322a22", "#403830", "#2a221c"], grout: "#1a1612", speck: ["#1a1612", "#4a4034", "#12100c"] },
      foundry: { base: "#2a1a14", tints: ["#3a2218", "#301c14", "#422820", "#241410"], grout: "#140c08", speck: ["#140c08", "#5a3020", "#1a100c"] },
      throne:  { base: "#1a1010", tints: ["#2a1818", "#221414", "#321c1c", "#180c0c"], grout: "#0c0808", speck: ["#0c0808", "#4a2020", "#100808"] }
    };
    const p = pals[theme] || pals.hangar;
    return mkTex(64, function (g) {
      g.fillStyle = p.base; g.fillRect(0, 0, 64, 64);
      for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
        g.fillStyle = p.tints[(sx + sy * 2 + ((sx ^ sy) & 1)) % 4];
        g.fillRect(sx * 32 + 1, sy * 32 + 1, 30, 30);
      }
      g.fillStyle = p.grout;
      g.fillRect(0, 0, 64, 1); g.fillRect(0, 32, 64, 2); g.fillRect(0, 63, 64, 1);
      g.fillRect(0, 0, 1, 64); g.fillRect(32, 0, 2, 64); g.fillRect(63, 0, 1, 64);
      speckle(g, 1234 + (theme || "").length * 17, 90, p.speck, 1, 3);
      g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(8, 6); g.lineTo(16, 14); g.lineTo(13, 24); g.stroke();
      g.beginPath(); g.moveTo(46, 40); g.lineTo(52, 50); g.lineTo(60, 54); g.stroke();
    });
  }
  function buildCeilTex(theme) {
    const pals = {
      hangar:  { a: "#151823", b: "#181c29", c: "#131622", rivet: "#2c3448", strip: "#3a4f6e" },
      swamp:   { a: "#101810", b: "#142014", c: "#0c140c", rivet: "#2a4030", strip: "#3a7050" },
      dungeon: { a: "#141210", b: "#1c1814", c: "#100e0c", rivet: "#3a3228", strip: "#5a4a38" },
      foundry: { a: "#1a1010", b: "#241414", c: "#140c0c", rivet: "#4a2820", strip: "#8a4030" },
      throne:  { a: "#120808", b: "#1a0c0c", c: "#0c0606", rivet: "#4a1818", strip: "#8a3030" }
    };
    const p = pals[theme] || pals.hangar;
    return mkTex(64, function (g) {
      g.fillStyle = p.a; g.fillRect(0, 0, 64, 64);
      for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
        g.fillStyle = (sx + sy) % 2 ? p.b : p.c;
        g.fillRect(sx * 32 + 1, sy * 32 + 1, 30, 30);
      }
      g.fillStyle = "#0a0c14";
      g.fillRect(0, 31, 64, 2); g.fillRect(31, 0, 2, 64);
      g.fillStyle = p.rivet;
      for (const pt of [[5,5],[27,5],[37,5],[59,5],[5,27],[59,27],[5,37],[59,37],[5,59],[27,59],[37,59],[59,59]])
        g.fillRect(pt[0], pt[1], 2, 2);
      g.fillStyle = p.strip; g.fillRect(12, 14, 8, 2); g.fillRect(44, 46, 8, 2);
      speckle(g, 777, 60, [p.a, p.b, p.c], 1, 3);
    });
  }
  function texPixels(c) {
    return new Uint32Array(c.getContext("2d").getImageData(0, 0, c.width, c.height).data.buffer.slice(0));
  }
  const THEME_FLOOR = {};
  const THEME_CEIL = {};
  ["hangar", "swamp", "dungeon", "foundry", "throne"].forEach(function (t) {
    THEME_FLOOR[t] = texPixels(buildFloorTex(t));
    THEME_CEIL[t] = texPixels(buildCeilTex(t));
  });
  let FLOOR_PIX = THEME_FLOOR.hangar;
  let CEIL_PIX = THEME_CEIL.hangar;

  // warm muzzle-light glow (cached radial sprite, composited when firing)
  const MUZZ_GLOW = (function () {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(128, 128, 8, 128, 128, 128);
    grd.addColorStop(0, "rgba(255,220,150,0.55)");
    grd.addColorStop(0.4, "rgba(255,170,80,0.22)");
    grd.addColorStop(1, "rgba(255,140,60,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    return c;
  })();

  // ============================ FX HELPERS ============================
  // Soft round glow sprites, cached per colour. Drawn additively they are the
  // projectiles, sparks, explosions and light blooms.
  const GLOWS = {};
  function glowSprite(rgb) {            // rgb = "255,170,80"
    let c = GLOWS[rgb];
    if (c) return c;
    c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0,    "rgba(255,255,255,1)");
    grd.addColorStop(0.18, "rgba(" + rgb + ",0.95)");
    grd.addColorStop(0.5,  "rgba(" + rgb + ",0.32)");
    grd.addColorStop(1,    "rgba(" + rgb + ",0)");
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    GLOWS[rgb] = c;
    return c;
  }
  // "#ffb060" -> "255,176,96" (cached)
  const HEX_RGB = {};
  function hexRgb(hex) {
    let v = HEX_RGB[hex];
    if (v) return v;
    const h = hex.charAt(0) === "#" ? hex.slice(1) : hex;
    const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16) || 0;
    v = HEX_RGB[hex] = ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255);
    return v;
  }
  // fog steps and light tints are precomputed so the per-column loops never build strings
  const FOG_STEPS = 24, FOG_MAX = 0.78;
  const FOG_STYLE = [];
  for (let i = 0; i <= FOG_STEPS; i++) FOG_STYLE.push("rgba(6,7,12," + (i / FOG_STEPS * FOG_MAX).toFixed(3) + ")");
  function fogIndex(d) {
    if (d <= 3.4) return 0;
    const a = Math.min(0.72, (d - 3.4) * 0.13);
    return (a / FOG_MAX * FOG_STEPS) | 0;
  }
  const LIGHT_STYLES = {}, RGB_PARTS = {};
  function lightStyles(rgb) {
    let a = LIGHT_STYLES[rgb];
    if (a) return a;
    a = [];
    for (let i = 0; i <= 16; i++) a.push("rgba(" + rgb + "," + (i / 16 * 0.5).toFixed(3) + ")");
    LIGHT_STYLES[rgb] = a;
    return a;
  }
  // what each ranged demon throws (also the colour of the light it casts)
  const PROJ_RGB = {
    caster: "200,138,255", gunner: "255,208,122", nightmare: "255,102,204", jelly: "150,255,128",
    cultist: "255,144,192", boss: "255,138,80", swampLord: "136,255,102", slagTitan: "255,136,68"
  };

  // ============================ WEAPON ART ============================
  // First-person view models, drawn once into offscreen canvases. Each one is
  // authored in a 160x120 box with the origin at the bottom centre (x right,
  // y up is negative), at GS pixels per unit so it stays sharp at 960x600.
  const GS = 4, GUN_W = 160, GUN_H = 120;
  function gunCanvas(draw) {
    const c = document.createElement("canvas");
    c.width = GUN_W * GS; c.height = GUN_H * GS;
    const g = c.getContext("2d");
    g.scale(GS, GS);
    g.translate(GUN_W / 2, GUN_H);
    g.lineJoin = "round"; g.lineCap = "round";
    draw(g);
    return c;
  }
  function gPoly(g, pts, fill, stroke, lw) {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 0.6; g.stroke(); }
  }
  function gRound(g, x, y, w, h, r, fill, stroke, lw) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 0.6; g.stroke(); }
  }
  // left-to-right gradient: the way a rounded metal surface catches light
  function gMetal(g, x0, x1, stops) {
    const grd = g.createLinearGradient(x0, 0, x1, 0);
    for (let i = 0; i < stops.length; i++) grd.addColorStop(stops[i][0], stops[i][1]);
    return grd;
  }
  const STEEL = [[0, "#0c0e14"], [0.22, "#3b4356"], [0.42, "#6d7890"], [0.6, "#2e3545"], [1, "#0a0c11"]];
  const GUNMETAL = [[0, "#07090d"], [0.25, "#262c39"], [0.45, "#4a5366"], [0.62, "#1d222d"], [1, "#06070a"]];
  const WOOD = [[0, "#3a200e"], [0.3, "#8a5626"], [0.5, "#a86c32"], [0.72, "#6b4018"], [1, "#2e1808"]];
  // a forearm in a dark sleeve, tapering toward the wrist, ending in a gloved fist
  function gArm(g, x0, y0, x1, y1, w0, w1) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const grd = g.createLinearGradient(x0 + nx * w0, y0 + ny * w0, x0 - nx * w0, y0 - ny * w0);
    grd.addColorStop(0, "#14161f"); grd.addColorStop(0.45, "#343a4c"); grd.addColorStop(1, "#0d0f15");
    gPoly(g, [x0 + nx * w0, y0 + ny * w0, x1 + nx * w1, y1 + ny * w1, x1 - nx * w1, y1 - ny * w1, x0 - nx * w0, y0 - ny * w0], grd, "#05060a", 0.7);
    // cuff
    const cx = x1 - dx / len * 3, cy = y1 - dy / len * 3;
    g.strokeStyle = "#ffd75e"; g.lineWidth = 1.1;
    g.beginPath(); g.moveTo(cx + nx * w1, cy + ny * w1); g.lineTo(cx - nx * w1, cy - ny * w1); g.stroke();
  }
  function gFist(g, x, y, rx, ry, rot) {
    g.save();
    g.translate(x, y); g.rotate(rot || 0);
    const grd = g.createRadialGradient(-rx * 0.3, -ry * 0.4, 1, 0, 0, Math.max(rx, ry) * 1.15);
    grd.addColorStop(0, "#565d70"); grd.addColorStop(0.55, "#2a2f3c"); grd.addColorStop(1, "#10121a");
    g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = grd; g.fill();
    g.strokeStyle = "#05060a"; g.lineWidth = 0.7; g.stroke();
    // knuckle plates
    g.fillStyle = "rgba(160,172,200,0.35)";
    for (let i = -1; i <= 1; i++) { g.beginPath(); g.ellipse(i * rx * 0.48, -ry * 0.45, rx * 0.17, ry * 0.16, 0, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = 0.5;
    for (let i = -1; i <= 0; i++) { g.beginPath(); g.moveTo(i * rx * 0.48 + rx * 0.24, -ry * 0.7); g.lineTo(i * rx * 0.48 + rx * 0.24, ry * 0.3); g.stroke(); }
    g.restore();
  }
  function gMuzzle(g, x, y, rx, ry) {
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = "#020203"; g.fill();
    g.strokeStyle = "rgba(170,182,210,0.55)"; g.lineWidth = 0.6; g.stroke();
  }

  // where the shot leaves each gun (model units), and how wide its flash is
  const GUN_MUZZLE = [
    { x: 0, y: -88, flash: 20 }, { x: 0, y: -103, flash: 30 }, { x: 0, y: -101, flash: 24 },
    { x: 0, y: -104, flash: 44 }, { x: 0, y: -108, flash: 0 }, { x: 0, y: -106, flash: 34 }
  ];

  function buildGuns() {
    const guns = [];

    // ---------- 0: PISTOL (plus the gold skin for beating the campaign) ----------
    const pistol = function (gold) {
      return gunCanvas(function (g) {
        const slide = gold ? [[0, "#3a2a08"], [0.25, "#a8842e"], [0.45, "#ffe8a0"], [0.62, "#c9a24a"], [1, "#2c1f06"]] : STEEL;
        gArm(g, -36, 10, -12, -14, 14, 9);
        gArm(g, 36, 10, 13, -14, 14, 9);
        // grip + frame
        gPoly(g, [-9, -42, 9, -42, 11, -4, -11, -4], gMetal(g, -11, 11, GUNMETAL), "#05060a");
        // slide: a long box seen from behind, narrowing with distance
        gPoly(g, [-6.5, -86, 6.5, -86, 10.5, -40, -10.5, -40], gMetal(g, -10.5, 10.5, slide), "#05060a", 0.7);
        gPoly(g, [-2.2, -86, 0.4, -86, 0.8, -40, -3.4, -40], "rgba(255,255,255,0.13)");
        // ejection port, serrations
        gRound(g, 2.6, -70, 4.4, 11, 1, "#07080b");
        g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 0.8;
        for (let i = 0; i < 6; i++) {
          g.beginPath(); g.moveTo(-9.6 + i * 0.07, -54 + i * 2.2); g.lineTo(-6.4, -55 + i * 2.2); g.stroke();
          g.beginPath(); g.moveTo(9.6 - i * 0.07, -54 + i * 2.2); g.lineTo(6.4, -55 + i * 2.2); g.stroke();
        }
        gMuzzle(g, 0, -86, 4.3, 2.1);
        // sights + hammer + accent
        gRound(g, -1, -90.5, 2, 4, 0.5, gold ? "#fff3c4" : "#aab4cc");
        gRound(g, -5.5, -45.5, 3.4, 4.5, 0.6, "#0b0d12"); gRound(g, 2.1, -45.5, 3.4, 4.5, 0.6, "#0b0d12");
        gRound(g, -3, -42, 6, 6, 1.4, "#15181f", "#05060a");
        g.fillStyle = "#ffd75e"; g.fillRect(-10.2, -41.4, 20.4, 1.2);
        // hands wrapped around the grip
        gFist(g, 8, -20, 13, 11, 0.25);
        gFist(g, -8, -18, 13, 11, -0.3);
        gRound(g, -4.5, -33, 4, 12, 2, "#2a2f3c", "#05060a");   // thumbs along the frame
        gRound(g, 1.2, -35, 4, 13, 2, "#30364a", "#05060a");
      });
    };
    guns[0] = pistol(false);
    guns.pistolGold = pistol(true);

    // ---------- 1: SHOTGUN (side-by-side barrels, wooden furniture) ----------
    guns[1] = gunCanvas(function (g) {
      gArm(g, -46, 10, -22, -52, 14, 9.5);
      gArm(g, 40, 10, 16, -16, 14, 9.5);
      // stock, running down and out of frame
      gPoly(g, [-12, -28, 12, -28, 19, 6, -15, 6], gMetal(g, -16, 19, WOOD), "#1c0f05", 0.7);
      // receiver
      gPoly(g, [-15, -48, 15, -48, 17, -26, -17, -26], gMetal(g, -17, 17, GUNMETAL), "#05060a", 0.7);
      g.fillStyle = "#ffd75e"; g.fillRect(-16.4, -30.5, 32.8, 1.2);
      g.strokeStyle = "rgba(190,200,225,0.3)"; g.lineWidth = 0.5;
      g.beginPath(); g.moveTo(-13, -42); g.quadraticCurveTo(0, -37, 13, -42); g.stroke();
      // fore-end (wood) under the barrels
      gPoly(g, [-14.5, -74, 14.5, -74, 18, -46, -18, -46], gMetal(g, -18, 18, WOOD), "#1c0f05", 0.7);
      g.strokeStyle = "rgba(40,20,6,0.55)"; g.lineWidth = 0.5;
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-13 + i * 6.4, -72); g.lineTo(-15.5 + i * 7.6, -48); g.stroke(); }
      // the two barrels
      for (const sd of [-1, 1]) {
        const x0 = sd * 5.3, x1 = sd * 7.4;
        gPoly(g, [x0 - 4.7, -101, x0 + 4.7, -101, x1 + 6.6, -48, x1 - 6.6, -48], gMetal(g, x1 - 6.6, x1 + 6.6, STEEL), "#05060a", 0.7);
        gMuzzle(g, x0, -101, 3.5, 1.9);
      }
      // rib + bead sight
      gPoly(g, [-0.9, -101, 0.9, -101, 1.5, -48, -1.5, -48], "#0b0d12");
      g.beginPath(); g.arc(0, -102.4, 1.3, 0, Math.PI * 2); g.fillStyle = "#ffd75e"; g.fill();
      // break lever
      gRound(g, -2.4, -52, 4.8, 9, 2, "#3b4356", "#05060a");
      gFist(g, -20, -58, 12.5, 10.5, -0.5);
      gFist(g, 13, -20, 13, 11, 0.3);
    });

    // ---------- 2: PLASMA RIFLE (energy cells glow at runtime) ----------
    guns[2] = gunCanvas(function (g) {
      const BLUE = [[0, "#060d16"], [0.22, "#1b3a54"], [0.44, "#3f7ea6"], [0.62, "#16324a"], [1, "#050a12"]];
      gArm(g, -48, 10, -25, -50, 14, 9.5);
      gArm(g, 42, 10, 18, -16, 14, 9.5);
      gPoly(g, [-12, -32, 12, -32, 15, 4, -15, 4], gMetal(g, -15, 15, GUNMETAL), "#05060a", 0.7);   // grip block
      // main housing
      gPoly(g, [-16, -92, 16, -92, 22, -30, -22, -30], gMetal(g, -22, 22, BLUE), "#03060b", 0.8);
      gPoly(g, [-12.5, -90, -9.8, -90, -14.6, -32, -18.6, -32], "rgba(255,255,255,0.10)");
      // cell bays (dark, the glow is added live)
      for (const sd of [-1, 1]) {
        gPoly(g, [sd * 4.6, -85, sd * 12.2, -85, sd * 16, -43, sd * 6.4, -43], "#03070c", "#0c2233", 0.6);
        gPoly(g, [sd * 5.8, -83, sd * 11, -83, sd * 14.3, -45, sd * 7.6, -45], "#1c6f9a");
      }
      // spine with cooling slots
      gPoly(g, [-3, -90, 3, -90, 4.4, -38, -4.4, -38], gMetal(g, -4.4, 4.4, GUNMETAL), "#03060b", 0.5);
      g.fillStyle = "#020304";
      for (let i = 0; i < 7; i++) g.fillRect(-2.2 - i * 0.12, -84 + i * 6.4, 4.4 + i * 0.24, 2.2);
      // emitter: three prongs around the bore
      gPoly(g, [-9, -101, -4.5, -101, -5.5, -90, -11.5, -90], gMetal(g, -11.5, -4.5, STEEL), "#03060b", 0.6);
      gPoly(g, [4.5, -101, 9, -101, 11.5, -90, 5.5, -90], gMetal(g, 4.5, 11.5, STEEL), "#03060b", 0.6);
      gMuzzle(g, 0, -96, 4.2, 3);
      // status display + accent
      gRound(g, -9, -40.5, 18, 6, 1, "#031018", "#3f7ea6", 0.5);
      g.fillStyle = "#8ad8ff";
      for (let i = 0; i < 5; i++) g.fillRect(-7.4 + i * 3.1, -39, 2, 3);
      g.fillStyle = "#ffd75e"; g.fillRect(-21.4, -33.6, 42.8, 1.2);
      gFist(g, -24, -56, 12.5, 10.5, -0.5);
      gFist(g, 15, -20, 13, 11, 0.3);
    });

    // ---------- 3: BFG (reactor core glows at runtime) ----------
    guns[3] = gunCanvas(function (g) {
      const GREEN = [[0, "#040d08"], [0.22, "#173d29"], [0.44, "#3d8a5e"], [0.62, "#143422"], [1, "#030a06"]];
      gArm(g, -54, 10, -31, -44, 15, 10);
      gArm(g, 54, 10, 31, -44, 15, 10);
      gPoly(g, [-14, -30, 14, -30, 17, 4, -17, 4], gMetal(g, -17, 17, GUNMETAL), "#05060a", 0.7);
      // body
      gPoly(g, [-20, -86, 20, -86, 27, -28, -27, -28], gMetal(g, -27, 27, GREEN), "#020704", 0.9);
      gPoly(g, [-16.5, -84, -13.5, -84, -19.5, -30, -23.5, -30], "rgba(255,255,255,0.09)");
      // side coils
      for (const sd of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const y = -78 + i * 7.6, xi = sd * (19.5 + i * 0.95);
          gRound(g, xi - 3.2, y, 6.4, 5, 2, gMetal(g, xi - 3.2, xi + 3.2, STEEL), "#020704", 0.5);
        }
      }
      // emitter prongs
      gPoly(g, [-15, -106, -10, -106, -9, -84, -18, -84], gMetal(g, -18, -9, STEEL), "#020704", 0.6);
      gPoly(g, [10, -106, 15, -106, 18, -84, 9, -84], gMetal(g, 9, 18, STEEL), "#020704", 0.6);
      gPoly(g, [-2.6, -110, 2.6, -110, 4, -84, -4, -84], gMetal(g, -4, 4, STEEL), "#020704", 0.6);
      // reactor housing (the live core is drawn over this)
      g.beginPath(); g.arc(0, -62, 15, 0, Math.PI * 2); g.fillStyle = "#020503"; g.fill();
      g.strokeStyle = "#5fae82"; g.lineWidth = 1.4; g.stroke();
      g.beginPath(); g.arc(0, -62, 11, 0, Math.PI * 2); g.fillStyle = "#0c3a22"; g.fill();
      g.strokeStyle = "rgba(125,255,154,0.5)"; g.lineWidth = 0.6;
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        g.beginPath(); g.moveTo(Math.cos(a) * 11, -62 + Math.sin(a) * 11); g.lineTo(Math.cos(a) * 15, -62 + Math.sin(a) * 15); g.stroke();
      }
      // hazard band
      g.save();
      g.beginPath(); g.moveTo(-25.6, -40); g.lineTo(25.6, -40); g.lineTo(26.6, -33); g.lineTo(-26.6, -33); g.closePath(); g.clip();
      g.fillStyle = "#ffd75e"; g.fillRect(-28, -41, 56, 9);
      g.fillStyle = "#0b0d12";
      for (let i = -8; i < 9; i++) gPoly(g, [i * 7, -41, i * 7 + 3.5, -41, i * 7 - 1.5, -32, i * 7 - 5, -32], "#0b0d12");
      g.restore();
      gFist(g, -30, -50, 13, 11, -0.45);
      gFist(g, 30, -50, 13, 11, 0.45);
    });

    // ---------- 4: CHAINSAW (the chain runs at runtime) ----------
    guns[4] = gunCanvas(function (g) {
      const HOUSING = [[0, "#243708"], [0.24, "#5e8a1c"], [0.46, "#a8d44a"], [0.64, "#557a18"], [1, "#1c2b06"]];
      gArm(g, -48, 10, -22, -40, 14, 9.5);
      gArm(g, 46, 10, 24, -14, 14, 9.5);
      // guide bar
      g.beginPath();
      g.moveTo(-9.6, -52); g.lineTo(-7.2, -104);
      g.quadraticCurveTo(-7, -113, 0, -113); g.quadraticCurveTo(7, -113, 7.2, -104);
      g.lineTo(9.6, -52); g.closePath();
      g.fillStyle = gMetal(g, -9.6, 9.6, STEEL); g.fill();
      g.strokeStyle = "#05060a"; g.lineWidth = 0.8; g.stroke();
      g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 0.7;
      g.beginPath(); g.moveTo(0, -108); g.lineTo(0, -54); g.stroke();
      g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(-3.6, -100, 1.2, 44);
      // engine housing
      gPoly(g, [-22, -58, 22, -58, 26, -20, -26, -20], gMetal(g, -26, 26, HOUSING), "#0e1603", 0.9);
      gPoly(g, [-18.5, -56, -15.5, -56, -18.8, -22, -22.6, -22], "rgba(255,255,255,0.14)");
      // cooling fins
      g.fillStyle = "rgba(10,16,2,0.75)";
      for (let i = 0; i < 5; i++) g.fillRect(8, -52 + i * 5.2, 12 + i * 0.7, 2.4);
      // pull-start + fuel cap
      g.beginPath(); g.arc(-10, -40, 5.4, 0, Math.PI * 2); g.fillStyle = "#11150b"; g.fill();
      g.strokeStyle = "#a8d44a"; g.lineWidth = 0.8; g.stroke();
      g.beginPath(); g.arc(-10, -40, 2, 0, Math.PI * 2); g.fillStyle = "#ffd75e"; g.fill();
      // bar mount + front handle
      gRound(g, -11.5, -62, 23, 8, 2, gMetal(g, -11.5, 11.5, GUNMETAL), "#05060a");
      g.strokeStyle = "#1a1d26"; g.lineWidth = 4.6;
      g.beginPath(); g.moveTo(-27, -30); g.quadraticCurveTo(-30, -62, -6, -66); g.stroke();
      g.strokeStyle = "#4a5366"; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(-27.6, -32); g.quadraticCurveTo(-30, -60, -7, -65); g.stroke();
      // rear handle block
      gPoly(g, [-13, -22, 13, -22, 16, 4, -16, 4], gMetal(g, -16, 16, GUNMETAL), "#05060a", 0.7);
      gFist(g, -25, -44, 12.5, 10.5, -0.6);
      gFist(g, 20, -18, 13, 11, 0.3);
    });

    // ---------- 5: ROCKET LAUNCHER ----------
    guns[5] = gunCanvas(function (g) {
      const OLIVE = [[0, "#0d0f0a"], [0.22, "#3a4030"], [0.44, "#7d8866"], [0.62, "#32382a"], [1, "#0b0c08"]];
      gArm(g, -50, 10, -26, -46, 15, 10);
      gArm(g, 44, 10, 20, -16, 14, 9.5);
      gPoly(g, [-13, -34, 13, -34, 16, 4, -16, 4], gMetal(g, -16, 16, GUNMETAL), "#05060a", 0.7);
      // tube
      gPoly(g, [-13, -104, 13, -104, 18.5, -34, -18.5, -34], gMetal(g, -18.5, 18.5, OLIVE), "#060704", 0.9);
      gPoly(g, [-9.8, -102, -7.2, -102, -11, -36, -14.6, -36], "rgba(255,255,255,0.12)");
      // warning bands near the muzzle and breech
      gPoly(g, [-13.5, -98, 13.5, -98, 14.1, -92, -14.1, -92], "#ff7a22");
      gPoly(g, [-17.3, -46, 17.3, -46, 17.8, -41, -17.8, -41], "#ffd75e");
      g.fillStyle = "rgba(0,0,0,0.6)";
      for (let i = 0; i < 4; i++) g.fillRect(-9 + i * 5.2, -84 + i * 0.2, 1.4, 5);
      // flared muzzle ring + bore with the rocket tip showing
      g.beginPath(); g.ellipse(0, -104, 15, 5.2, 0, 0, Math.PI * 2);
      g.fillStyle = gMetal(g, -15, 15, STEEL); g.fill(); g.strokeStyle = "#060704"; g.lineWidth = 0.8; g.stroke();
      g.beginPath(); g.ellipse(0, -104, 11, 3.7, 0, 0, Math.PI * 2); g.fillStyle = "#020203"; g.fill();
      // optic on the left rail
      gRound(g, -24, -72, 8.5, 18, 2, gMetal(g, -24, -15.5, GUNMETAL), "#05060a");
      g.beginPath(); g.ellipse(-19.7, -72, 3.4, 1.7, 0, 0, Math.PI * 2); g.fillStyle = "#3bd0ff"; g.fill();
      g.strokeStyle = "#05060a"; g.lineWidth = 0.5; g.stroke();
      gFist(g, -25, -52, 12.5, 10.5, -0.5);
      gFist(g, 17, -20, 13, 11, 0.3);
    });

    return guns;
  }

  // muzzle flash: a ragged star of light, cached per colour, spun at random each shot
  const FLASHES = {};
  function flashSprite(rgb, spikes) {
    const key = rgb + "|" + spikes;
    let c = FLASHES[key];
    if (c) return c;
    c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d");
    g.translate(64, 64);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, 62);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.2, "rgba(" + rgb + ",0.95)");
    grd.addColorStop(0.6, "rgba(" + rgb + ",0.35)");
    grd.addColorStop(1, "rgba(" + rgb + ",0)");
    g.fillStyle = grd;
    g.beginPath();
    let sd = 7919;
    const rnd = function () { sd = (Math.imul(sd, 1103515245) + 12345) >>> 0; return sd / 4294967296; };
    const n = spikes * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = i % 2 ? 14 + rnd() * 8 : 38 + rnd() * 24;
      if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r); else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath(); g.fill();
    g.beginPath(); g.arc(0, 0, 20, 0, Math.PI * 2); g.fill();
    FLASHES[key] = c;
    return c;
  }

  // ============================ PARSE ============================
  function parseLevel(idx) {
    const rows = LEVELS[idx].rows;
    const map = [], enemies = [], items = [], barrels = [], doors = {}, props = [];
    const hazards = [], telepads = [], ambushes = [], crushers = [], lifts = [];
    const breakables = {}; // y*1000+x → {x,y,hp}
    let px = 1.5, py = 1.5, totSecrets = 0;
    const hpScale = (DIFF_MUL[diff] || 1) * (dailyMode ? 1.15 : 1);
    const rng = dailyMode ? seededRng(dailySeed + idx * 7919) : Math.random;
    for (let y = 0; y < rows.length; y++) {
      const line = rows[y], row = [];
      for (let x = 0; x < line.length; x++) {
        const ch = line[x];
        const wv = WALLS[ch] || 0;
        // floor-marker chars: treat as open floor in the map array
        if (ch === "~" || ch === "@" || ch === "$" || ch === "!" || ch === "^" || ch === "<" || ch === ">") {
          row.push(0);
        } else {
          row.push(wv);
        }
        if (wv === 9) {
          breakables[y * 1000 + x] = { x: x, y: y, hp: 3 };
        }
        if (wv === 6 || wv === 7 || wv === 8 || wv === 10 || wv === 11) {
          const lock = wv === 7 ? "red" : wv === 10 ? "blue" : wv === 11 ? "yellow" : null;
          doors[y * 1000 + x] = { x: x, y: y, open: 0, target: 0, gold: wv === 7, lock: lock, secret: wv === 8, hold: 0 };
        }
        if (wv === 8) totSecrets++;
        if (ch === "P") { px = x + 0.5; py = y + 0.5; }
        else if (ch === "~") { hazards.push({ x: x + 0.5, y: y + 0.5 }); }
        else if (ch === "^") { crushers.push({ x: x + 0.5, y: y + 0.5, cx: x, cy: y, phase: (x + y) % 5 * 0.5, drop: 0 }); }
        else if (ch === "<" || ch === ">") { lifts.push({ x: x + 0.5, y: y + 0.5, kind: ch, dest: null }); }
        else if (ch === "@" || ch === "$") { telepads.push({ x: x + 0.5, y: y + 0.5, kind: ch, dest: null }); }
        else if (ch === "!") { ambushes.push({ x: x + 0.5, y: y + 0.5, used: false }); }
        else if (ECHARS[ch]) {
          const cfg = ETYPES[ECHARS[ch]];
          const jitter = dailyMode ? (0.85 + rng() * 0.5) : 1; // daily: ±HP variance
          enemies.push({ type: ECHARS[ch], cfg: cfg, x: x + 0.5, y: y + 0.5, hp: Math.max(1, (cfg.hp * hpScale * jitter) | 0),
                         state: "idle", animT: 0, atkT: 1 + rng(), painT: 0, roared: false,
                         phase: 0, blink: 0, asleep: true, blinkT: 0, hatchT: -1, hatching: false });
        }
        else if ("hasckbyWQYvnmoepxlzg".indexOf(ch) >= 0) items.push({ x: x + 0.5, y: y + 0.5, kind: ch });
        else if (ch === "B") barrels.push({ x: x + 0.5, y: y + 0.5, hp: 12, dead: false });
        else if ("trifu".indexOf(ch) >= 0) props.push({ x: x + 0.5, y: y + 0.5, kind: ch });
      }
      map.push(row);
    }
    // link first @ ↔ first $
    const ats = telepads.filter(function (t) { return t.kind === "@"; });
    const dls = telepads.filter(function (t) { return t.kind === "$"; });
    for (let i = 0; i < Math.min(ats.length, dls.length); i++) {
      ats[i].dest = dls[i]; dls[i].dest = ats[i];
    }
    // link lift pads < ↔ > (paired in order)
    const la = lifts.filter(function (t) { return t.kind === "<"; });
    const lb = lifts.filter(function (t) { return t.kind === ">"; });
    for (let i = 0; i < Math.min(la.length, lb.length); i++) {
      la[i].dest = lb[i]; lb[i].dest = la[i];
    }
    return { map: map, enemies: enemies, items: items, barrels: barrels, doors: doors, props: props,
             hazards: hazards, telepads: telepads, ambushes: ambushes, crushers: crushers, lifts: lifts,
             breakables: breakables,
             px: px, py: py, w: rows[0].length, h: rows.length,
             name: LEVELS[idx].name, par: LEVELS[idx].par, theme: LEVELS[idx].theme || "hangar",
             totKills: enemies.length, totItems: items.length, totSecrets: totSecrets };
  }

  // ============================ PERSISTENCE ============================
  // persistent unlocks: { shellsBonus, pistolSkin, bestGrade, runs }
  function loadUnlocks() {
    const def = { shellsBonus: 0, pistolSkin: false, bestGrade: "-", runs: 0 };
    try {
      const j = JSON.parse(localStorage.getItem("inferno-unlocks") || "{}");
      return Object.assign(def, j || {});
    } catch (e) { return def; }
  }
  function saveUnlocks(u) {
    try { localStorage.setItem("inferno-unlocks", JSON.stringify(u)); } catch (e) {}
  }
  const GRADE_RANK = { "S": 5, "A": 4, "B": 3, "C": 2, "-": 0 };
  let musicMuted = false;
  try { musicMuted = localStorage.getItem("inferno-music-muted") === "1"; } catch (e) {}
  function setMusicMuted(on) {
    musicMuted = !!on;
    try { localStorage.setItem("inferno-music-muted", musicMuted ? "1" : "0"); } catch (e) {}
  }

  // ============================ GAME ============================
  let G = null;

  function Game(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    // render resolution from the display (capped 960x600); auto-steps down if slow
    const pxw = (canvas.clientWidth || 640) * Math.min(2, window.devicePixelRatio || 1);
    this.setResolution(pxw >= 900 ? 3 : 2);
    this.tex = buildTextures();
    this.sprites = {};       // monster frames, painted the first time a type is needed (see spr)
    this.items = buildItems();
    this.guns = buildGuns();
    this.keys = {};
    this.mode = "title";     // title | play | pause | inter | dead | win
    this.projs = [];
    this.parts = [];
    this.boomQueue = [];
    this.showMap = false;
    this.msg = ""; this.msgT = 0;
    this.dmgFlash = 0; this.pickFlash = 0; this.muzzle = 0; this.fireCd = 0;
    this.bob = 0; this.shake = 0;
    this.berserkT = 0; this.hazardCd = 0; this.teleCd = 0;
    this.streakCount = 0; this.streakT = 0; this.rockets = 0;
    this.mods = { rapid: 0, spread: 0, lifesteal: 0 };
    this.mines = []; this.mineCount = 0; this.mineCd = 0;
    this.crusherCd = 0;
    this.keycards = { red: false, blue: false, yellow: false };
    this.bigMsg = ""; this.bigT = 0; this.bigColor = "#ffd75e";
    this.pathTrail = []; this.pathT = 0; // for intermission mini-map only
    this.allyOn = false; this.ally = null;
    this.combatIntensity = 0; this.music = null;
    this.cineT = 0;
    this.editor = null;
    // feel + effects state (see update / render)
    this.lights = []; this.fx = []; this.tracers = []; this.floaters = []; this.hurtDirs = [];
    this.vx = 0; this.vy = 0; this.dashT = 0; this.dashCd = 0; this.dashX = 1; this.dashY = 0;
    this.viewKick = 0; this.gunKick = 0; this.spread = 0; this.bobAmt = 0;
    this.raiseT = 0; this._lastCur = 0; this.flashSeed = 0;
    this.burst = 0; this.burstT = 0; this.lungeT = 0; this.lungeHit = 0;
    this.hitMark = 0; this.killMark = 0; this.hitStop = 0; this.swayX = 0; this.turnV = 0;
    this.mdownAlt = false;
    // scratch tile used to bake fog, light and hit flashes into a sprite before slicing it
    this.scv = document.createElement("canvas"); this.scv.width = this.scv.height = SPR;
    this.sctx = this.scv.getContext("2d");
    this.running = true;
    this._last = performance.now();
    this.hi = 0;
    try { this.hi = parseInt(localStorage.getItem("rvdw-inferno-hi") || "0", 10) || 0; } catch (e) {}
    this.unlocks = loadUnlocks();

    const self = this;
    this._down = function (e) {
      const k = e.key.toLowerCase();
      if (["arrowup","arrowdown","arrowleft","arrowright"," ","w","a","s","d","r","m","p","f","c","e","o","n","1","2","3","4","5","6","7","8","9","[","]","-","="].indexOf(k) >= 0) e.preventDefault();
      self.keys[k] = true;
      self.press(k);
    };
    this._up = function (e) { self.keys[e.key.toLowerCase()] = false; };
    // Mouse aim (desktop): click captures the pointer for free-look (Esc releases).
    // Drag-look still works if pointer lock is denied. Holding fires (auto weapons too).
    this.mdown = false;
    this._captureMouse = function () {
      if (!canvas.requestPointerLock || document.pointerLockElement === canvas) return;
      try { canvas.requestPointerLock(); } catch (err) {}
    };
    this._md = function (e) {
      audio(); // unlock the audio context on the first user gesture
      if (self.mode !== "play") {
        self.press(" ");
        self._captureMouse();
        return;
      }
      self._captureMouse();
      if (e.button === 2) { self.mdownAlt = true; self.tryAltFire(); return; }   // right button: alt-fire
      self.mdown = true;
      self.tryFire();
    };
    this._mu = function (e) {
      if (e && e.button === 2) self.mdownAlt = false; else self.mdown = false;
    };
    // mouse wheel cycles weapons while playing (it scrolls the page otherwise)
    this._wheel = function (e) {
      if (self.mode !== "play") return;
      e.preventDefault();
      self.cycleWeapon(e.deltaY > 0 ? 1 : -1);
    };
    this._mm = function (e) {
      if (self.mode !== "play") return;
      const dx = e.movementX || 0;
      if (!dx) return;
      if (document.pointerLockElement === canvas) self.rotate(dx * 0.0032);
      else if (self.mdown) self.rotate(dx * 0.0052); // drag-look fallback
    };
    this._ctxMenu = function (e) { e.preventDefault(); };
    addEventListener("keydown", this._down);
    addEventListener("keyup", this._up);
    canvas.addEventListener("mousedown", this._md);
    canvas.addEventListener("contextmenu", this._ctxMenu);
    canvas.addEventListener("wheel", this._wheel, { passive: false });
    addEventListener("mouseup", this._mu);
    addEventListener("mousemove", this._mm);
    this.bindTouchControls();

    // entering/leaving fullscreen changes the canvas size - re-pick resolution
    this._fsc = function () {
      const pxw = (canvas.clientWidth || 640) * Math.min(2, window.devicePixelRatio || 1);
      self.setResolution(pxw >= 900 ? 3 : 2);
    };
    document.addEventListener("fullscreenchange", this._fsc);

    canvas.focus();

    this.loop = this.loop.bind(this);
    this._raf = requestAnimationFrame(this.loop);
  }

  Game.prototype.bindTouchControls = function () {
    const self = this;
    const root = document.getElementById("arcade-touch");
    if (!root) return;

    // Desktop / mouse: keep the overlay fully hidden and unbound
    const isTouch = !!(window.matchMedia && (
      matchMedia("(pointer: coarse)").matches ||
      matchMedia("(hover: none) and (pointer: coarse)").matches
    )) || (("ontouchstart" in window) && navigator.maxTouchPoints > 0 && !(matchMedia("(pointer: fine)").matches));

    if (!isTouch) {
      root.style.display = "none";
      root.setAttribute("aria-hidden", "true");
      return;
    }

    this._touchRoot = root;
    root.style.display = "";
    root.setAttribute("aria-hidden", "false");
    document.documentElement.classList.add("arcade-touch-on");

    const setKey = (k, on) => {
      if (!k) return;
      self.keys[k] = !!on;
      if (on) self.press(k);
    };

    // Virtual stick → WASD
    const stick = root.querySelector("[data-stick]");
    const knob = root.querySelector("[data-stick-knob]");
    let stickId = null;
    const stickCenter = () => {
      const r = stick.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, max: Math.min(r.width, r.height) * 0.34 };
    };
    const applyStick = (clientX, clientY) => {
      const c = stickCenter();
      let dx = clientX - c.x, dy = clientY - c.y;
      const len = Math.hypot(dx, dy) || 1;
      const clamped = Math.min(len, c.max);
      dx = (dx / len) * clamped; dy = (dy / len) * clamped;
      if (knob) {
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      }
      const nx = dx / c.max, ny = dy / c.max;
      setKey("w", ny < -0.28);
      setKey("s", ny > 0.28);
      setKey("a", nx < -0.28);
      setKey("d", nx > 0.28);
    };
    const resetStick = () => {
      stickId = null;
      setKey("w", false); setKey("a", false); setKey("s", false); setKey("d", false);
      if (knob) knob.style.transform = "translate(-50%, -50%)";
    };
    stick?.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      stick.setPointerCapture?.(e.pointerId);
      stickId = e.pointerId;
      applyStick(e.clientX, e.clientY);
    }, { passive: false });
    stick?.addEventListener("pointermove", (e) => {
      if (stickId !== e.pointerId) return;
      e.preventDefault();
      applyStick(e.clientX, e.clientY);
    }, { passive: false });
    const endStick = (e) => {
      if (stickId !== null && e.pointerId !== stickId) return;
      resetStick();
    };
    stick?.addEventListener("pointerup", endStick);
    stick?.addEventListener("pointercancel", endStick);

    // Look pad → rotate + tap to start/advance menus
    const look = root.querySelector("[data-look]");
    let lookId = null, lookX = 0;
    look?.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      look.setPointerCapture?.(e.pointerId);
      lookId = e.pointerId;
      lookX = e.clientX;
      if (self.mode !== "play") { self.press(" "); self.enterFullscreen(); }
    }, { passive: false });
    look?.addEventListener("pointermove", (e) => {
      if (lookId !== e.pointerId || self.mode !== "play") return;
      e.preventDefault();
      const dx = e.clientX - lookX;
      lookX = e.clientX;
      self.rotate(dx * 0.0085);
    }, { passive: false });
    const endLook = (e) => {
      if (lookId !== null && e.pointerId !== lookId) return;
      lookId = null;
    };
    look?.addEventListener("pointerup", endLook);
    look?.addEventListener("pointercancel", endLook);

    // Fire hold. A drag that starts on the button also turns the view, so one
    // thumb can keep shooting and aim at the same time.
    const fire = root.querySelector("[data-touch-fire]");
    let fireId = null, fireX = 0, fireAim = false;
    const fireDown = (e) => {
      e.preventDefault();
      audio();
      if (self.mode !== "play") { self.press(" "); self.enterFullscreen(); return; }
      try { fire.setPointerCapture(e.pointerId); } catch (err) {}   // capture is a nicety, firing must never depend on it
      fireId = e.pointerId; fireX = e.clientX; fireAim = false;
      self.mdown = true;
      self.tryFire();
    };
    const fireMove = (e) => {
      if (fireId !== e.pointerId || self.mode !== "play") return;
      const dx = e.clientX - fireX;
      // small dead zone, so a plain tap never nudges the aim
      if (!fireAim) { if (Math.abs(dx) < 8) return; fireAim = true; fireX = e.clientX; return; }
      fireX = e.clientX;
      self.rotate(dx * 0.0085);
    };
    const fireUp = (e) => {
      if (e && fireId !== null && e.pointerId !== fireId) return;
      fireId = null; self.mdown = false;
    };
    fire?.addEventListener("pointerdown", fireDown, { passive: false });
    fire?.addEventListener("pointermove", fireMove);
    fire?.addEventListener("pointerup", fireUp);
    fire?.addEventListener("pointercancel", fireUp);
    fire?.addEventListener("lostpointercapture", fireUp);
    fire?.addEventListener("pointerleave", fireUp);

    // Weapon / map buttons
    root.querySelectorAll("[data-touch-key]").forEach((btn) => {
      const key = btn.getAttribute("data-touch-key");
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        setKey(key, true);
      }, { passive: false });
      btn.addEventListener("pointerup", () => setKey(key, false));
      btn.addEventListener("pointercancel", () => setKey(key, false));
    });

    // Fullscreen + landscape lock ("flip the phone" support)
    root.querySelector("[data-touch-fs]")?.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      self.toggleFullscreen();
    }, { passive: false });

    // In-game music mute (separate from site-wide mute)
    const musicBtn = root.querySelector("[data-touch-music]");
    const syncMusicBtn = () => {
      if (!musicBtn) return;
      musicBtn.textContent = musicMuted ? "♪̸" : "♪";
      musicBtn.setAttribute("aria-label", musicMuted ? "Unmute music" : "Mute music");
      musicBtn.classList.toggle("is-muted", musicMuted);
    };
    syncMusicBtn();
    musicBtn?.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      self.toggleMusicMute();
      syncMusicBtn();
    }, { passive: false });

    this._resetTouch = resetStick;
  };

  // Fullscreen the whole stage wrapper (canvas + touch controls stay visible)
  // and ask the OS to rotate into landscape where the API allows it.
  Game.prototype.fsTarget = function () {
    return (this.canvas.closest && this.canvas.closest(".arcade__stage")) || this.canvas;
  };
  Game.prototype.enterFullscreen = function () {
    // only auto-trigger for coarse (touch) pointers - desktop stays inline
    if (!(window.matchMedia && matchMedia("(pointer: coarse)").matches)) return;
    if (document.fullscreenElement) return;
    this.toggleFullscreen();
  };
  Game.prototype.toggleFullscreen = function () {
    const doc = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      try { (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc); } catch (e) {}
      return;
    }
    const el = this.fsTarget();
    const rq = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!rq) return;
    try {
      const p = rq.call(el);
      const lock = function () {
        try {
          if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock("landscape").catch(function () {});
          }
        } catch (e) {}
      };
      if (p && p.then) p.then(lock).catch(function () {}); else lock();
    } catch (e) {}
  };

  Game.prototype.setResolution = function (s) {
    SCALE = s;
    W = (BW * s) | 0; H = (BH * s) | 0; VIEW_H = (VIEW_B * s) | 0;
    this.canvas.width = W; this.canvas.height = H;
    this.zbuf = new Float64Array(W);
    // per-column wall results, reused by the light pass
    this.colY = new Float32Array(W); this.colH = new Float32Array(W);
    this.colHX = new Float32Array(W); this.colHY = new Float32Array(W);
    const g = this.ctx;
    g.imageSmoothingEnabled = true; // smooth scaling - no chunky pixels
    this.vig = g.createRadialGradient(W / 2, VIEW_H / 2, VIEW_H * 0.45, W / 2, VIEW_H / 2, VIEW_H * 0.95);
    this.vig.addColorStop(0, "rgba(0,0,0,0)");
    this.vig.addColorStop(1, "rgba(0,0,0,0.42)");
    this.vigRed = g.createRadialGradient(W / 2, VIEW_H / 2, VIEW_H * 0.35, W / 2, VIEW_H / 2, VIEW_H * 0.9);
    this.vigRed.addColorStop(0, "rgba(160,0,0,0)");
    this.vigRed.addColorStop(1, "rgba(190,10,10,0.55)");
    // floor/ceiling caster buffer - half resolution, smoothed up (fast + soft)
    this.fbw = Math.max(2, W >> 1);
    this.fbh = Math.max(2, (VIEW_H >> 1) & ~1); // even, split at the horizon
    this.fcv = document.createElement("canvas");
    this.fcv.width = this.fbw; this.fcv.height = this.fbh;
    this.fctx = this.fcv.getContext("2d");
    this.fimg = this.fctx.createImageData(this.fbw, this.fbh);
    this.fbuf = new Uint32Array(this.fimg.data.buffer);
    this._fr = 0; this._jank = 0;
    this.hudBg = null; this.logoCv = null;   // rebuilt at the new scale on next use
  };

  // True perspective floor & ceiling casting (the classic Doom-look upgrade):
  // for every buffer row we walk a world-space line and sample the stone /
  // tech-panel textures per pixel, with distance fog baked into the shade.
  // Dynamic lights (muzzle flash, projectiles, explosions) brighten and tint
  // the pixels they reach. Pixels are ABGR words: R is the low byte.
  // One pixel of a lava or toxic pool: slow rolling blobs, a dark lip at the
  // tile edge, and enough glow of its own that distance fog barely dims it.
  function poolPix(fx, fy, t, hot, lit) {
    const ex = fx - Math.floor(fx), ey = fy - Math.floor(fy);
    const edge = Math.min(ex, 1 - ex, ey, 1 - ey);
    const qx = Math.floor(fx * 32) / 32, qy = Math.floor(fy * 32) / 32;   // chunky texels, like the floor
    const k = 0.5 + 0.25 * (Math.sin(qx * 9.1 + t * 1.3) * Math.sin(qy * 8.3 - t * 1.1) + Math.sin((qx + qy) * 5.2 + t * 0.7));
    let m = (k - 0.22) / 0.2; m = m < 0 ? 0 : m > 1 ? 1 : m;              // 0 = cooled crust or scum
    let r, g, b;
    if (hot) { r = 78 + 177 * m; g = 18 + (40 + 185 * k * k) * m; b = 8 + 70 * k * k * k * m; }
    else { r = 22 + 120 * k * k * m; g = 70 + (60 + 125 * k) * m; b = 18 + 60 * k * m; }
    let em = 0.5 + 0.5 * lit;
    if (edge < 0.07) em *= 0.3 + edge * 10;
    return 0xff000000 | ((b * em) << 16) | ((g * em) << 8) | ((r * em) | 0);
  }

  Game.prototype.renderFloorCast = function (g, pad) {
    const fw = this.fbw, fh = this.fbh, half = fh >> 1;
    const buf = this.fbuf;
    const rdx0 = this.dx - this.plx, rdy0 = this.dy - this.ply;
    const rdx1 = this.dx + this.plx, rdy1 = this.dy + this.ply;
    const px = this.px, py = this.py;
    const Ls = this.lights, nL = Math.min(4, Ls.length);
    // which tiles are pools: rebuilt whenever a new level is loaded
    if (this._hzFor !== this.L) {
      this._hzFor = this.L; this.hzMap = null;
      const hs = this.L.hazards;
      if (hs && hs.length) {
        this.hzMap = new Uint8Array(4096);
        for (let i = 0; i < hs.length; i++) this.hzMap[(((hs[i].y | 0) & 63) << 6) | ((hs[i].x | 0) & 63)] = 1;
      }
    }
    const hz = this.hzMap, hot = !!this.hazardHot, ht = this.time;
    for (let y = 0; y < half; y++) {
      const rowDist = half / (y + 0.5);
      const stepX = rowDist * (rdx1 - rdx0) / fw;
      const stepY = rowDist * (rdy1 - rdy0) / fw;
      let fx = px + rowDist * rdx0;
      let fy = py + rowDist * rdy0;
      const lit = Math.max(0.14, 1 - rowDist * 0.11);        // distance fog
      const litC = lit * 0.92;                                // ceiling a touch darker
      const rowF = (half + y) * fw, rowC = (half - 1 - y) * fw;
      if (!nL) {
        for (let x = 0; x < fw; x++) {
          const ti = ((((fy * 64) | 0) & 63) << 6) | (((fx * 64) | 0) & 63);
          let p = FLOOR_PIX[ti];
          buf[rowF + x] = 0xff000000 |
            ((((p >> 16 & 255) * lit) & 255) << 16) | ((((p >> 8 & 255) * lit) & 255) << 8) | (((p & 255) * lit) & 255);
          p = CEIL_PIX[ti];
          buf[rowC + x] = 0xff000000 |
            ((((p >> 16 & 255) * litC) & 255) << 16) | ((((p >> 8 & 255) * litC) & 255) << 8) | (((p & 255) * litC) & 255);
          if (hz !== null && hz[(((fy | 0) & 63) << 6) | ((fx | 0) & 63)] === 1) buf[rowF + x] = poolPix(fx, fy, ht, hot, lit);
          fx += stepX; fy += stepY;
        }
      } else {
        for (let x = 0; x < fw; x++) {
          const ti = ((((fy * 64) | 0) & 63) << 6) | (((fx * 64) | 0) & 63);
          let ar = 0, ag = 0, ab = 0;
          for (let i = 0; i < nL; i++) {
            const l = Ls[i];
            const ddx = fx - l.x, ddy = fy - l.y, dd = ddx * ddx + ddy * ddy;
            if (dd < l.r2) {
              let a = 1 - dd / l.r2; a = a * a * l.k;
              ar += a * l.mr; ag += a * l.mg; ab += a * l.mb;
            }
          }
          let p = FLOOR_PIX[ti];
          let r = (p & 255) * (lit + ar * 1.5), gr = (p >> 8 & 255) * (lit + ag * 1.5), b = (p >> 16 & 255) * (lit + ab * 1.5);
          buf[rowF + x] = 0xff000000 | ((b > 255 ? 255 : b) << 16) | ((gr > 255 ? 255 : gr) << 8) | (r > 255 ? 255 : r);
          p = CEIL_PIX[ti];
          r = (p & 255) * (litC + ar * 1.2); gr = (p >> 8 & 255) * (litC + ag * 1.2); b = (p >> 16 & 255) * (litC + ab * 1.2);
          buf[rowC + x] = 0xff000000 | ((b > 255 ? 255 : b) << 16) | ((gr > 255 ? 255 : gr) << 8) | (r > 255 ? 255 : r);
          if (hz !== null && hz[(((fy | 0) & 63) << 6) | ((fx | 0) & 63)] === 1) buf[rowF + x] = poolPix(fx, fy, ht, hot, lit);
          fx += stepX; fy += stepY;
        }
      }
    }
    this.fctx.putImageData(this.fimg, 0, 0);
    g.drawImage(this.fcv, 0, 0, fw, fh, 0, 0, W, VIEW_H);
    // stretch the top and bottom rows past the view so recoil and screen
    // shake never expose an empty strip
    if (pad) {
      g.drawImage(this.fcv, 0, 0, fw, 1, 0, -pad, W, pad);
      g.drawImage(this.fcv, 0, fh - 1, fw, 1, 0, VIEW_H, W, pad);
    }
  };

  Game.prototype.press = function (k) {
    if (this.mode === "editor") { this.editorKey(k); return; }
    if (this.mode === "cine") { if (k === "enter" || k === " ") this.endCinematic(); return; }
    if (k === "n") { this.toggleMusicMute(); return; }
    if (this.mode === "play") this.showMap = (k === "m") ? !this.showMap : this.showMap;
    if (this.mode === "title") {
      if (k === " " || k === "enter") { dailyMode = false; this.startRun(); return; }
      if (k === "c") { dailyMode = true; dailySeed = todaySeed(); this.startRun(); return; }
      if (k === "e") { this.startEditor(); return; }
      if (k === "o") { this.allyOn = !this.allyOn; this.say(this.allyOn ? "WRAITH ALLY: ON" : "WRAITH ALLY: OFF", 1.2); return; }
      if (k === "[" || k === "-") { diff = Math.max(0, diff - 1); return; }
      if (k === "]" || k === "=") { diff = Math.min(2, diff + 1); return; }
    }
    if (this.mode === "inter") {
      if (k === "s") { this.downloadScoreCard(); return; }
      if (k === " ") { this.nextLevel(); return; }
    }
    if (this.mode === "dead" && (k === "r" || k === " ")) { this.retryLevel(); return; }
    if (this.mode === "win") {
      if (k === "s") { this.downloadScoreCard(); return; }
      if (k === "r" || k === " ") { this.mode = "title"; this.stopMusic(); return; }
    }
    if (this.mode === "play") {
      if (k === " ") this.tryFire();
      if (k === "f") { this.dropMine(); return; }
      if (k === "q") { this.dash(); return; }
      if (k === "x") { this.tryAltFire(); return; }
      if (k === "r") this.retryLevel();
      if (k === "p") { this.mode = "pause"; return; }
      if (k === "1" || k === "2" || k === "3" || k === "4" || k === "5" || k === "6") {
        this.switchWeapon(+k - 1);
      }
    } else if (this.mode === "pause" && (k === "p" || k === " ")) {
      this.mode = "play"; this._last = performance.now();
    }
  };

  Game.prototype.startRun = function () {
    this.score = 0; this.hp = 100; this.armor = 0;
    this.bullets = 40; this.shells = 0; this.cells = 0; this.rockets = 0;
    this.owned = [true, false, false, false, false, false]; this.cur = 0;
    this.berserkT = 0; this.streakCount = 0; this.streakT = 0;
    this.mods = { rapid: 0, spread: 0, lifesteal: 0 };
    this.mineCount = 0;
    this._lastCur = 0; this.raiseT = 0;
    this.unlocks = loadUnlocks();
    // persistent unlock: bonus starting shells
    if (this.unlocks.shellsBonus > 0) this.shells += this.unlocks.shellsBonus;
    if (dailyMode) { diff = 2; this.startMusic(); this.announce("DAILY CHALLENGE  ·  SEED " + dailySeed, "#ff8a50"); }
    else this.startMusic();
    this.loadLevel(0);
    this.mode = "play";
  };
  // the five frames for a monster type: [walk, walk, attack, pain, dead]
  Game.prototype.spr = function (type) {
    return this.sprites[type] || (this.sprites[type] = buildMonster(type));
  };
  Game.prototype.loadLevel = function (idx) {
    this.levelIdx = idx;
    this.L = parseLevel(idx);
    // paint this level's monsters now, so nothing hitches the first time one appears
    for (let i = 0; i < this.L.enemies.length; i++) {
      this.spr(this.L.enemies[i].type);
      if (this.L.enemies[i].type === "egg") this.spr("arachnid");
    }
    this.px = this.L.px; this.py = this.L.py;
    this.dx = 1; this.dy = 0; this.plx = 0; this.ply = FOV_PLANE;
    this.kills = 0; this.itemsGot = 0; this.time = 0; this.secretsFound = 0;
    this.keycards = { red: false, blue: false, yellow: false };
    this.hazardCd = 0; this.teleCd = 0; this.crusherCd = 0;
    this.mines = []; this.mineCd = 0;
    this.projs.length = 0; this.parts.length = 0; this.boomQueue.length = 0;
    this.fx.length = 0; this.tracers.length = 0; this.floaters.length = 0; this.hurtDirs.length = 0;
    this.vx = 0; this.vy = 0; this.dashT = 0; this.lungeT = 0; this.burst = 0;
    this.viewKick = 0; this.gunKick = 0; this.hitStop = 0;
    // path trail for intermission mini-map only
    this.pathTrail = []; this.pathT = 0;
    // co-op wraith ally spawns beside the player
    this.ally = this.allyOn ? { x: this.px + 0.6, y: this.py, cd: 0, animT: 0 } : null;
    FLOOR_PIX = THEME_FLOOR[this.L.theme] || THEME_FLOOR.hangar;
    CEIL_PIX = THEME_CEIL[this.L.theme] || THEME_CEIL.hangar;
    // theme-based hazard: swamp/dungeon = mild toxic; foundry/throne = hotter lava
    const lava = (this.L.theme === "foundry" || this.L.theme === "throne");
    this.hazardDmg = lava ? 10 : 4;
    this.hazardTick = lava ? 0.4 : 0.55;
    this.hazardHot = lava;
    this.chaosT = 3.4;
    this.chaosSaid = false;
    for (let i = 0; i < this.L.enemies.length; i++) {
      const e = this.L.enemies[i];
      e.asleep = Math.hypot(e.x - this.px, e.y - this.py) > 3.2;
    }
    this.say(this.L.name + ".  YOU ARE ALONE... FOR NOW", 2.8);
  };
  Game.prototype.retryLevel = function () {
    this.hp = 100;
    this.armor = Math.max(0, Math.min(this.armor, 25));
    this.bullets = Math.max(this.bullets, 24);
    this.berserkT = 0;
    this.mode = "play";
    this.loadLevel(this.levelIdx);
  };
  Game.prototype.nextLevel = function () {
    if (this.levelIdx + 1 < LEVELS.length) { this.loadLevel(this.levelIdx + 1); this.mode = "play"; }
    else this.doWin();
  };
  Game.prototype.doWin = function () {
    this.mode = "win";
    if (this.score > this.hi) {
      this.hi = this.score;
      try { localStorage.setItem("rvdw-inferno-hi", String(this.hi)); } catch (e) {}
    }
  };
  Game.prototype.say = function (t, secs) { this.msg = t; this.msgT = secs; };
  // big centered announcer text with fade - used for milestone events
  Game.prototype.announce = function (t, color) {
    this.bigMsg = t; this.bigT = 2.2; this.bigColor = color || "#ffd75e";
  };

  Game.prototype.toggleMusicMute = function () {
    setMusicMuted(!musicMuted);
    if (musicMuted) {
      this.stopMusic();
      this.say("MUSIC OFF", 1.0);
      this.announce("MUSIC MUTED", "#8d99b8");
    } else {
      if (this.mode === "play" || this.mode === "pause" || this.mode === "inter") this.startMusic();
      this.say("MUSIC ON", 1.0);
      this.announce("MUSIC ON", "#88ff88");
    }
  };

  // ---- dynamic music layers (Web Audio) ----
  // ambient drone always plays; combat adds a pulse bass + tension oscillator,
  // crossfaded by combatIntensity (0-1). Respects global mute + in-game music mute.
  Game.prototype.startMusic = function () {
    if (musicMuted || window.__RVDW_MUTED) return;
    const a = audio(); if (!a) return;
    if (this.music) return;
    try {
      const master = a.createGain(); master.gain.value = 0.5; master.connect(a.destination);
      // ambient drone
      const drone = a.createOscillator(); drone.type = "sine"; drone.frequency.value = 55;
      const droneG = a.createGain(); droneG.gain.value = 0.05;
      const drone2 = a.createOscillator(); drone2.type = "triangle"; drone2.frequency.value = 82.4;
      const drone2G = a.createGain(); drone2G.gain.value = 0.02;
      drone.connect(droneG); drone2.connect(drone2G); droneG.connect(master); drone2G.connect(master);
      // combat pulse bass
      const bass = a.createOscillator(); bass.type = "sawtooth"; bass.frequency.value = 55;
      const bassG = a.createGain(); bassG.gain.value = 0.0001;
      const bassLfo = a.createOscillator(); bassLfo.type = "square"; bassLfo.frequency.value = 4.2;
      const bassLfoG = a.createGain(); bassLfoG.gain.value = 0.06;
      bassLfo.connect(bassLfoG); bassLfoG.connect(bassG.gain);
      bass.connect(bassG); bassG.connect(master);
      // tension oscillator (higher)
      const tension = a.createOscillator(); tension.type = "sawtooth"; tension.frequency.value = 220;
      const tensionG = a.createGain(); tensionG.gain.value = 0.0001;
      tension.connect(tensionG); tensionG.connect(master);
      [drone, drone2, bass, bassLfo, tension].forEach(function (o) { try { o.start(); } catch (e) {} });
      this.music = { master: master, bassG: bassG, tensionG: tensionG,
                     nodes: [drone, drone2, bass, bassLfo, tension] };
    } catch (e) { this.music = null; }
  };
  Game.prototype.updateMusic = function (dt) {
    if (!this.music) return;
    const a = actx; if (!a) return;
    const ci = this.combatIntensity;
    try {
      this.music.bassG.gain.setTargetAtTime(0.0001 + ci * 0.05, a.currentTime, 0.4);
      this.music.tensionG.gain.setTargetAtTime(0.0001 + ci * 0.03, a.currentTime, 0.6);
    } catch (e) {}
  };
  Game.prototype.stopMusic = function () {
    if (!this.music) return;
    try { this.music.nodes.forEach(function (o) { try { o.stop(); } catch (e) {} }); } catch (e) {}
    this.music = null;
  };

  Game.prototype.rotate = function (a) {
    const c = Math.cos(a), s = Math.sin(a);
    let t = this.dx; this.dx = this.dx * c - this.dy * s; this.dy = t * s + this.dy * c;
    t = this.plx; this.plx = this.plx * c - this.ply * s; this.ply = t * s + this.ply * c;
    this.turnV = (this.turnV || 0) + a;        // the gun sways against the turn
  };
  Game.prototype.wallAt = function (x, y) {
    if (y < 0 || y >= this.L.h || x < 0 || x >= this.L.w) return 1;
    return this.L.map[y | 0][x | 0];
  };
  Game.prototype.doorAt = function (mx, my) {
    return this.L.doors[my * 1000 + mx] || null;
  };
  // blocks movement / sight? doors count as solid until nearly open
  Game.prototype.solidAt = function (x, y) {
    const v = this.wallAt(x, y);
    if (v === 0) return false;
    if (v === 6 || v === 7 || v === 8 || v === 10 || v === 11) {
      const d = this.doorAt(x | 0, y | 0);
      return !d || d.open < 0.85;
    }
    return true;
  };
  // touching a door tile opens it (auto doors always, gold doors need the key)
  Game.prototype.bumpDoors = function (x, y, byPlayer) {
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const d = this.doorAt((x | 0) + ox, (y | 0) + oy);
      if (!d) continue;
      if (d.lock && !this.keycards[d.lock]) {
        if (byPlayer && this.msgT <= 0) {
          this.say(d.lock.toUpperCase() + " DOOR LOCKED. FIND THE " + d.lock.toUpperCase() + " KEY", 1.4); SFX.nokey();
        }
        continue;
      }
      if (d.lock && byPlayer && d.open === 0 && d.target === 0) SFX.key();
      if (d.secret && byPlayer && d.open === 0 && d.target === 0) {
        this.announce("SECRET FOUND!", "#ffd75e"); SFX.key(); this.score += 50;
        this.secretsFound = (this.secretsFound || 0) + 1;
      }
      d.target = 1; d.hold = DOOR_HOLD;
    }
  };
  Game.prototype.updateDoors = function (dt) {
    const doors = this.L.doors;
    for (const k in doors) {
      const d = doors[k];
      if (d.target > 0) { d.hold -= dt; if (d.hold <= 0 && !this.nearEntity(d.x + 0.5, d.y + 0.5, 1.1)) d.target = 0; }
      if (d.open < d.target) d.open = Math.min(d.target, d.open + DOOR_SPEED * dt);
      else if (d.open > d.target) d.open = Math.max(d.target, d.open - DOOR_SPEED * dt);
    }
  };
  Game.prototype.nearEntity = function (x, y, r) {
    if (Math.hypot(this.px - x, this.py - y) < r) return true;
    for (let i = 0; i < this.L.enemies.length; i++) {
      const e = this.L.enemies[i];
      if (e.state !== "dead" && Math.hypot(e.x - x, e.y - y) < r) return true;
    }
    return false;
  };
  Game.prototype.tryMove = function (nx, ny) {
    const R = 0.22;
    this.bumpDoors(nx, this.py, true); this.bumpDoors(this.px, ny, true);
    if (!this.solidAt(nx + (nx > this.px ? R : -R), this.py)) this.px = nx;
    if (!this.solidAt(this.px, ny + (ny > this.py ? R : -R))) this.py = ny;
  };
  Game.prototype.los = function (x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), steps = Math.ceil(d / 0.15);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.solidAt(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
    }
    return true;
  };
  // Particles. kind:
  //   chunk (default) blood / debris: coloured squares that arc and fall
  //   spark   hot glowing bits that scatter and drop
  //   smoke   soft grey puffs that rise and spread
  //   trail   short-lived glow left behind projectiles
  //   ember   small glows that drift upward
  Game.prototype.spawnParts = function (x, y, n, color, spd, kind, rgb) {
    kind = kind || "chunk";
    if (kind !== "chunk" && !rgb) rgb = hexRgb(color || "#ffb060");
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 260) this.parts.shift();
      const a = Math.random() * Math.PI * 2, v = (0.5 + Math.random()) * (spd || 1.6);
      const p = { x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
                  z: (Math.random() - 0.5) * 0.3, vz: 0, grav: 0,
                  life: 0, max: 0.3 + Math.random() * 0.35, color: color, rgb: rgb, kind: kind,
                  sz: 0.05 + Math.random() * 0.08 };
      if (kind === "chunk") { p.vz = 0.6 + Math.random() * 1.6; p.grav = 4.2; p.max = 0.45 + Math.random() * 0.5; }
      else if (kind === "spark") { p.vz = (Math.random() - 0.3) * 2.2; p.grav = 3.2; p.max = 0.18 + Math.random() * 0.3; p.sz = 0.03 + Math.random() * 0.05; }
      else if (kind === "smoke") { p.vz = 0.25 + Math.random() * 0.3; p.max = 0.5 + Math.random() * 0.5; p.sz = 0.12 + Math.random() * 0.1; p.vx *= 0.3; p.vy *= 0.3; }
      else if (kind === "trail") { p.max = 0.16 + Math.random() * 0.12; p.sz = 0.05 + Math.random() * 0.04; p.z = (Math.random() - 0.5) * 0.06; }
      else if (kind === "ember") { p.vz = 0.5 + Math.random(); p.max = 0.6 + Math.random() * 0.6; p.sz = 0.025 + Math.random() * 0.03; }
      this.parts.push(p);
    }
  };

  // ---- dynamic lights (rebuilt every frame, at most 6) ----
  Game.prototype.addLight = function (x, y, radius, k, rgb) {
    if (k <= 0.02 || this.lights.length >= 6) return;
    let c = RGB_PARTS[rgb];
    if (!c) { const s = rgb.split(","); c = RGB_PARTS[rgb] = [s[0] / 255, s[1] / 255, s[2] / 255]; }
    this.lights.push({ x: x, y: y, r2: radius * radius, k: k, rgb: rgb, mr: c[0], mg: c[1], mb: c[2] });
  };
  Game.prototype.collectLights = function () {
    const Ls = this.lights; Ls.length = 0;
    if (this.muzzle > 0) {
      const w = WEAPONS[this.cur];
      this.addLight(this.px + this.dx * 0.6, this.py + this.dy * 0.6, w.bfg ? 8 : 5.5, Math.min(1, this.muzzle * 11),
        w.bfg ? "125,255,154" : w.melee ? "255,220,150" : w.rocket ? "255,150,60" : w.proj ? "138,216,255" : "255,210,140");
    }
    for (let i = 0; i < this.fx.length; i++) {
      const f = this.fx[i], e = f.t / f.max;
      this.addLight(f.x, f.y, f.r * 2.4 + 1.5, (1 - e) * (1 - e), f.rgb);
    }
    for (let i = this.projs.length - 1; i >= 0 && Ls.length < 6; i--) {
      const p = this.projs[i];
      this.addLight(p.x, p.y, p.bfg ? 5 : p.orb ? 3.6 : 2.6, p.bfg ? 0.9 : 0.6, p.rgb || "255,138,80");
    }
  };
  // an explosion: a fireball billboard that also lights the room for a moment
  Game.prototype.addBoom = function (x, y, radius, rgb) {
    if (this.fx.length > 10) this.fx.shift();
    this.fx.push({ x: x, y: y, r: radius, rgb: rgb || "255,150,60", t: 0, max: 0.42 });
  };
  // distance to the first wall along an angle from the player (for tracers and impacts)
  Game.prototype.rayWall = function (ang, maxD) {
    const cx = Math.cos(ang), cy = Math.sin(ang);
    let d = 0.2;
    while (d < maxD && !this.solidAt(this.px + cx * d, this.py + cy * d)) d += 0.06;
    return d;
  };
  // push an enemy without it walking through walls (knockback)
  Game.prototype.shoveEnemy = function (e, mx, my) {
    const R = 0.3, nx = e.x + mx, ny = e.y + my;
    if (e.cfg.ghost) { e.x = nx; e.y = ny; return; }
    if (!this.solidAt(nx + (mx > 0 ? R : -R), e.y)) e.x = nx;
    if (!this.solidAt(e.x, ny + (my > 0 ? R : -R))) e.y = ny;
  };

  // ---- combat ----
  Game.prototype.hitscanTargets = function () {
    const t = [];
    for (let i = 0; i < this.L.enemies.length; i++) {
      const e = this.L.enemies[i];
      if (e.state !== "dead") t.push({ x: e.x, y: e.y, r: 0.38 * e.cfg.scale, e: e });
    }
    for (let i = 0; i < this.L.barrels.length; i++) {
      const b = this.L.barrels[i];
      if (!b.dead) t.push({ x: b.x, y: b.y, r: 0.3, b: b });
    }
    return t;
  };
  Game.prototype.damageEnemy = function (e, dmg) {
    // knight shield: frontal hits are reduced
    if (e.cfg.shield) {
      const dist = Math.hypot(this.px - e.x, this.py - e.y);
      if (dist > 1.5) dmg *= 0.35; // shield blocks frontal damage at range
    }
    e.hp -= dmg;
    // feedback: the sprite flashes, the crosshair ticks, a number floats up
    e.hitT = 0.1;
    if (!this._allyDmg) {
      if (this.hitMark <= 0.1) SFX.tick();
      this.hitMark = 0.14;
    }
    if (this.floaters.length < 22) {
      this.floaters.push({ x: e.x, y: e.y, t: 0, max: 0.7, ox: (Math.random() - 0.5) * 10,
                           txt: String(Math.max(1, dmg | 0)), col: dmg >= 40 ? "#ffd75e" : "#f4f7ff", big: false });
    }
    // knockback, lighter for big demons (the boss and eggs do not budge)
    if (!e.cfg.boss && e.type !== "egg") {
      const kd = Math.hypot(e.x - this.px, e.y - this.py) || 1;
      const kb = Math.min(3.2, 0.6 + dmg * 0.035) / e.cfg.scale;
      e.kvx = (e.x - this.px) / kd * kb; e.kvy = (e.y - this.py) / kd * kb;
    }
    // lifesteal mod: heal a fraction of damage dealt by the player's weapons
    if (this.mods && this.mods.lifesteal > 0 && !this._allyDmg && this.hp > 0 && this.hp < 100) {
      this.hp = Math.min(100, this.hp + dmg * 0.15);
    }
    const partN = Math.min(16, 5 + Math.floor(dmg / 15));
    this.spawnParts(e.x, e.y, partN, e.cfg.boss || e.cfg.miniboss ? "#ffb08a" : "#c9333f", 1.8 + dmg * 0.012);
    // nearby kill flash (red tint)
    if (e.hp <= 0 && Math.hypot(this.px - e.x, this.py - e.y) < 3.5) {
      this.dmgFlash = Math.max(this.dmgFlash, 0.14);
    }
    if (e.hp <= 0) {
      e.state = "dead";
      this.kills++;
      // chained kills are worth more: +25% per kill in the streak, up to x3
      const comboMul = 1 + Math.min(8, this.streakCount) * 0.25;
      const pts = Math.round(e.cfg.score * comboMul);
      this.score += pts;
      SFX.edie(); SFX.kill();
      this.killMark = 0.3;
      this.hitStop = Math.max(this.hitStop, e.cfg.scale > 1.2 ? 0.07 : 0.035);
      if (this.floaters.length < 24) {
        this.floaters.push({ x: e.x, y: e.y, t: 0, max: 1.0, ox: 0,
                             txt: "+" + pts, col: comboMul > 1 ? "#ff9a50" : "#ffd75e", big: true });
      }
      this.spawnParts(e.x, e.y, 6, "#8a1218", 2.4);
      // shotgun gore: extra chunks + blood on a shotgun kill
      if (this.cur === 1) {
        this.spawnParts(e.x, e.y, 5 + (Math.random() * 2 | 0), "#6a0e10", 2.6); // dark red chunks
        this.spawnParts(e.x, e.y, 10, "#c9333f", 2.0);                          // blood spray
      }
      // multi-kill detection (kills bunched in a short window)
      if ((this.multiT || 0) > 0) this.multiCount = (this.multiCount || 1) + 1;
      else this.multiCount = 1;
      this.multiT = 0.8;
      if (this.multiCount === 3) this.announce("TRIPLE KILL!", "#ff8a50");
      else if (this.multiCount >= 4) this.announce("MULTI KILL x" + this.multiCount, "#ff5d52");
      // kill streak
      this.streakT = 3.0;
      this.streakCount++;
      if (this.streakCount === 3)       this.announce("IMPRESSIVE!", "#ffd75e");
      else if (this.streakCount === 5)  this.announce("KILLING SPREE!", "#ff8a50");
      else if (this.streakCount === 8)  this.announce("UNSTOPPABLE!!", "#ff5d52");
      // egg hatches into 3 arachnids
      if (e.type === "egg") {
        for (let i = 0; i < 3; i++) {
          const cfg = ETYPES.arachnid;
          this.L.enemies.push({ type: "arachnid", cfg: cfg,
            x: e.x + (Math.random() - 0.5) * 0.9, y: e.y + (Math.random() - 0.5) * 0.9,
            hp: cfg.hp, state: "chase", animT: 0, atkT: 0.4, painT: 0,
            roared: false, phase: 0, blink: 0, asleep: false, blinkT: 0, hatchT: -1, hatching: false });
          this.L.totKills++;
        }
        this.spawnParts(e.x, e.y, 12, "#c8b898", 2.2);
        this.say("IT HATCHED!", 1.2);
      }
      if (e.cfg.miniboss) {
        this.spawnParts(e.x, e.y, 50, "#ff8a50", 3.6);
        this.spawnParts(e.x, e.y, 30, "#ffd75e", 2.6);
        this.shake = Math.max(this.shake, 0.7); SFX.boom();
        this.say(e.cfg.title + " SLAIN!", 2.0);
      }
      if (e.cfg.boss) {
        this.spawnParts(e.x, e.y, 60, "#ff8a50", 3.2);
        this.spawnParts(e.x, e.y, 40, "#ffd75e", 2.4);
        this.shake = 0.8; SFX.boom();
        this.announce("THE CINDER KING FALLS", "#ffd75e");
        const self = this;
        setTimeout(function () { if (self.running && self.mode === "play") self.startCinematic(); }, 1600);
      }
    } else {
      e.state = "pain"; e.painT = 0.26;
    }
  };
  Game.prototype.explodeBarrel = function (b) {
    if (b.dead) return;
    b.dead = true;
    this.score += 50;
    SFX.boom();
    this.shake = Math.max(this.shake, 0.45);
    this.addBoom(b.x, b.y, 1.5, "255,150,60");
    this.spawnParts(b.x, b.y, 26, "#ff8a50", 3.4, "spark");
    this.spawnParts(b.x, b.y, 10, "#ffd75e", 2.6, "ember");
    this.spawnParts(b.x, b.y, 6, null, 1.2, "smoke", "70,70,78");
    this.spawnParts(b.x, b.y, 8, "#3a2a20", 2.8);
    // splash damage
    const R = 1.8;
    const pd = Math.hypot(this.px - b.x, this.py - b.y);
    if (pd < R) this.hurtPlayer((34 * (1 - pd / R)) | 0, b.x, b.y);
    for (let i = 0; i < this.L.enemies.length; i++) {
      const e = this.L.enemies[i];
      if (e.state === "dead") continue;
      const d = Math.hypot(e.x - b.x, e.y - b.y);
      if (d < R) this.damageEnemy(e, 60 * (1 - d / R));
    }
    for (let i = 0; i < this.L.barrels.length; i++) {
      const o = this.L.barrels[i];
      if (!o.dead && o !== b && Math.hypot(o.x - b.x, o.y - b.y) < R) {
        this.boomQueue.push({ b: o, t: 0.14 });
      }
    }
  };
  Game.prototype.hurtPlayer = function (dmg, sx, sy) {
    if (this.mode !== "play") return;
    dmg = Math.max(0, dmg | 0);
    if (this.armor > 0 && dmg > 0) {
      const absorbed = Math.min(this.armor, Math.ceil(dmg * 0.66));
      this.armor -= absorbed;
      dmg -= absorbed;
    }
    this.hp -= dmg;
    this.dmgFlash = 0.65;
    this.viewKick = Math.min(9, this.viewKick + 2 + dmg * 0.08);     // the hit rocks your view
    // remember where it came from so the HUD can point at the attacker
    if (sx != null && this.hurtDirs.length < 6) this.hurtDirs.push({ x: sx, y: sy, t: 0.9 });
    SFX.hurt();
    if (this.hp <= 0) { this.hp = 0; this.mode = "dead"; }
  };

  // ---- weapons ----
  Game.prototype.switchWeapon = function (w) {
    if (!this.owned[w] || this.cur === w) return;
    this.cur = w; this.burst = 0; this.lungeT = 0;
    SFX.switch(); this.say(WEAPONS[w].name, 0.7);
  };
  // mouse wheel: step to the next / previous weapon you own
  Game.prototype.cycleWeapon = function (dir) {
    const n = WEAPONS.length;
    for (let i = 1; i <= n; i++) {
      const w = (this.cur + dir * i + n * 4) % n;
      if (this.owned[w]) { this.switchWeapon(w); return; }
    }
  };
  // pay for a shot. When the magazine is dry, fall back to the next best gun
  // that still has ammo instead of leaving the player clicking on empty.
  Game.prototype.spendAmmo = function (w, cost) {
    if (w.ammo === "none") return true;
    if ((this[w.ammo] || 0) >= cost) { this[w.ammo] -= cost; return true; }
    SFX.empty();
    const order = [1, 2, 5, 0, 3, 4];
    for (let i = 0; i < order.length; i++) {
      const c = order[i], cw = WEAPONS[c];
      if (c === this.cur || !this.owned[c]) continue;
      if (cw.ammo === "none" || (this[cw.ammo] || 0) >= (cw.cost || 1)) {
        this.switchWeapon(c);
        this.fireCd = 0.32;
        return false;
      }
    }
    this.fireCd = 0.5;
    this.say("NO AMMO. SWITCH WEAPONS (1-6) OR FIND SOME", 1.1);
    return false;
  };
  // recoil: the gun jumps, the view climbs, the crosshair blooms
  Game.prototype.fireKick = function (w, mul) {
    const k = w.kick * (mul || 1);
    this.gunKick = Math.min(1.7, this.gunKick + k * 0.085);
    this.viewKick = Math.min(9, this.viewKick + k * 0.42);
    this.spread = Math.min(1, this.spread + k * 0.05);
    this.shake = Math.max(this.shake, k * 0.012);
    this.flashSeed = Math.random();
  };

  Game.prototype.tryFire = function () {
    if (this.mode !== "play" || this.fireCd > 0 || this.raiseT > 0.1) return;
    const w = WEAPONS[this.cur];
    if (!this.spendAmmo(w, w.cost || 1)) return;
    this.fireCd = w.rate * (this.mods.rapid > 0 ? 0.65 : 1);
    this.muzzle = w.bfg ? 0.18 : w.rocket ? 0.14 : 0.09;
    this.fireKick(w, 1);
    if (w.bfg) { SFX.bfg(); this.shake = Math.max(this.shake, 0.45); }
    else if (w.melee) { SFX.chainsaw(); }
    else if (w.rocket) { SFX.rocket(); this.shake = Math.max(this.shake, 0.28); }
    else (w.name === "PISTOL" ? SFX.pistol : w.name === "SHOTGUN" ? SFX.shotgun : SFX.plasma)();

    if (w.melee) { this.sawSweep(w, 1); return; }
    if (w.proj) { this.fireProj(w, 0, null); return; }
    this.fireHitscan(w, 1, 1);
  };

  // Second fire mode (right mouse button or X). Each gun gets one:
  //   pistol    three-round burst
  //   shotgun   both barrels at once (and it shoves you backwards)
  //   plasma    one overcharged orb that bursts on impact
  //   chainsaw  a forward lunge with the blade running
  //   rockets   a three-way salvo
  Game.prototype.tryAltFire = function () {
    if (this.mode !== "play" || this.fireCd > 0 || this.raiseT > 0.1) return;
    const w = WEAPONS[this.cur];
    if (this.cur === 0) {
      if (!this.spendAmmo(w, 3)) return;
      this.fireCd = 0.62; this.burst = 2; this.burstT = 0.075;
      this.muzzle = 0.09; this.fireKick(w, 1); SFX.pistol();
      this.fireHitscan(w, 1, 0.6);
    } else if (this.cur === 1) {
      if (!this.spendAmmo(w, 2)) return;
      this.fireCd = 1.4; this.muzzle = 0.13;
      this.fireKick(w, 2.1); this.shake = Math.max(this.shake, 0.42);
      SFX.shotgun(); noiseBurst(0.16, 0.3, 900);
      this.fireHitscan(w, 2, 1.45);
      this.vx -= this.dx * 3.4; this.vy -= this.dy * 3.4;
    } else if (this.cur === 2) {
      if (!this.spendAmmo(w, 8)) return;
      this.fireCd = 0.85; this.muzzle = 0.16;
      this.fireKick(w, 4); SFX.plasma(); tone(220, 60, 0.3, "sawtooth", 0.14);
      this.fireProj(w, 0, { speed: 6.2, dmg: 70 + Math.random() * 25, splash: 1.7, orb: true });
    } else if (this.cur === 4) {
      this.fireCd = 0.9; this.lungeT = 0.24; this.lungeHit = 0;
      this.vx += this.dx * 10; this.vy += this.dy * 10;
      this.muzzle = 0.09; this.fireKick(w, 3); SFX.chainsaw(); SFX.dash();
    } else if (this.cur === 5) {
      if (!this.spendAmmo(w, 3)) return;
      this.fireCd = 1.45; this.muzzle = 0.16;
      this.fireKick(w, 1.6); this.shake = Math.max(this.shake, 0.4); SFX.rocket();
      this.fireProj(w, -0.13, null); this.fireProj(w, 0, null); this.fireProj(w, 0.13, null);
    } else {
      this.tryFire();      // the BFG only has the one setting
    }
  };

  // CHAINSAW: melee sweep in front of the player
  Game.prototype.sawSweep = function (w, mul) {
    const bersMul = this.berserkT > 0 ? 2 : 1;
    const targets = this.hitscanTargets();
    const aim = Math.atan2(this.dy, this.dx);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (t.e && t.e.state === "dead") continue;
      if (t.b && t.b.dead) continue;
      const dist = Math.hypot(t.x - this.px, t.y - this.py);
      if (dist > w.range) continue;
      let da = Math.atan2(t.y - this.py, t.x - this.px) - aim;
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      if (Math.abs(da) > 0.75) continue;
      const dmg = (w.dmg[0] + Math.random() * (w.dmg[1] - w.dmg[0])) * bersMul * mul;
      this.spawnParts(t.x, t.y, 3, "#ffd9a0", 2.2, "spark");
      if (t.e) this.damageEnemy(t.e, dmg);
      else { t.b.hp -= 8; this.spawnParts(t.b.x, t.b.y, 2, "#88cc44", 0.9); if (t.b.hp <= 0) this.explodeBarrel(t.b); }
    }
    // hit breakable wall directly ahead
    const bx = (this.px + this.dx * 1.0) | 0;
    const by = (this.py + this.dy * 1.0) | 0;
    const bk = by * 1000 + bx;
    if (this.L.breakables[bk]) this.damageBreakable(bk);
  };

  // PROJECTILE (plasma, bfg, rocket). angOff fans a salvo; o overrides speed / damage
  Game.prototype.fireProj = function (w, angOff, o) {
    const ca = Math.cos(angOff), sa = Math.sin(angOff);
    const dx = this.dx * ca - this.dy * sa, dy = this.dx * sa + this.dy * ca;
    const speed = (o && o.speed) || (w.bfg ? 5.2 : w.rocket ? 7 : 9);
    this.projs.push({
      x: this.px + dx * 0.45, y: this.py + dy * 0.45,
      vx: dx * speed, vy: dy * speed, player: true,
      dmg: (o && o.dmg) || (w.dmg[0] + Math.random() * (w.dmg[1] - w.dmg[0])),
      bfg: !!w.bfg, rocket: !!w.rocket, orb: !!(o && o.orb), splash: (o && o.splash) || w.splash || 0,
      rgb: w.bfg ? "125,255,154" : w.rocket ? "255,150,60" : "138,216,255", tr: 0
    });
  };

  // HITSCAN pellets. The spread mod adds pellets and widens the cone; every
  // pellet leaves a tracer, and the ones that miss spark off the wall they hit.
  Game.prototype.fireHitscan = function (w, pelletMul, spreadMul) {
    const aim = Math.atan2(this.dy, this.dx);
    const targets = this.hitscanTargets();
    const spreadMod = this.mods.spread > 0;
    const pellets = Math.round((w.pellets + (spreadMod ? (w.pellets >= 4 ? 3 : 2) : 0)) * pelletMul);
    const spreadAmt = w.spread * (spreadMod ? 1.7 : 1) * spreadMul;
    for (let p = 0; p < pellets; p++) {
      const off = (Math.random() * 2 - 1) * spreadAmt;
      const ang = aim + off;
      let best = null, bestD = 1e9;
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (t.e && t.e.state === "dead") continue;
        if (t.b && t.b.dead) continue;
        const dx = t.x - this.px, dy = t.y - this.py;
        const dist = Math.hypot(dx, dy);
        let da = Math.atan2(dy, dx) - ang;
        while (da > Math.PI) da -= 2 * Math.PI;
        while (da < -Math.PI) da += 2 * Math.PI;
        if (Math.abs(da) < Math.atan2(t.r, dist) + 0.015 && dist < bestD &&
            this.los(this.px, this.py, t.x, t.y)) { best = t; bestD = dist; }
      }
      let hitD;
      if (best) {
        hitD = bestD;
        if (best.e) this.damageEnemy(best.e, w.dmg[0] + Math.random() * (w.dmg[1] - w.dmg[0]));
        else { best.b.hp -= 10; this.spawnParts(best.b.x, best.b.y, 3, "#8ad8ff", 1, "spark"); if (best.b.hp <= 0) this.explodeBarrel(best.b); }
      } else {
        hitD = this.rayWall(ang, 18);
      }
      const ix = this.px + Math.cos(ang) * (hitD - 0.06), iy = this.py + Math.sin(ang) * (hitD - 0.06);
      if (!best) {
        this.spawnParts(ix, iy, 3, "#ffd9a0", 1.6, "spark");
        if (p === 0) this.spawnParts(ix, iy, 1, "#8a8f9c", 0.5, "smoke", "120,124,134");
      }
      if (this.tracers.length < 28) this.tracers.push({ x: ix, y: iy, t: 0, max: 0.085 });
      // also check breakable wall along aim ray
      const wxh = (this.px + Math.cos(ang) * Math.min(bestD || 8, 8)) | 0;
      const wyh = (this.py + Math.sin(ang) * Math.min(bestD || 8, 8)) | 0;
      const bkh = wyh * 1000 + wxh;
      if (this.L.breakables[bkh] && this.wallAt(wxh, wyh) === 9) this.damageBreakable(bkh);
    }
  };

  // Q: a short burst of speed in the direction you are moving (forward if standing still)
  Game.prototype.dash = function () {
    if (this.mode !== "play" || this.dashCd > 0) return;
    let mx = 0, my = 0;
    if (this.keys["w"] || this.keys["arrowup"])   { mx += this.dx; my += this.dy; }
    if (this.keys["s"] || this.keys["arrowdown"]) { mx -= this.dx; my -= this.dy; }
    if (this.keys["a"]) { mx += this.dy; my -= this.dx; }
    if (this.keys["d"]) { mx -= this.dy; my += this.dx; }
    const ml = Math.hypot(mx, my);
    if (ml < 0.001) { mx = this.dx; my = this.dy; } else { mx /= ml; my /= ml; }
    this.dashX = mx; this.dashY = my;
    this.dashT = 0.14; this.dashCd = 1.1;
    SFX.dash();
  };

  Game.prototype.damageBreakable = function (key) {
    const br = this.L.breakables[key];
    if (!br) return;
    br.hp--;
    this.spawnParts(br.x + 0.5, br.y + 0.5, 6, "#8a6040", 1.4);
    if (br.hp <= 0) {
      this.L.map[br.y][br.x] = 0;
      delete this.L.breakables[key];
      this.spawnParts(br.x + 0.5, br.y + 0.5, 20, "#8a5030", 2.4);
      this.spawnParts(br.x + 0.5, br.y + 0.5, 12, "#ffd75e", 1.8);
      this.shake = Math.max(this.shake, 0.4);
      SFX.boom();
      this.say("WALL DESTROYED!", 1.2);
    }
  };

  Game.prototype.rocketBlast = function (x, y, dmg, radius) {
    this.addBoom(x, y, radius * 0.75, "255,140,50");
    this.spawnParts(x, y, 24, "#ff7722", 3.6, "spark");
    this.spawnParts(x, y, 10, "#ffd75e", 2.4, "ember");
    this.spawnParts(x, y, 6, null, 1.3, "smoke", "70,70,78");
    this.shake = Math.max(this.shake, 0.5); SFX.boom();
    // self-damage if too close
    const pd = Math.hypot(this.px - x, this.py - y);
    if (pd < radius) this.hurtPlayer(((dmg * 0.6 * (1 - pd / radius)) | 0), x, y);
    for (let i = 0; i < this.L.enemies.length; i++) {
      const e = this.L.enemies[i];
      if (e.state === "dead") continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < radius) this.damageEnemy(e, dmg * (1 - d / radius));
    }
    for (let i = 0; i < this.L.barrels.length; i++) {
      const b = this.L.barrels[i];
      if (!b.dead && Math.hypot(b.x - x, b.y - y) < radius * 0.8) {
        b.hp = 0; this.explodeBarrel(b);
      }
    }
    // damage nearby breakable walls
    const rx0 = (x - radius) | 0, rx1 = (x + radius) | 0;
    const ry0 = (y - radius) | 0, ry1 = (y + radius) | 0;
    for (let by = ry0; by <= ry1; by++) for (let bx2 = rx0; bx2 <= rx1; bx2++) {
      const bk = by * 1000 + bx2;
      if (this.L.breakables[bk] && Math.hypot(bx2 + 0.5 - x, by + 0.5 - y) < radius) {
        this.damageBreakable(bk);
      }
    }
  };

  Game.prototype.bfgBlast = function (x, y, dmg, radius) {
    this.addBoom(x, y, radius * 0.9, "125,255,154");
    this.spawnParts(x, y, 30, "#7dff9a", 4.2, "spark");
    this.spawnParts(x, y, 14, "#d5ffe0", 3.2, "ember");
    this.shake = Math.max(this.shake, 0.55);
    for (let i = 0; i < this.L.enemies.length; i++) {
      const e = this.L.enemies[i];
      if (e.state === "dead") continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < radius) this.damageEnemy(e, dmg * (1 - d / radius));
    }
    for (let i = 0; i < this.L.barrels.length; i++) {
      const b = this.L.barrels[i];
      if (!b.dead && Math.hypot(b.x - x, b.y - y) < radius * 0.75) {
        b.hp = 0; this.explodeBarrel(b);
      }
    }
  };

  // the plasma rifle's overcharged orb: a small cyan burst
  Game.prototype.orbBlast = function (x, y, dmg, radius) {
    this.addBoom(x, y, radius * 0.85, "138,216,255");
    this.spawnParts(x, y, 20, "#8ad8ff", 3.4, "spark");
    this.shake = Math.max(this.shake, 0.3); SFX.boom();
    for (let i = 0; i < this.L.enemies.length; i++) {
      const e = this.L.enemies[i];
      if (e.state === "dead") continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < radius) this.damageEnemy(e, dmg * (1 - (d / radius) * 0.6));
    }
    for (let i = 0; i < this.L.barrels.length; i++) {
      const b = this.L.barrels[i];
      if (!b.dead && Math.hypot(b.x - x, b.y - y) < radius * 0.75) { b.hp = 0; this.explodeBarrel(b); }
    }
  };

  // ---- update ----
  Game.prototype.update = function (dt) {
    if (this.mode !== "play") return;
    // hit-stop: a kill holds the world for a few frames so it lands
    if (this.hitStop > 0) { this.hitStop -= dt; dt *= 0.25; }
    this.time += dt;
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.muzzle = Math.max(0, this.muzzle - dt);
    this.dmgFlash = Math.max(0, this.dmgFlash - dt * 1.8);
    this.pickFlash = Math.max(0, this.pickFlash - dt * 2);
    if (this.liftFlash > 0) this.liftFlash = Math.max(0, this.liftFlash - dt * 1.6);
    this.shake = Math.max(0, this.shake - dt * 1.6);
    if (this.msgT > 0) this.msgT -= dt;

    // feel timers
    if (this.hitMark > 0) this.hitMark -= dt;
    if (this.killMark > 0) this.killMark -= dt;
    if (this.dashCd > 0) this.dashCd -= dt;
    if (this.raiseT > 0) this.raiseT -= dt;
    if (this.cur !== this._lastCur) { this._lastCur = this.cur; this.raiseT = 0.22; }   // new gun comes up from below
    this.viewKick += (0 - this.viewKick) * Math.min(1, dt * 11);
    this.gunKick += (0 - this.gunKick) * Math.min(1, dt * 9);
    this.spread = Math.max(0, this.spread - dt * 2.2);
    // the gun lags a little behind the view when you turn, then settles
    const turnRate = this.turnV / Math.max(0.004, dt); this.turnV = 0;
    this.swayX += (Math.max(-1, Math.min(1, turnRate * 0.16)) - this.swayX) * Math.min(1, dt * 10);

    // berserk timer
    if (this.berserkT > 0) { this.berserkT -= dt; if (this.berserkT <= 0) this.say("BERSERK FADED", 1.0); }

    // kill streak decay
    if (this.streakT > 0) { this.streakT -= dt; if (this.streakT <= 0) this.streakCount = 0; }

    // weapon-mod timers
    if (this.bigT > 0) this.bigT -= dt;
    if (this.multiT > 0) this.multiT -= dt;
    if (this.mineCd > 0) this.mineCd -= dt;
    for (const mk in this.mods) {
      if (this.mods[mk] > 0) {
        this.mods[mk] -= dt;
        if (this.mods[mk] <= 0) { this.mods[mk] = 0; this.say(mk.toUpperCase() + " MOD FADED", 1.0); }
      }
    }

    // path trail for intermission mini-map
    this.pathT += dt;
    if (this.pathT >= 0.15) {
      this.pathT -= 0.15;
      if (this.pathTrail.length < 4000) this.pathTrail.push(this.px, this.py);
    }

    this.updateMines(dt);
    this.updateAlly(dt);
    this.updateCrushers(dt);
    this.updateLifts(dt);

    // combat intensity → drives dynamic music layers (0-1)
    let awake = 0, close = 0;
    for (let i = 0; i < this.L.enemies.length; i++) {
      const e = this.L.enemies[i];
      if (e.state === "dead" || e.asleep) continue;
      awake++;
      if (Math.hypot(e.x - this.px, e.y - this.py) < 8) close++;
    }
    const targetCI = this.chaosSaid || awake > 0 ? Math.min(1, 0.25 + close * 0.18) : 0;
    this.combatIntensity += (targetCI - this.combatIntensity) * Math.min(1, dt * 2);
    this.updateMusic(dt);

    // held-fire: mouse held always auto-fires; space auto-fires plasma/rocket; chainsaw auto-fires when held
    const cw = WEAPONS[this.cur];
    if (this.mdown || (this.keys[" "] && (cw.proj || cw.melee))) this.tryFire();
    if (this.mdownAlt || this.keys["x"]) this.tryAltFire();
    if (this.burst > 0) {                       // the rest of a pistol burst
      this.burstT -= dt;
      if (this.burstT <= 0) {
        this.burst--; this.burstT = 0.075;
        this.muzzle = 0.09; this.fireKick(WEAPONS[0], 0.8); SFX.pistol();
        this.fireHitscan(WEAPONS[0], 1, 0.6);
      }
    }
    if (this.lungeT > 0) {                      // chainsaw lunge: the blade bites all the way through
      this.lungeT -= dt; this.lungeHit -= dt;
      if (this.lungeHit <= 0) { this.lungeHit = 0.07; this.sawSweep(WEAPONS[4], 1.6); }
    }

    // movement: you accelerate and coast to a stop instead of snapping on and
    // off; Shift sprints, Q dashes
    const rot = 2.5 * dt;
    let mvx = 0, mvy = 0;
    if (this.keys["w"] || this.keys["arrowup"])   { mvx += this.dx; mvy += this.dy; }
    if (this.keys["s"] || this.keys["arrowdown"]) { mvx -= this.dx; mvy -= this.dy; }
    if (this.keys["a"]) { mvx += this.dy; mvy -= this.dx; }
    if (this.keys["d"]) { mvx -= this.dy; mvy += this.dx; }
    if (this.keys["arrowleft"])  this.rotate(-rot);
    if (this.keys["arrowright"]) this.rotate(rot);
    const ml = Math.hypot(mvx, mvy);
    const spMulB = (this.berserkT > 0) ? 1.25 : 1;
    const sprint = !!this.keys["shift"] && ml > 0.001;
    const maxSp = 3.1 * spMulB * (sprint ? 1.45 : 1);
    let tvx = 0, tvy = 0;
    if (ml > 0.001) { tvx = (mvx / ml) * maxSp; tvy = (mvy / ml) * maxSp; }
    const dashing = this.dashT > 0;
    if (dashing) { this.dashT -= dt; tvx = this.dashX * 11.5; tvy = this.dashY * 11.5; }
    const acc = Math.min(1, dt * (dashing ? 30 : ml > 0.001 ? 14 : 11));
    this.vx += (tvx - this.vx) * acc; this.vy += (tvy - this.vy) * acc;
    const spNow = Math.hypot(this.vx, this.vy);
    const moved = spNow > 0.25;
    if (spNow > 0.01) {
      const ox = this.px, oy = this.py;
      this.tryMove(this.px + this.vx * dt, this.py + this.vy * dt);
      // lose speed into a wall so you slide along it instead of grinding
      if (this.px === ox) this.vx *= 0.5;
      if (this.py === oy) this.vy *= 0.5;
    }
    this.sprinting = sprint && moved;
    if (moved) this.spread = Math.min(1, this.spread + dt * (sprint ? 2.6 : 0.9) * (this.spread < 0.35 ? 1 : 0));
    this.bobAmt += ((moved ? Math.min(1.4, spNow / 3.1) : 0) - this.bobAmt) * Math.min(1, dt * 8);
    this.bob += dt * (moved ? 6.5 + spNow * 1.1 : 2);
    this.updateDoors(dt);

    // floor hazards (~): damage player if standing on one
    if (this.L.hazards && this.L.hazards.length > 0) {
      this.hazardCd = Math.max(0, this.hazardCd - dt);
      for (let i = 0; i < this.L.hazards.length; i++) {
        const hz = this.L.hazards[i];
        if (Math.abs(this.px - hz.x) < 0.6 && Math.abs(this.py - hz.y) < 0.6) {
          if (this.hazardCd <= 0) {
            this.hurtPlayer((this.hazardDmg * DIFF_MUL[diff]) | 0);
            this.hazardCd = this.hazardTick || 0.5;
            if (Math.random() < 0.35) this.say(this.hazardHot ? "RISING LAVA!" : "TOXIC GROUND!", 0.8);
          }
          break;
        }
      }
      // the pools spit the odd ember or bubble, so you can spot them from across a room
      this.hazFxT = (this.hazFxT || 0) - dt;
      if (this.hazFxT <= 0) {
        this.hazFxT = 0.1 + Math.random() * 0.18;
        const hp = this.L.hazards[(Math.random() * this.L.hazards.length) | 0];
        if (Math.abs(hp.x - this.px) + Math.abs(hp.y - this.py) < 12) {
          this.spawnParts(hp.x + Math.random() * 0.8 - 0.4, hp.y + Math.random() * 0.8 - 0.4, 1, this.hazardHot ? "#ffb060" : "#9dff7a", 0.1, "ember");
          this.parts[this.parts.length - 1].z = -0.46;          // start at floor level
        }
      }
    }

    // teleporters (@ / $)
    if (this.L.telepads && this.L.telepads.length > 0 && this.teleCd <= 0) {
      for (let i = 0; i < this.L.telepads.length; i++) {
        const tp = this.L.telepads[i];
        if (!tp.dest) continue;
        if (Math.abs(this.px - tp.x) < 0.55 && Math.abs(this.py - tp.y) < 0.55) {
          this.px = tp.dest.x + 0.5; this.py = tp.dest.y + 0.5;
          this.teleCd = 1.0; this.shake = Math.max(this.shake, 0.3);
          SFX.teleport(); this.say("TELEPORT!", 1.0);
          break;
        }
      }
    }
    if (this.teleCd > 0) this.teleCd -= dt;

    // ambush triggers (!)
    if (this.L.ambushes) {
      for (let i = 0; i < this.L.ambushes.length; i++) {
        const ab = this.L.ambushes[i];
        if (ab.used) continue;
        if (Math.abs(this.px - ab.x) < 0.55 && Math.abs(this.py - ab.y) < 0.55) {
          ab.used = true;
          this.say("AMBUSH!", 2.0); SFX.roar(); this.shake = Math.max(this.shake, 0.45);
          // open all doors within 4 tiles
          for (const k in this.L.doors) {
            const d = this.L.doors[k];
            if (Math.hypot(d.x - ab.x, d.y - ab.y) < 4) { d.target = 1; d.hold = DOOR_HOLD; }
          }
          // wake all enemies within 6 tiles
          for (let j = 0; j < this.L.enemies.length; j++) {
            const e = this.L.enemies[j];
            if (e.state !== "dead" && Math.hypot(e.x - ab.x, e.y - ab.y) < 6) {
              e.asleep = false; e.state = "chase";
            }
          }
        }
      }
    }

    // pickups
    for (let i = this.L.items.length - 1; i >= 0; i--) {
      const it = this.L.items[i];
      if (Math.hypot(it.x - this.px, it.y - this.py) < 0.55) {
        let took = true, special = false;
        if (it.kind === "h") { if (this.hp >= 100) took = false; else { this.hp = Math.min(100, this.hp + 25); this.say("+25 HEALTH", 1); } }
        else if (it.kind === "v") { if (this.armor >= 100) took = false; else { this.armor = Math.min(100, this.armor + 25); this.say("+25 ARMOR", 1); } }
        else if (it.kind === "a") { this.bullets += 10; this.say("+10 BULLETS", 1); }
        else if (it.kind === "s") { this.shells += 4; this.say("+4 SHELLS", 1); }
        else if (it.kind === "c") { this.cells += 20; this.say("+20 CELLS", 1); }
        else if (it.kind === "o") { this.rockets += 5; this.say("+5 ROCKETS", 1); }
        else if (it.kind === "k") { this.keycards.red = true; this.announce("RED KEY", "#ff6a5e"); SFX.key(); special = true; }
        else if (it.kind === "b") { this.keycards.blue = true; this.announce("BLUE KEY", "#5aa0e8"); SFX.key(); special = true; }
        else if (it.kind === "y") { this.keycards.yellow = true; this.announce("YELLOW KEY", "#ffe14a"); SFX.key(); special = true; }
        else if (it.kind === "W") { this.owned[1] = true; this.cur = 1; this.shells += 8; this.say("SHOTGUN! (KEY 2)", 1.8); SFX.key(); special = true; }
        else if (it.kind === "Q") { this.owned[2] = true; this.cur = 2; this.cells += 40; this.say("PLASMA RIFLE! (KEY 3)", 1.8); SFX.key(); special = true; }
        else if (it.kind === "Y") { this.owned[3] = true; this.cur = 3; this.cells += 80; this.say("BFG-9000! (KEY 4)", 2.2); SFX.key(); this.shake = 0.35; special = true; }
        else if (it.kind === "n") { this.owned[4] = true; this.cur = 4; this.say("CHAINSAW! (KEY 5)", 1.8); SFX.key(); special = true; }
        else if (it.kind === "m") { this.owned[5] = true; this.cur = 5; this.rockets += 10; this.say("ROCKET LAUNCHER! (KEY 6)", 1.8); SFX.key(); this.shake = 0.25; special = true; }
        else if (it.kind === "e") { this.berserkT = 8; this.announce("BERSERK!!", "#ff5d52"); SFX.roar(); this.pickFlash = 0.8; this.shake = 0.3; special = true; }
        else if (it.kind === "p") { this.mods.rapid = 20; this.announce("RAPID FIRE MOD", "#ffd75e"); SFX.key(); this.pickFlash = 0.6; special = true; }
        else if (it.kind === "x") { this.mods.spread = 20; this.announce("SPREAD MOD", "#ff9a50"); SFX.key(); this.pickFlash = 0.6; special = true; }
        else if (it.kind === "l") { this.mods.lifesteal = 15; this.announce("LIFESTEAL MOD", "#63d97a"); SFX.key(); this.pickFlash = 0.6; special = true; }
        else if (it.kind === "z") { this.mineCount = Math.min(5, this.mineCount + 3); this.announce("MINE PACK  (+3)", "#c9333f"); SFX.key(); special = true; }
        if (took) {
          if (!special) SFX.pickup();
          this.pickFlash = Math.max(this.pickFlash, 0.5); this.itemsGot++; this.score += 25;
          this.L.items.splice(i, 1);
        }
      }
    }

    // barrels queued to blow (chain reactions)
    for (let i = this.boomQueue.length - 1; i >= 0; i--) {
      this.boomQueue[i].t -= dt;
      if (this.boomQueue[i].t <= 0) { this.explodeBarrel(this.boomQueue[i].b); this.boomQueue.splice(i, 1); }
    }

    // solo grace → then the map wakes up
    if (this.chaosT > 0) {
      this.chaosT -= dt;
      if (this.chaosT <= 0 && !this.chaosSaid) {
        this.chaosSaid = true;
        this.announce("THE HORDE STIRS", "#ff8a50");
        SFX.roar(); this.shake = 0.35;
        for (let i = 0; i < this.L.enemies.length; i++) this.L.enemies[i].asleep = false;
      }
    }

    // enemies
    const dmgMul = (1 + this.levelIdx * 0.14) * DIFF_MUL[diff];
    for (let i = 0; i < this.L.enemies.length; i++) {
      const e = this.L.enemies[i];
      if (e.hitT > 0) e.hitT -= dt;
      if (e.state === "dead") continue;
      if (e.kvx || e.kvy) {                      // knockback from the last hit
        this.shoveEnemy(e, e.kvx * dt, e.kvy * dt);
        const kdec = Math.pow(0.0015, dt);
        e.kvx *= kdec; e.kvy *= kdec;
        if (Math.abs(e.kvx) + Math.abs(e.kvy) < 0.05) { e.kvx = 0; e.kvy = 0; }
      }
      e.wind = 0;
      if (e.state === "pain") { e.painT -= dt; if (e.painT <= 0) e.state = "chase"; continue; }
      const ex = this.px - e.x, ey = this.py - e.y;
      const dist = Math.hypot(ex, ey);
      // wraiths phase through walls, so they always "see" you within range
      const sees = e.cfg.ghost ? (dist < 12) : (dist < 10 && this.los(e.x, e.y, this.px, this.py));
      if (e.cfg.ghost) e.blink = (e.blink + dt) % 1e6;
      if (e.asleep) {
        if (this.chaosT > 0 && dist > 2.2) continue;
        e.asleep = false;
      }
      // egg: idle until damaged or player within 2.5, then hatch after 0.5s
      if (e.type === "egg") {
        if (e.state === "idle" && dist < 2.5 && !e.hatching) { e.hatching = true; e.hatchT = 0.5; }
        if (e.hatching) {
          e.hatchT -= dt;
          if (e.hatchT <= 0) { this.damageEnemy(e, e.hp + 1); } // force death = hatch
        }
        continue;
      }
      if (e.state === "idle") {
        if (sees) {
          e.state = "chase";
          if (e.cfg.boss && !e.roared) { e.roared = true; this.announce("THE CINDER KING AWAKENS", "#ff5d52"); SFX.roar(); this.shake = 0.6; }
          if (e.cfg.miniboss && !e.roared) { e.roared = true; this.announce(e.cfg.title + " AWAKENS!", "#ff8a50"); SFX.roar(); this.shake = 0.45; }
        } else continue;
      }
      e.animT += dt * 5;
      e.atkT = Math.max(0, e.atkT - dt);

      // arachnid blink: teleport ~1.5 tiles toward player every 2.5s when chasing at distance
      if (e.type === "arachnid" && e.state === "chase") {
        e.blinkT = (e.blinkT || 0) + dt;
        if (e.blinkT >= 2.5 && dist > 2) {
          e.blinkT = 0;
          const bstep = 1.5;
          const nx = e.x + (ex / dist) * bstep;
          const ny = e.y + (ey / dist) * bstep;
          if (!this.solidAt(nx, ny)) { e.x = nx; e.y = ny; }
        }
      }

      // BOSS enrage: below 40% HP it speeds up, fires faster with a wider spread
      let spMul = 1, rngCd = 1, rngSpread = 0;
      if (e.cfg.boss) {
        if (!e.enraged && e.hp <= e.cfg.hp * 0.4) {
          e.enraged = true;
          this.say("THE CINDER KING ENRAGES!", 2); SFX.roar(); this.shake = 0.7;
        }
        if (e.enraged) { spMul = 1.6; rngCd = 0.55; rngSpread = 2; }
      }

      const rng = e.cfg.ranged;
      if (rng && sees && dist > e.cfg.mrange && dist < 9) {
        // hold distance & cast fireballs
        if (dist > rng.hold) this.stepEnemy(e, (ex / dist) * spMul, (ey / dist) * spMul, dt);
        e.wind = e.atkT < 0.4 ? 1 - e.atkT / 0.4 : 0;     // the shot gathers before it flies
        if (e.atkT <= 0) {
          e.atkT = rng.cd * rngCd;
          e.state = "attack";
          SFX.fireball();
          const n = (rng.spread || 1) + rngSpread;
          for (let f = 0; f < n; f++) {
            const spread = n > 1 ? (f - (n - 1) / 2) * 0.22 : 0;
            const a = Math.atan2(ey, ex) + spread;
            this.projs.push({ x: e.x + Math.cos(a) * 0.45, y: e.y + Math.sin(a) * 0.45,
                              vx: Math.cos(a) * rng.speed, vy: Math.sin(a) * rng.speed,
                              player: false, dmg: (rng.dmg[0] + Math.random() * (rng.dmg[1] - rng.dmg[0])) * dmgMul,
                              rgb: PROJ_RGB[e.type] || "255,138,80", tr: 0 });
          }
        } else if (e.state === "attack" && e.atkT < rng.cd - 0.35) e.state = "chase";
      } else if (dist > e.cfg.mrange && sees) {
        e.state = "chase";
        this.stepEnemy(e, (ex / dist) * spMul, (ey / dist) * spMul, dt);
      } else if (dist <= e.cfg.mrange) {
        e.state = "attack";
        if (e.atkT <= 0) {
          e.atkT = 1.0;
          this.hurtPlayer(((e.cfg.mdmg[0] + Math.random() * (e.cfg.mdmg[1] - e.cfg.mdmg[0])) * dmgMul) | 0, e.x, e.y);
        }
      }
    }

    // projectiles
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      // every shot leaves something behind it: smoke for rockets, glow for the rest
      p.tr = (p.tr || 0) + dt;
      if (p.tr > 0.035) {
        p.tr = 0;
        if (p.rocket) {
          this.spawnParts(p.x, p.y, 1, null, 0.5, "smoke", "120,120,128");
          this.spawnParts(p.x, p.y, 1, null, 0.6, "trail", "255,170,70");
        } else {
          this.spawnParts(p.x, p.y, 1, null, 0.35, "trail", p.rgb || (p.player ? "138,216,255" : "255,138,80"));
        }
      }
      if (this.solidAt(p.x, p.y)) {
        if (p.bfg)    this.bfgBlast(p.x, p.y, p.dmg * 0.85, p.splash || 2.5);
        else if (p.rocket) this.rocketBlast(p.x, p.y, p.dmg, p.splash || 2.2);
        else if (p.orb) this.orbBlast(p.x, p.y, p.dmg * 0.85, p.splash || 1.7);
        else this.spawnParts(p.x - p.vx * dt, p.y - p.vy * dt, 5, null, 1.4, "spark", p.rgb || (p.player ? "138,216,255" : "255,138,80"));
        // rocket can damage breakable wall it hit
        if (p.rocket) {
          const bwx = (p.x) | 0, bwy = (p.y) | 0;
          const bwk = bwy * 1000 + bwx;
          if (this.L.breakables[bwk]) this.damageBreakable(bwk);
        }
        this.projs.splice(i, 1); continue;
      }
      if (p.player) {
        let hit = false;
        const targets = this.hitscanTargets();
        for (let t = 0; t < targets.length; t++) {
          const tg = targets[t];
          const hitR = tg.r + (p.bfg ? 0.35 : p.orb ? 0.22 : 0.12);
          if (Math.hypot(tg.x - p.x, tg.y - p.y) < hitR) {
            if (p.bfg)    this.bfgBlast(p.x, p.y, p.dmg, p.splash || 2.5);
            else if (p.rocket) this.rocketBlast(p.x, p.y, p.dmg, p.splash || 2.2);
            else if (p.orb) this.orbBlast(p.x, p.y, p.dmg, p.splash || 1.7);
            else if (tg.e) { this._allyDmg = !!p.ally; this.damageEnemy(tg.e, p.dmg); this._allyDmg = false; }
            else { tg.b.hp = 0; this.explodeBarrel(tg.b); }
            hit = true; break;
          }
        }
        if (hit) {
          if (!p.bfg && !p.rocket && !p.orb) this.spawnParts(p.x, p.y, 5, null, 1.4, "spark", p.rgb || "138,216,255");
          this.projs.splice(i, 1);
        }
      } else if (Math.hypot(this.px - p.x, this.py - p.y) < 0.38) {
        this.hurtPlayer(p.dmg | 0, p.x - p.vx, p.y - p.vy);
        this.projs.splice(i, 1);
      }
    }

    // particles: drift, drag, and gravity down to the floor
    const drag = Math.pow(0.92, dt * 60);
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life += dt;
      if (p.life >= p.max) { this.parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= drag; p.vy *= drag;
      if (p.grav || p.vz) {
        p.vz -= p.grav * dt; p.z += p.vz * dt;
        if (p.z < -0.47) { p.z = -0.47; p.vz = 0; p.vx *= 0.6; p.vy *= 0.6; }
        else if (p.z > 0.47) { p.z = 0.47; p.vz = 0; }
      }
    }

    // blasts, tracers, floating numbers and damage arrows all just age out
    for (let i = this.fx.length - 1; i >= 0; i--) { const f = this.fx[i]; f.t += dt; if (f.t >= f.max) this.fx.splice(i, 1); }
    for (let i = this.tracers.length - 1; i >= 0; i--) { const tr = this.tracers[i]; tr.t += dt; if (tr.t >= tr.max) this.tracers.splice(i, 1); }
    for (let i = this.floaters.length - 1; i >= 0; i--) { const f = this.floaters[i]; f.t += dt; if (f.t >= f.max) this.floaters.splice(i, 1); }
    for (let i = this.hurtDirs.length - 1; i >= 0; i--) { const h = this.hurtDirs[i]; h.t -= dt; if (h.t <= 0) this.hurtDirs.splice(i, 1); }

    // exit (needs keycard)
    const tx = this.px | 0, ty = this.py | 0;
    const near = [[1,0],[-1,0],[0,1],[0,-1]];
    for (let i = 0; i < 4; i++) {
      if (this.wallAt(tx + near[i][0], ty + near[i][1]) === 5) {
        if (this.keycards.red) { this.finishLevel(); }
        else if (this.msgT <= 0) { this.say("THE EXIT NEEDS THE RED KEYCARD", 1.6); SFX.nokey(); }
        break;
      }
    }
  };
  Game.prototype.stepEnemy = function (e, ux, uy, dt) {
    const s = e.cfg.sp * dt, R = 0.3;
    const nx = e.x + ux * s, ny = e.y + uy * s;
    // wraiths phase through walls; everyone else opens doors by bumping them
    if (e.cfg.ghost) { e.x = nx; e.y = ny; return; }
    this.bumpDoors(nx, e.y, false); this.bumpDoors(e.x, ny, false);
    if (!this.solidAt(nx + (nx > e.x ? R : -R), e.y)) e.x = nx;
    if (!this.solidAt(e.x, ny + (ny > e.y ? R : -R))) e.y = ny;
  };

  // ---- sticky mines ----
  Game.prototype.dropMine = function () {
    if (this.mineCount <= 0) { this.say("NO MINES. FIND A MINE PACK", 1.0); SFX.empty(); return; }
    if (this.mines.length >= 5) { this.say("MINE LIMIT REACHED (5)", 1.0); return; }
    this.mineCount--;
    this.mines.push({ x: this.px, y: this.py, arm: 0.6, life: 8, blink: 0 });
    SFX.switch(); this.say("MINE DEPLOYED", 0.8);
    this.spawnParts(this.px, this.py, 4, "#c9333f", 0.8);
  };
  Game.prototype.explodeMine = function (m) {
    const R = 2.0, dmg = 70;
    this.addBoom(m.x, m.y, 1.6, "255,150,60");
    this.spawnParts(m.x, m.y, 22, "#ff8a50", 3.2, "spark");
    this.spawnParts(m.x, m.y, 8, "#ffd75e", 2.2, "ember");
    this.spawnParts(m.x, m.y, 5, null, 1.2, "smoke", "70,70,78");
    this.shake = Math.max(this.shake, 0.4); SFX.boom();
    for (let i = 0; i < this.L.enemies.length; i++) {
      const e = this.L.enemies[i];
      if (e.state === "dead") continue;
      const d = Math.hypot(e.x - m.x, e.y - m.y);
      if (d < R) this.damageEnemy(e, dmg * (1 - d / R));
    }
    const pd = Math.hypot(this.px - m.x, this.py - m.y);
    if (pd < R * 0.7) this.hurtPlayer(((dmg * 0.35) * (1 - pd / (R * 0.7))) | 0, m.x, m.y);
    for (let i = 0; i < this.L.barrels.length; i++) {
      const b = this.L.barrels[i];
      if (!b.dead && Math.hypot(b.x - m.x, b.y - m.y) < R) { b.hp = 0; this.explodeBarrel(b); }
    }
  };
  Game.prototype.updateMines = function (dt) {
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.blink += dt;
      if (m.arm > 0) { m.arm -= dt; continue; }
      m.life -= dt;
      let boom = m.life <= 0;
      if (!boom) {
        for (let j = 0; j < this.L.enemies.length; j++) {
          const e = this.L.enemies[j];
          if (e.state !== "dead" && Math.hypot(e.x - m.x, e.y - m.y) < 1.2) { boom = true; break; }
        }
      }
      if (boom) { this.explodeMine(m); this.mines.splice(i, 1); }
    }
  };

  // ---- co-op ghost ally (wraith) ----
  Game.prototype.updateAlly = function (dt) {
    const al = this.ally; if (!al) return;
    al.animT += dt * 3;
    // follow the player, keeping a small standoff distance
    const fx = this.px - al.x, fy = this.py - al.y, fd = Math.hypot(fx, fy) || 1;
    if (fd > 1.4) { const s = 3.4 * dt; al.x += (fx / fd) * s; al.y += (fy / fd) * s; }
    // auto-fire weak plasma at the nearest visible enemy every 1.2s
    al.cd = Math.max(0, al.cd - dt);
    if (al.cd <= 0) {
      let best = null, bd = 9;
      for (let i = 0; i < this.L.enemies.length; i++) {
        const e = this.L.enemies[i];
        if (e.state === "dead" || e.asleep) continue;
        const d = Math.hypot(e.x - al.x, e.y - al.y);
        if (d < bd && this.los(al.x, al.y, e.x, e.y)) { best = e; bd = d; }
      }
      if (best) {
        al.cd = 1.2;
        const a = Math.atan2(best.y - al.y, best.x - al.x);
        this.projs.push({ x: al.x + Math.cos(a) * 0.4, y: al.y + Math.sin(a) * 0.4,
                          vx: Math.cos(a) * 9, vy: Math.sin(a) * 9, player: true, ally: true, dmg: 12 });
      }
    }
  };

  // ---- crushers ----
  Game.prototype.updateCrushers = function (dt) {
    if (!this.L.crushers || !this.L.crushers.length) return;
    for (let i = 0; i < this.L.crushers.length; i++) {
      const c = this.L.crushers[i];
      c.phase = (c.phase + dt) % 2.5;          // ~2.5s cycle
      const slam = c.phase < 0.4;              // ~0.4s danger window
      c.drop = slam ? (1 - c.phase / 0.4) : Math.max(0, c.drop - dt * 3);
      if (slam && !c.hit && (this.px | 0) === c.cx && (this.py | 0) === c.cy) {
        c.hit = true;
        this.hurtPlayer((25 * DIFF_MUL[diff]) | 0);
        this.shake = Math.max(this.shake, 0.5); SFX.boom();
        this.spawnParts(c.x, c.y, 10, "#888", 2.0);
      }
      if (!slam) c.hit = false;
      // warn when standing under a crusher that is about to slam
      if (!slam && c.phase > 2.1 && (this.px | 0) === c.cx && (this.py | 0) === c.cy && this.msgT <= 0) {
        this.say("CRUSHER! MOVE!", 0.6);
      }
    }
  };

  // ---- lifts (paired teleport pads with a black flash) ----
  Game.prototype.updateLifts = function (dt) {
    if (!this.L.lifts || !this.L.lifts.length || this.teleCd > 0) return;
    for (let i = 0; i < this.L.lifts.length; i++) {
      const lf = this.L.lifts[i];
      if (!lf.dest) continue;
      if (Math.abs(this.px - lf.x) < 0.5 && Math.abs(this.py - lf.y) < 0.5) {
        this.px = lf.dest.x + 0.5; this.py = lf.dest.y + 0.5;
        this.teleCd = 1.0; this.liftFlash = 0.45;
        SFX.teleport(); this.announce("LIFT", "#8ad8ff");
        break;
      }
    }
  };

  // ---- level completion / grade / unlocks ----
  Game.prototype.finishLevel = function () {
    this.mode = "inter";
    const grade = this.computeGrade();
    // unlock: A/S beating a level grants bonus starting shells + best-grade record
    const u = this.unlocks;
    if (GRADE_RANK[grade] > GRADE_RANK[u.bestGrade]) u.bestGrade = grade;
    if (grade === "A" || grade === "S") u.shellsBonus = Math.max(u.shellsBonus, 5);
    u.runs = (u.runs || 0) + 1;
    saveUnlocks(u);
    this.announce("LEVEL CLEARED  ·  GRADE " + grade, grade === "S" ? "#ffd75e" : "#88ff88");
  };
  Game.prototype.computeGrade = function () {
    const killPct = this.kills / Math.max(1, this.L.totKills);
    const secPct = this.secretsFound / Math.max(1, this.L.totSecrets || 1);
    const timePct = this.time / Math.max(1, this.L.par);
    // blended score: kills 55%, secrets 20%, time 25%
    const s = killPct * 0.55 + secPct * 0.20 + (timePct <= 1 ? 0.25 : Math.max(0, 0.25 - (timePct - 1) * 0.18));
    if (s >= 0.92 && killPct >= 0.9 && timePct <= 1.15) return "S";
    if (s >= 0.75) return "A";
    if (s >= 0.55) return "B";
    return "C";
  };

  // ---- ending cinematic ----
  Game.prototype.startCinematic = function () {
    this.mode = "cine"; this.cineT = 0; this.cineStart = performance.now();
    if (this.score > this.hi) { this.hi = this.score; try { localStorage.setItem("rvdw-inferno-hi", String(this.hi)); } catch (e) {} }
    // full campaign clear unlocks the gold pistol skin
    const u = this.unlocks; u.pistolSkin = true; saveUnlocks(u);
    SFX.roar();
  };
  Game.prototype.endCinematic = function () { this.doWin(); };

  // ============================ RENDER ============================
  Game.prototype.render = function () {
    const g = this.ctx;
    if (this.mode === "title") { this.renderTitle(g); return; }
    if (this.mode === "editor") { this.renderEditor(g); return; }
    if (this.mode === "cine") { this.renderCinematic(g); return; }

    this.collectLights();
    const Ls = this.lights, nL = Ls.length;
    const pad = 14 * SCALE;
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 7 * SCALE : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 5 * SCALE : 0;
    const bobY = Math.sin(this.bob * 2) * this.bobAmt * 1.2 * SCALE;   // head bob
    g.save();
    // recoil pushes the whole view down for a moment (the muzzle climbs)
    g.translate(shakeX | 0, (shakeY + bobY + this.viewKick * SCALE) | 0);

    // perspective-textured floor & ceiling (true Doom-style floor casting)
    this.renderFloorCast(g, pad);

    // walls
    const L = this.L;
    const colY = this.colY, colH = this.colH, colHX = this.colHX, colHY = this.colHY;
    let lastFog = -1;
    for (let x = 0; x < W; x++) {
      const cam = 2 * x / W - 1;
      const rdx = this.dx + this.plx * cam;
      const rdy = this.dy + this.ply * cam;
      let mapX = this.px | 0, mapY = this.py | 0;
      const ddx = Math.abs(1 / (rdx || 1e-9)), ddy = Math.abs(1 / (rdy || 1e-9));
      let stepX, stepY, sdx, sdy;
      if (rdx < 0) { stepX = -1; sdx = (this.px - mapX) * ddx; } else { stepX = 1; sdx = (mapX + 1 - this.px) * ddx; }
      if (rdy < 0) { stepY = -1; sdy = (this.py - mapY) * ddy; } else { stepY = 1; sdy = (mapY + 1 - this.py) * ddy; }
      let hit = 0, side = 0, guard = 0;
      while (!hit && guard++ < 96) {
        if (sdx < sdy) { sdx += ddx; mapX += stepX; side = 0; } else { sdy += ddy; mapY += stepY; side = 1; }
        if (mapY < 0 || mapY >= L.h || mapX < 0 || mapX >= L.w) { hit = 1; break; }
        const v = L.map[mapY][mapX];
        if (v > 0) {
          if (v === 6 || v === 7 || v === 8 || v === 10 || v === 11) {
            const dr = L.doors[mapY * 1000 + mapX];
            const o = dr ? dr.open : 0;
            const pd = side === 0 ? (mapX - this.px + (1 - stepX) / 2) / (rdx || 1e-9)
                                  : (mapY - this.py + (1 - stepY) / 2) / (rdy || 1e-9);
            let wx = side === 0 ? this.py + pd * rdy : this.px + pd * rdx; wx -= wx | 0;
            const pan = 0.5 * (1 - o);
            if (wx > pan && wx < 1 - pan) continue;
            hit = v === 8 ? 1 : v; // secrets look like brick until open
          } else hit = v;
        }
      }
      const dist = side === 0 ? (mapX - this.px + (1 - stepX) / 2) / (rdx || 1e-9)
                              : (mapY - this.py + (1 - stepY) / 2) / (rdy || 1e-9);
      const d = Math.max(0.04, dist);
      this.zbuf[x] = d;
      const lh = (VIEW_H / d) | 0;
      const drawY = (VIEW_H - lh) / 2;
      let wallX = side === 0 ? this.py + d * rdy : this.px + d * rdx;
      wallX -= wallX | 0;
      let texX = (wallX * TEX) | 0;
      if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) texX = TEX - texX - 1;
      const texSet = side === 1 ? this.tex.dark : this.tex.light;
      const t = texSet[hit] || texSet[1];
      g.drawImage(t, texX, 0, 1, TEX, x, drawY, 1, lh);
      // remember where this column landed: the light pass and fog reuse it
      const cy0 = drawY < 0 ? 0 : drawY, ch = lh > VIEW_H ? VIEW_H : lh;
      colY[x] = cy0; colH[x] = ch;
      colHX[x] = this.px + d * rdx; colHY[x] = this.py + d * rdy;
      const fi = fogIndex(d);
      if (fi > 0) {
        if (fi !== lastFog) { g.fillStyle = FOG_STYLE[fi]; lastFog = fi; }
        g.fillRect(x, cy0, 1, ch);
      }
    }

    // dynamic light on the walls: every light adds its colour to the columns
    // it reaches, in 2px strips, with at most one style change per brightness step
    if (nL) {
      g.globalCompositeOperation = "lighter";
      for (let li = 0; li < nL; li++) {
        const l = Ls[li], st = lightStyles(l.rgb);
        let last = -1;
        for (let x = 0; x < W; x += 2) {
          const ddx = colHX[x] - l.x, ddy = colHY[x] - l.y, dd = ddx * ddx + ddy * ddy;
          if (dd >= l.r2) continue;
          let a = 1 - dd / l.r2; a = a * a * l.k;
          const lv = (a * 16) | 0;
          if (lv <= 0) continue;
          if (lv !== last) { g.fillStyle = st[lv]; last = lv; }
          g.fillRect(x, colY[x], 2, colH[x]);
        }
      }
      g.globalCompositeOperation = "source-over";
    }

    const invDet = 1 / (this.plx * this.dy - this.dx * this.ply);

    // ---- glowing floor pads: teleporters, lifts, and the hazard tiles ----
    // (a squashed glow lying on the floor, plus a faint beam for the pads)
    g.globalCompositeOperation = "lighter";
    const padGlow = (wx, wy, rgb, pulse, beam) => {
      const rx = wx - this.px, ry = wy - this.py;
      const trX = invDet * (this.dy * rx - this.dx * ry);
      const trY = invDet * (-this.ply * rx + this.plx * ry);
      if (trY <= 0.25 || trY > 11) return;
      const sx = (W / 2) * (1 + trX / trY);
      if (sx < -60 || sx >= W + 60) return;
      const zi = sx < 0 ? 0 : sx >= W ? W - 1 : sx | 0;
      if (this.zbuf[zi] <= trY - 0.4) return;
      const unit = VIEW_H / trY, R = unit * 0.5;
      const yF = VIEW_H / 2 + unit * 0.5;
      const spr = glowSprite(rgb);
      g.globalAlpha = (0.35 + 0.3 * pulse) * Math.min(1, 9 / (trY * trY + 1) + 0.25);
      g.drawImage(spr, sx - R, yF - R * 0.34, R * 2, R * 0.68);
      if (beam) {
        g.globalAlpha *= 0.5;
        g.drawImage(spr, sx - R * 0.3, yF - unit * 0.95, R * 0.6, unit * 0.95);
      }
    };
    if (L.telepads) for (let i = 0; i < L.telepads.length; i++) {
      const tp = L.telepads[i];
      padGlow(tp.x, tp.y, tp.kind === "@" ? "204,136,255" : "136,204,255", 0.5 + 0.5 * Math.sin(this.time * 4 + i), true);
    }
    if (L.lifts) for (let i = 0; i < L.lifts.length; i++) {
      const lf = L.lifts[i];
      padGlow(lf.x, lf.y, lf.kind === "<" ? "99,217,122" : "90,160,232", 0.5 + 0.5 * Math.sin(this.time * 5 + i), true);
    }
    if (L.hazards) {
      const hz = this.hazardHot ? "255,110,40" : "110,220,70";
      for (let i = 0; i < L.hazards.length; i++) {
        const h = L.hazards[i];
        if (Math.abs(h.x - this.px) + Math.abs(h.y - this.py) > 12) continue;
        padGlow(h.x, h.y, hz, 0.5 + 0.5 * Math.sin(this.time * 2.2 + i * 1.7), false);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";

    // ---- billboards (enemies, barrels, items) far→near ----
    const spr = [];
    for (let i = 0; i < L.enemies.length; i++) {
      const e = L.enemies[i];
      spr.push({ x: e.x, y: e.y, e: e, d: dist2(e.x - this.px, e.y - this.py) });
    }
    for (let i = 0; i < L.barrels.length; i++) {
      const b = L.barrels[i];
      if (!b.dead) spr.push({ x: b.x, y: b.y, barrel: true, d: dist2(b.x - this.px, b.y - this.py) });
    }
    for (let i = 0; i < (L.props || []).length; i++) {
      const p = L.props[i];
      spr.push({ x: p.x, y: p.y, prop: p.kind, d: dist2(p.x - this.px, p.y - this.py) });
    }
    for (let i = 0; i < L.items.length; i++) {
      const it = L.items[i];
      spr.push({ x: it.x, y: it.y, kind: it.kind, d: dist2(it.x - this.px, it.y - this.py) });
    }
    for (let i = 0; i < this.mines.length; i++) {
      const m = this.mines[i];
      spr.push({ x: m.x, y: m.y, mine: m, d: dist2(m.x - this.px, m.y - this.py) });
    }
    if (this.ally) spr.push({ x: this.ally.x, y: this.ally.y, ally: this.ally, d: dist2(this.ally.x - this.px, this.ally.y - this.py) });
    spr.sort(function (a, b) { return b.d - a.d; });

    const s2 = this.sctx;
    for (let s = 0; s < spr.length; s++) {
      const sp = spr[s];
      const rx = sp.x - this.px, ry = sp.y - this.py;
      const trX = invDet * (this.dy * rx - this.dx * ry);
      const trY = invDet * (-this.ply * rx + this.plx * ry);
      if (trY <= 0.1) continue;
      const sx = ((W / 2) * (1 + trX / trY)) | 0;
      let size = Math.abs((VIEW_H / trY) | 0);
      let img, yOff = 0, alpha = 1, flash = 0, wind = 0, windRgb = null;
      if (sp.e) {
        const e = sp.e;
        const frames = this.spr(e.type);
        img = e.state === "dead" ? frames[4]
            : e.state === "pain" ? frames[3]
            : e.state === "attack" ? frames[2]
            : frames[(e.animT | 0) % 2];
        const unit = size;                                   // one wall height at this distance
        size = (size * e.cfg.scale) | 0;
        // feet on the floor whatever the size; ghosts and drifters hang in the air
        yOff = (unit - size) / 2;
        if (e.state !== "dead") {
          if (e.cfg.ghost) {
            alpha = 0.62 + 0.2 * Math.sin(e.blink * 6);      // spectral shimmer
            yOff -= unit * (0.15 + 0.04 * Math.sin(e.blink * 3));
          } else if (e.cfg.hover) {
            yOff -= unit * (e.cfg.hover + 0.025 * Math.sin(this.time * 2.4 + e.x * 3));
          }
        }
        if (e.hitT > 0) flash = Math.min(1, e.hitT / 0.1);
        if (e.wind > 0 && e.state !== "dead") { wind = e.wind; windRgb = PROJ_RGB[e.type] || "255,138,80"; }
      } else if (sp.ally) {
        // co-op wraith ally: translucent cyan billboard
        const fr = this.spr("wraith");
        img = fr[(sp.ally.animT | 0) % 2];
        size = (size * 0.9) | 0;
        alpha = 0.5 + 0.15 * Math.sin(sp.ally.animT * 2);
        yOff = -size * 0.08;
      } else if (sp.mine) {
        img = this.items.mineFloor;
        size = (size * 0.45) | 0;
        yOff = size * 0.55;
        if (sp.mine.arm <= 0 && Math.sin(sp.mine.blink * 10) > 0) alpha = 0.6; // armed blink
      } else if (sp.barrel) {
        img = this.items.B;
        size = (size * 0.8) | 0;
        yOff = size * 0.12;
      } else if (sp.prop) {
        img = this.items[sp.prop];
        if (!img) continue;
        const sc = sp.prop === "t" ? 1.15 : sp.prop === "f" ? 0.85 : 0.9;
        size = (size * sc) | 0;
        yOff = size * (sp.prop === "t" ? 0.05 : 0.14);
      } else {
        img = this.items[sp.kind];
        if (!img) continue;
        size = (size * 0.72) | 0;
        // pickups hover and bob so they read as "take me"
        yOff = size * (0.14 + 0.03 * Math.sin(this.time * 3 + sp.x * 2.1 + sp.y));
      }
      const y0 = ((VIEW_H - size) / 2 + yOff) | 0;
      const x0 = sx - (size >> 1);
      if (x0 >= W || x0 + size <= 0) continue;

      // Distance fog, the strongest nearby light, and the white hit flash are
      // baked into one scratch tile, then the tile is sliced into columns.
      let fogI = fogIndex(trY), la = 0, lrgb = null;
      for (let i = 0; i < nL; i++) {
        const l = Ls[i];
        const ddx = sp.x - l.x, ddy = sp.y - l.y, dd = ddx * ddx + ddy * ddy;
        if (dd < l.r2) { let a = 1 - dd / l.r2; a = a * a * l.k; if (a > la) { la = a; lrgb = l.rgb; } }
      }
      if (la > 0) fogI = (fogI * (1 - Math.min(1, la * 1.5))) | 0;
      let src = img, sw = img.width;                       // monsters and items are different sizes
      if (fogI > 1 || la > 0.08 || flash > 0) {
        s2.globalCompositeOperation = "copy"; s2.globalAlpha = 1;
        s2.drawImage(img, 0, 0, SPR, SPR);
        s2.globalCompositeOperation = "source-atop";
        if (fogI > 1) { s2.fillStyle = FOG_STYLE[fogI]; s2.fillRect(0, 0, SPR, SPR); }
        if (la > 0.08) { s2.fillStyle = lightStyles(lrgb)[Math.min(16, (la * 14) | 0)]; s2.fillRect(0, 0, SPR, SPR); }
        if (flash > 0) { s2.globalAlpha = flash * 0.85; s2.fillStyle = "#fff"; s2.fillRect(0, 0, SPR, SPR); s2.globalAlpha = 1; }
        src = this.scv; sw = SPR;
      }

      const colW = Math.max(1, (size / 48) | 0); // finer strips = cleaner wall clipping
      if (alpha < 1) g.globalAlpha = alpha;
      for (let cx = Math.max(0, x0); cx < Math.min(W, x0 + size); cx += colW) {
        if (this.zbuf[cx] <= trY) continue;
        const u = ((cx - x0) / size) * sw;
        g.drawImage(src, u, 0, Math.max(1, (colW / size) * sw), sw, cx, y0, colW, size);
      }
      if (alpha < 1) g.globalAlpha = 1;

      // a caster about to fire: its shot gathers in front of it first
      if (wind > 0 && sx >= 0 && sx < W && this.zbuf[sx] > trY) {
        const wr = size * (0.1 + 0.2 * wind);
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.35 + 0.65 * wind;
        g.drawImage(glowSprite(windRgb), sx - wr, y0 + size * 0.44 - wr, wr * 2, wr * 2);
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
      }
    }

    // ---- solid particles first: blood, debris, smoke ----
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      if (p.kind !== "chunk" && p.kind !== "smoke") continue;
      const rx = p.x - this.px, ry = p.y - this.py;
      const trX = invDet * (this.dy * rx - this.dx * ry);
      const trY = invDet * (-this.ply * rx + this.plx * ry);
      if (trY <= 0.1) continue;
      const sx = (W / 2) * (1 + trX / trY);
      if (sx < 0 || sx >= W || this.zbuf[sx | 0] <= trY) continue;
      const unit = VIEW_H / trY, k = p.life / p.max;
      const sy = VIEW_H / 2 - p.z * unit;
      if (p.kind === "smoke") {
        const r = Math.max(2, p.sz * unit * (1 + k * 1.6));
        g.globalAlpha = 0.34 * (1 - k);
        g.drawImage(glowSprite(p.rgb || "110,112,120"), sx - r, sy - r, r * 2, r * 2);
      } else {
        const r = Math.max(1, p.sz * unit);
        g.globalAlpha = 1 - k * k;
        g.fillStyle = p.color;
        g.fillRect(sx - r / 2, sy - r / 2, r, r);
      }
    }
    g.globalAlpha = 1;

    // ---- everything that glows is added on top: shots, blasts, sparks, tracers ----
    g.globalCompositeOperation = "lighter";
    const horizon = VIEW_H / 2;
    for (let i = 0; i < this.projs.length; i++) {
      const p = this.projs[i];
      const rx = p.x - this.px, ry = p.y - this.py;
      const trX = invDet * (this.dy * rx - this.dx * ry);
      const trY = invDet * (-this.ply * rx + this.plx * ry);
      if (trY <= 0.1) continue;
      const sx = (W / 2) * (1 + trX / trY);
      if (sx < 0 || sx >= W || this.zbuf[sx | 0] <= trY) continue;
      const scale = p.bfg ? 0.09 : p.orb ? 0.07 : p.rocket ? 0.05 : 0.041;
      const r = Math.max(2, (VIEW_H * scale) / trY);
      const gl = glowSprite(p.rgb || (p.player ? "138,216,255" : "255,138,80"));
      const pulse = p.bfg || p.orb ? 1 + 0.12 * Math.sin(this.time * 30) : 1;
      const R = r * 3.4 * pulse;
      g.globalAlpha = 0.9;
      g.drawImage(gl, sx - R, horizon - R, R * 2, R * 2);          // halo
      const Rc = r * 1.5;
      g.globalAlpha = 1;
      g.drawImage(gl, sx - Rc, horizon - Rc, Rc * 2, Rc * 2);      // hot core
    }
    for (let i = 0; i < this.fx.length; i++) {
      const f = this.fx[i];
      const rx = f.x - this.px, ry = f.y - this.py;
      const trX = invDet * (this.dy * rx - this.dx * ry);
      const trY = invDet * (-this.ply * rx + this.plx * ry);
      if (trY <= 0.15) continue;
      const sx = (W / 2) * (1 + trX / trY);
      if (sx < -200 || sx >= W + 200) continue;
      const zi = sx < 0 ? 0 : sx >= W ? W - 1 : sx | 0;
      if (this.zbuf[zi] <= trY - 0.5) continue;
      const e = f.t / f.max, unit = VIEW_H / trY;
      const R = unit * f.r * (0.3 + 0.75 * (1 - (1 - e) * (1 - e)));
      const gl = glowSprite(f.rgb);
      g.globalAlpha = (1 - e) * (1 - e);
      g.drawImage(gl, sx - R, horizon - R, R * 2, R * 2);
      if (e < 0.45) {                                               // white-hot centre at first
        const Rc = R * 0.55;
        g.globalAlpha = 1 - e / 0.45;
        g.drawImage(glowSprite("255,255,255"), sx - Rc, horizon - Rc, Rc * 2, Rc * 2);
      }
    }
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      if (p.kind === "chunk" || p.kind === "smoke") continue;
      const rx = p.x - this.px, ry = p.y - this.py;
      const trX = invDet * (this.dy * rx - this.dx * ry);
      const trY = invDet * (-this.ply * rx + this.plx * ry);
      if (trY <= 0.1) continue;
      const sx = (W / 2) * (1 + trX / trY);
      if (sx < 0 || sx >= W || this.zbuf[sx | 0] <= trY) continue;
      const unit = VIEW_H / trY;
      const r = Math.max(1.5, p.sz * unit * 1.6);
      g.globalAlpha = 1 - p.life / p.max;
      g.drawImage(glowSprite(p.rgb), sx - r, horizon - p.z * unit - r, r * 2, r * 2);
    }
    // bullet tracers: a quick streak from the muzzle to wherever the shot landed
    if (this.tracers.length) {
      g.lineCap = "round";
      const mx = this.muzX || W / 2, my = this.muzY || VIEW_H * 0.78;
      for (let i = 0; i < this.tracers.length; i++) {
        const tr = this.tracers[i];
        const rx = tr.x - this.px, ry = tr.y - this.py;
        const trX = invDet * (this.dy * rx - this.dx * ry);
        const trY = invDet * (-this.ply * rx + this.plx * ry);
        if (trY <= 0.2) continue;
        const sx = (W / 2) * (1 + trX / trY);
        const a = 1 - tr.t / tr.max;
        g.globalAlpha = a * 0.75;
        g.strokeStyle = "#ffe9b0";
        g.lineWidth = Math.max(1, SCALE * (0.4 + a));
        g.beginPath();
        g.moveTo(mx + (sx - mx) * 0.12, my + (horizon - my) * 0.12);
        g.lineTo(sx, horizon);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";

    // ---- floating numbers: damage dealt and points scored ----
    if (this.floaters.length) {
      g.textAlign = "center"; g.textBaseline = "middle";
      for (let i = 0; i < this.floaters.length; i++) {
        const f = this.floaters[i];
        const rx = f.x - this.px, ry = f.y - this.py;
        const trX = invDet * (this.dy * rx - this.dx * ry);
        const trY = invDet * (-this.ply * rx + this.plx * ry);
        if (trY <= 0.3) continue;
        const sx = (W / 2) * (1 + trX / trY);
        if (sx < 0 || sx >= W || this.zbuf[sx | 0] <= trY - 0.3) continue;
        const k = f.t / f.max;
        const sy = horizon - (0.12 + k * 0.5 + (f.big ? 0.18 : 0)) * (VIEW_H / trY) + f.ox * SCALE;
        const fs = Math.max(8, Math.min(22, (f.big ? 11 : 8) * SCALE * Math.min(1.4, 3 / (trY + 1.2)) * 1.6)) | 0;
        g.font = "bold " + fs + "px monospace";
        g.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        g.fillStyle = "rgba(0,0,0,0.75)";
        g.fillText(f.txt, sx + SCALE, sy + SCALE);
        g.fillStyle = f.col;
        g.fillText(f.txt, sx, sy);
      }
      g.globalAlpha = 1;
    }

    // ---- crusher slam overlay (dark ceiling bar drops when a near crusher fires)
    if (this.L.crushers && this.L.crushers.length) {
      let maxDrop = 0;
      for (let i = 0; i < this.L.crushers.length; i++) {
        const c = this.L.crushers[i];
        if (c.drop > 0 && Math.hypot(c.x - this.px, c.y - this.py) < 3) maxDrop = Math.max(maxDrop, c.drop);
      }
      if (maxDrop > 0) {
        g.fillStyle = "rgba(10,8,8," + (0.5 * maxDrop).toFixed(2) + ")";
        g.fillRect(0, -pad, W, (VIEW_H * 0.5 * maxDrop + pad) | 0);
      }
    }

    // muzzle light: a soft bloom low in the frame (the real lighting is above)
    if (this.muzzle > 0) {
      g.globalAlpha = Math.min(1, this.muzzle * 9) * 0.55;
      const mr = VIEW_H * 0.9;
      g.drawImage(MUZZ_GLOW, W / 2 - mr, VIEW_H * 0.75 - mr, mr * 2, mr * 2);
      g.globalAlpha = 1;
    }

    this.renderGun(g);
    g.restore(); // shake + recoil

    // vignette (cached gradient - one fill)
    g.fillStyle = this.vig; g.fillRect(0, 0, W, VIEW_H);

    // low health: the edges of the screen throb red in time with a heartbeat
    if (this.hp <= 30 && this.mode === "play") {
      const beat = Math.pow(Math.max(0, Math.sin(this.time * (this.hp <= 15 ? 7.5 : 5.5))), 3);
      g.globalAlpha = 0.35 + 0.5 * beat;
      g.fillStyle = this.vigRed; g.fillRect(0, 0, W, VIEW_H);
      g.globalAlpha = 1;
    }

    // flashes + berserk vignette
    if (this.dmgFlash > 0) { g.fillStyle = "rgba(200,30,30," + (this.dmgFlash * 0.4).toFixed(2) + ")"; g.fillRect(0, 0, W, VIEW_H); }
    if (this.pickFlash > 0) { g.fillStyle = "rgba(255,240,180," + (this.pickFlash * 0.22).toFixed(2) + ")"; g.fillRect(0, 0, W, VIEW_H); }
    if (this.berserkT > 0) { g.fillStyle = "rgba(160,0,0," + Math.min(0.22, this.berserkT * 0.025).toFixed(3) + ")"; g.fillRect(0, 0, W, VIEW_H); }
    if (this.liftFlash > 0) { g.fillStyle = "rgba(0,0,0," + Math.min(1, this.liftFlash * 2).toFixed(2) + ")"; g.fillRect(0, 0, W, VIEW_H); }

    // weather: drifting motes that suit the level (spores, embers, ash)
    const theme = this.L && this.L.theme;
    if (theme === "swamp" || theme === "foundry" || theme === "throne") {
      const wt = this.time;
      const mote = glowSprite(theme === "swamp" ? "110,200,80" : theme === "foundry" ? "255,130,50" : "200,200,210");
      g.globalCompositeOperation = "lighter";
      for (let wi = 0; wi < 22; wi++) {
        const wx = ((wi * 97 + Math.sin(wt * 0.7 + wi) * 18) % W + W) % W;
        const rise = (wt * (9 + wi % 6) * SCALE + wi * 43) % VIEW_H;
        const wy = theme === "throne" ? rise : VIEW_H - rise;      // ash falls, the rest rises
        const ws = (2 + (wi % 3)) * SCALE;
        g.globalAlpha = 0.25 + 0.3 * Math.abs(Math.sin(wt * 1.3 + wi));
        g.drawImage(mote, wx - ws, wy - ws, ws * 2, ws * 2);
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }

    // dash: speed lines streak in from the edges
    if (this.dashT > 0 || this.lungeT > 0) {
      const dk = Math.min(1, Math.max(this.dashT, this.lungeT) / 0.14);
      g.strokeStyle = "rgba(200,230,255," + (0.35 * dk).toFixed(2) + ")";
      g.lineWidth = SCALE;
      g.beginPath();
      for (let i = 0; i < 18; i++) {
        const a = i * 0.349 + (this.flashSeed || 0) * 6;
        const ca = Math.cos(a), sa = Math.sin(a);
        g.moveTo(W / 2 + ca * W * 0.34, VIEW_H / 2 + sa * VIEW_H * 0.42);
        g.lineTo(W / 2 + ca * W * 0.62, VIEW_H / 2 + sa * VIEW_H * 0.78);
      }
      g.stroke();
    }

    // ---- crosshair, hit marker, damage direction (chrome space) ----
    g.save(); g.scale(SCALE, SCALE);
    const cx = BW / 2, cy = VIEW_B / 2;
    const gap = 3 + this.spread * 7;
    g.fillStyle = "rgba(0,0,0,0.5)";
    g.fillRect(cx - 1.5, cy - gap - 4.5, 3, 5); g.fillRect(cx - 1.5, cy + gap - 0.5, 3, 5);
    g.fillRect(cx - gap - 4.5, cy - 1.5, 5, 3); g.fillRect(cx + gap - 0.5, cy - 1.5, 5, 3);
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.fillRect(cx - 0.5, cy - gap - 4, 1, 4); g.fillRect(cx - 0.5, cy + gap, 1, 4);
    g.fillRect(cx - gap - 4, cy - 0.5, 4, 1); g.fillRect(cx + gap, cy - 0.5, 4, 1);
    g.fillRect(cx - 0.5, cy - 0.5, 1, 1);
    if (this.hitMark > 0 || this.killMark > 0) {
      const kill = this.killMark > 0;
      const hk = kill ? Math.min(1, this.killMark / 0.3) : Math.min(1, this.hitMark / 0.14);
      const r0 = 4 + (1 - hk) * 2, r1 = r0 + (kill ? 6 : 4);
      g.globalAlpha = hk;
      g.strokeStyle = kill ? "#ff5d52" : "#ffffff";
      g.lineWidth = kill ? 1.6 : 1.1;
      g.beginPath();
      g.moveTo(cx - r0, cy - r0); g.lineTo(cx - r1, cy - r1);
      g.moveTo(cx + r0, cy - r0); g.lineTo(cx + r1, cy - r1);
      g.moveTo(cx - r0, cy + r0); g.lineTo(cx - r1, cy + r1);
      g.moveTo(cx + r0, cy + r0); g.lineTo(cx + r1, cy + r1);
      g.stroke();
      g.globalAlpha = 1;
    }
    // which way did that hit come from? a red arc on that side of the crosshair
    for (let i = 0; i < this.hurtDirs.length; i++) {
      const h = this.hurtDirs[i];
      const rel = Math.atan2(h.y - this.py, h.x - this.px) - Math.atan2(this.dy, this.dx);
      const sa = rel - Math.PI / 2;                 // straight ahead = top of the ring
      g.globalAlpha = Math.min(1, h.t / 0.5) * 0.85;
      g.strokeStyle = "#ff3b30";
      g.lineWidth = 3;
      g.beginPath();
      g.arc(cx, cy, 44, sa - 0.3, sa + 0.3);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.restore();

    if (this.showMap) this.renderMap(g);
    this.renderBossBar(g);
    this.renderStatusStrip(g);
    this.renderHUD(g);

    // message
    const results = this.mode === "inter" || this.mode === "win";
    if (this.msgT > 0 && this.msg && !results) {
      g.save(); g.scale(SCALE, SCALE);
      g.font = "bold 10px monospace"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "rgba(0,0,0,.55)"; g.fillRect(0, 12, BW, 16);
      g.fillStyle = "#ffd75e"; g.fillText(this.msg, BW / 2, 20);
      g.restore();
    }

    // big centered announcer text (fades + pops) - dark plate so it stays readable
    if (this.bigT > 0 && this.bigMsg && !results) {
      g.save(); g.scale(SCALE, SCALE);
      const a = Math.min(1, this.bigT / 0.55);
      const pop = this.bigT > 1.9 ? (2.2 - this.bigT) / 0.3 : 1;
      const fs = 15 + pop * 3;
      g.globalAlpha = a;
      g.font = "bold " + fs.toFixed(0) + "px monospace";
      g.textAlign = "center"; g.textBaseline = "middle";
      const tw = Math.min(BW - 16, g.measureText(this.bigMsg).width + 24);
      g.fillStyle = "rgba(4,6,14,0.82)";
      g.fillRect((BW - tw) / 2, 46, tw, 22);
      g.strokeStyle = "rgba(255,215,94,0.35)"; g.lineWidth = 1;
      g.strokeRect((BW - tw) / 2 + 0.5, 46.5, tw - 1, 21);
      g.fillStyle = "#000"; g.fillText(this.bigMsg, BW / 2 + 1, 58);
      g.fillStyle = this.bigColor || "#ffd75e"; g.fillText(this.bigMsg, BW / 2, 57);
      g.globalAlpha = 1;
      g.restore();
    }

    // overlays
    if (this.mode === "pause") this.renderOverlay(g, "PAUSED", "#8ad8ff", "P or SPACE to resume");
    if (this.mode === "dead")  this.renderOverlay(g, "YOU DIED", "#ff5d52", "R or SPACE to retry  ·  score " + this.score);
    if (this.mode === "inter") this.renderTally(g, "LEVEL CLEARED!", this.levelIdx + 1 < LEVELS.length ? "SPACE for next level" : "SPACE to finish");
    if (this.mode === "win")   this.renderWin(g);
  };

  function dist2(a, b) { return a * a + b * b; }

  Game.prototype.renderGun = function (g) {
    const cur = this.cur, w = WEAPONS[cur], mz = GUN_MUZZLE[cur];
    const art = (cur === 0 && this.unlocks && this.unlocks.pistolSkin) ? this.guns.pistolGold : this.guns[cur];
    // Where the model sits: a walking bob, a sway against your turn, the
    // recoil, and the rise from below when it has just been drawn.
    const bobX = Math.sin(this.bob) * 3.2 * this.bobAmt;
    const bobY = Math.abs(Math.cos(this.bob)) * 2.6 * this.bobAmt;
    const kick = this.gunKick;
    const raise = this.raiseT > 0 ? Math.pow(this.raiseT / 0.22, 2) * 78 : 0;
    const cutting = w.melee && (this.fireCd > 0 || this.lungeT > 0);
    const shudder = cutting ? (Math.random() - 0.5) * 1.6 : 0;      // the saw fights you while it cuts
    const gx = BW / 2 + bobX - this.swayX * 7 + shudder;
    const gy = VIEW_B + 12 + bobY + kick * 9 + raise + (this.sprinting ? 7 : 0);
    const fit = 0.82;                                   // model scale: muzzle stays below the crosshair
    const sc = (1 + kick * 0.035) * fit;

    g.save(); g.scale(SCALE, SCALE);
    g.translate(gx, gy);
    g.rotate(this.swayX * 0.035 + (this.sprinting ? 0.05 : 0));
    g.scale(sc, sc);

    // muzzle flash, drawn under the model so the barrel overlaps its base
    if (this.muzzle > 0 && mz.flash) {
      const rgb = w.bfg ? "125,255,154" : w.rocket ? "255,150,60" : w.proj ? "138,216,255" : "255,214,140";
      const k = Math.min(1, this.muzzle / 0.09);
      const fs = mz.flash * (0.7 + 0.5 * k) * (0.85 + 0.3 * this.flashSeed);
      const star = flashSprite(rgb, w.proj ? 5 : 7);
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = Math.min(1, 0.35 + k);
      const n = cur === 1 ? 2 : 1;                                    // one per barrel
      for (let i = 0; i < n; i++) {
        g.save();
        g.translate(mz.x + (n === 2 ? (i ? 5.3 : -5.3) : 0), mz.y - fs * 0.18);
        g.rotate(this.flashSeed * 6.283 + i * 1.3);
        g.drawImage(star, -fs / 2, -fs / 2, fs, fs);
        g.restore();
      }
      g.globalAlpha = 0.6 * k;
      g.drawImage(glowSprite(rgb), mz.x - fs, mz.y - fs * 1.1, fs * 2, fs * 2);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }

    g.drawImage(art, -GUN_W / 2, -GUN_H, GUN_W, GUN_H);

    // ---- the parts that move ----
    if (cur === 2) {
      // plasma cells breathe, and surge when you fire
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = Math.min(1, 0.4 + 0.25 * Math.sin(this.time * 6) + Math.min(0.5, this.muzzle * 5));
      const gl = glowSprite("138,216,255");
      g.drawImage(gl, -20, -88, 17, 50);
      g.drawImage(gl, 3, -88, 17, 50);
      g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    } else if (cur === 3) {
      // BFG reactor: idles with a slow pulse and swells while it recharges
      const charge = this.fireCd > 0 ? Math.min(1, this.fireCd / w.rate) : 0;
      const r = 13 + 3 * Math.sin(this.time * 4.5) + charge * 7;
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = Math.min(1, 0.55 + 0.25 * Math.sin(this.time * 4.5) + charge * 0.4);
      g.drawImage(glowSprite("125,255,154"), -r, -62 - r, r * 2, r * 2);
      g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    } else if (cur === 4) {
      // chain teeth run up one side of the bar and down the other
      const run = (this.time * (cutting ? 95 : 12)) % 6;
      for (let i = 0; i < 10; i++) {
        const yl = -54 - i * 6 + run - 6, yr = -54 - i * 6 - run;
        if (yl < -52 && yl > -106) {
          const hw = 9.6 + (yl + 52) * 0.04615;
          g.fillStyle = i % 2 ? "#e4e8f2" : "#9aa2b6";
          g.fillRect(-hw - 1.7, yl, 2.3, 2.8);
        }
        if (yr < -52 && yr > -106) {
          const hw = 9.6 + (yr + 52) * 0.04615;
          g.fillStyle = i % 2 ? "#9aa2b6" : "#e4e8f2";
          g.fillRect(hw - 0.6, yr, 2.3, 2.8);
        }
      }
      if (cutting) {                                                  // sparks off the tip
        g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.8;
        g.drawImage(glowSprite("255,220,150"), -9 + Math.random() * 6, -116 + Math.random() * 6, 12, 12);
        g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
      }
    } else if (cur === 5) {
      // a rocket sits in the bore whenever the launcher is ready
      if (this.fireCd < 0.3 && (this.rockets || 0) > 0) {
        g.beginPath(); g.ellipse(0, -104.2, 6.2, 2.5, 0, 0, Math.PI * 2);
        g.fillStyle = "#ff7a22"; g.fill();
        g.beginPath(); g.ellipse(-1.6, -104.8, 2.2, 0.9, 0, 0, Math.PI * 2);
        g.fillStyle = "rgba(255,240,200,0.8)"; g.fill();
      }
    }
    g.restore();

    // tracers start here (device pixels, inside the same shake/recoil transform)
    this.muzX = (gx + mz.x * fit) * SCALE; this.muzY = (gy + mz.y * fit) * SCALE;
  };

  Game.prototype.renderMap = function (g) {
    g.save(); g.scale(SCALE, SCALE); // chrome space
    const L = this.L, sc = Math.min(4, ((BW * 0.36) / L.w) | 0) || 3;
    const mw = L.w * sc, mh = L.h * sc, ox = BW - mw - 6, oy = 6;
    g.fillStyle = "rgba(4,5,11,0.78)"; g.fillRect(ox - 3, oy - 3, mw + 6, mh + 6);
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      const v = L.map[y][x];
      if (!v) continue;
      g.fillStyle = v === 5 ? "#ffd75e"
                  : v === 7 ? "#ff6a5e"                    // red door
                  : v === 10 ? "#5aa0e8"                   // blue door
                  : v === 11 ? "#ffe14a"                   // yellow door
                  : v === 6 || v === 8 ? "rgba(138,216,255,0.7)"
                  : "rgba(150,175,230,0.5)";
      g.fillRect(ox + x * sc, oy + y * sc, sc, sc);
    }
    for (let i = 0; i < L.enemies.length; i++) {
      const e = L.enemies[i];
      if (e.state === "dead") continue;
      g.fillStyle = e.cfg.boss ? "#ff5d52" : "#c9333f";
      g.fillRect(ox + e.x * sc - 1, oy + e.y * sc - 1, e.cfg.boss ? 4 : 2, e.cfg.boss ? 4 : 2);
    }
    for (let i = 0; i < (L.hazards || []).length; i++) {
      const hz = L.hazards[i];
      g.fillStyle = "#44aa22";
      g.fillRect(ox + hz.x * sc - 1, oy + hz.y * sc - 1, 2, 2);
    }
    for (let i = 0; i < (L.telepads || []).length; i++) {
      const tp = L.telepads[i];
      g.fillStyle = "#cc88ff";
      g.fillRect(ox + tp.x * sc - 1, oy + tp.y * sc - 1, 2, 2);
    }
    for (let i = 0; i < L.items.length; i++) {
      const it = L.items[i];
      g.fillStyle = it.kind === "k" ? "#ffd75e" : it.kind === "Y" ? "#7dff9a" : it.kind === "n" ? "#88cc44" : it.kind === "m" ? "#ff7722" : it.kind === "v" ? "#4a9ad8" : "#8ad8ff";
      g.fillRect(ox + it.x * sc - 1, oy + it.y * sc - 1, 2, 2);
    }
    g.fillStyle = "#fff";
    g.fillRect(ox + this.px * sc - 1.5, oy + this.py * sc - 1.5, 3, 3);
    g.strokeStyle = "#fff"; g.lineWidth = 1;
    g.beginPath();
    g.moveTo(ox + this.px * sc, oy + this.py * sc);
    g.lineTo(ox + (this.px + this.dx * 1.6) * sc, oy + (this.py + this.dy * 1.6) * sc);
    g.stroke();
    g.restore();
  };

  // segmented boss health bar - shown while the Cinder King is alive & awake
  Game.prototype.renderBossBar = function (g) {
    let boss = null;
    for (let i = 0; i < this.L.enemies.length; i++) {
      const e = this.L.enemies[i];
      if (e.cfg.boss && e.roared && e.state !== "dead") { boss = e; break; }
    }
    if (!boss) return;
    g.save(); g.scale(SCALE, SCALE);
    const bw = 200, bx = (BW - bw) / 2, by = 10;
    const frac = Math.max(0, boss.hp / boss.cfg.hp);
    // frame
    g.fillStyle = "rgba(4,5,11,0.8)"; g.fillRect(bx - 4, by - 3, bw + 8, 16);
    g.strokeStyle = boss.enraged ? "#ff7043" : "#6a1414"; g.lineWidth = 1;
    g.strokeRect(bx - 4, by - 3, bw + 8, 16);
    // fill
    g.fillStyle = "#2a0a0a"; g.fillRect(bx, by, bw, 7);
    const grd = g.createLinearGradient(bx, 0, bx + bw, 0);
    grd.addColorStop(0, "#ff5d52"); grd.addColorStop(1, boss.enraged ? "#ffd75e" : "#c9333f");
    g.fillStyle = grd; g.fillRect(bx, by, (bw * frac) | 0, 7);
    // segment ticks
    g.fillStyle = "rgba(4,5,11,0.9)";
    for (let s = 1; s < 10; s++) g.fillRect(bx + (bw * s / 10) | 0, by, 1, 7);
    // label
    g.font = "bold 8px monospace"; g.textAlign = "center"; g.textBaseline = "alphabetic";
    g.fillStyle = boss.enraged ? "#ffd75e" : "#ff8a70";
    g.fillText(boss.enraged ? "THE CINDER KING: ENRAGED" : "THE CINDER KING", BW / 2, by - 5);
    g.textAlign = "left";
    g.restore();
  };

  Game.prototype.renderFace = function (g, x, y) {
    // Doom-style marine mugshot - 28×30, high contrast
    const hp = this.hp;
    const hurt = this.dmgFlash > 0.25, grin = this.pickFlash > 0.2;
    const low = hp <= 33, mid = hp <= 66;
    const look = ((Math.sin(this.bob * 0.55) * 1.6) | 0);
    const skin  = low ? "#9a6240" : mid ? "#c88858" : "#e0a878";
    const shade = low ? "#6e4028" : mid ? "#a86840" : "#c08050";
    const rim   = low ? "#4a2818" : "#5a3020";

    g.fillStyle = "#070a12"; g.fillRect(x, y, 28, 30);
    g.fillStyle = "#1e4a32"; g.fillRect(x + 2, y + 24, 24, 6);
    g.fillStyle = "#2f6a4a"; g.fillRect(x + 4, y + 24, 20, 3);
    g.fillStyle = "#3d8a5e"; g.fillRect(x + 6, y + 24, 4, 2); g.fillRect(x + 18, y + 24, 4, 2);
    g.fillStyle = shade; g.fillRect(x + 10, y + 22, 8, 3);
    g.fillStyle = skin; g.fillRect(x + 5, y + 5, 18, 18);
    g.fillStyle = shade; g.fillRect(x + 18, y + 6, 5, 16);
    g.fillRect(x + 5, y + 5, 18, 2);
    g.fillStyle = skin; g.fillRect(x + 7, y + 20, 14, 3);
    g.fillStyle = shade; g.fillRect(x + 17, y + 20, 4, 3);
    g.fillStyle = "#2a180c"; g.fillRect(x + 4, y + 2, 20, 6);
    g.fillStyle = "#4a2c14"; g.fillRect(x + 5, y + 2, 8, 3);
    g.fillStyle = "#1a1008"; g.fillRect(x + 4, y + 7, 3, 8); g.fillRect(x + 21, y + 7, 3, 8);
    g.fillStyle = shade; g.fillRect(x + 3, y + 10, 2, 5); g.fillRect(x + 23, y + 10, 2, 5);
    const browY = (hurt || low) ? 8 : 9;
    g.fillStyle = rim;
    g.fillRect(x + 6, y + browY, 7, (hurt || low) ? 2 : 1);
    g.fillRect(x + 15, y + browY, 7, (hurt || low) ? 2 : 1);
    g.fillStyle = "#f4f7ff";
    g.fillRect(x + 7, y + 10, 6, 4); g.fillRect(x + 16, y + 10, 6, 4);
    g.fillStyle = "#1a5a9a";
    g.fillRect(x + 9 + look, y + 10, 3, 4); g.fillRect(x + 18 + look, y + 10, 3, 4);
    g.fillStyle = "#05080f";
    g.fillRect(x + 10 + look, y + 11, 1, 2); g.fillRect(x + 19 + look, y + 11, 1, 2);
    g.fillStyle = shade; g.fillRect(x + 13, y + 13, 3, 5);
    g.fillStyle = rim; g.fillRect(x + 14, y + 16, 2, 1);
    g.fillStyle = "#3a2414"; g.fillRect(x + 8, y + 18, 12, 2);
    if (grin) {
      g.fillStyle = "#1a0c08"; g.fillRect(x + 9, y + 20, 10, 3);
      g.fillStyle = "#f0f4ff"; g.fillRect(x + 10, y + 20, 8, 2);
    } else if (hurt) {
      g.fillStyle = "#4a0808"; g.fillRect(x + 10, y + 19, 8, 5);
      g.fillStyle = "#e8d0c0"; g.fillRect(x + 11, y + 20, 6, 1);
    } else {
      g.fillStyle = "#2a140c"; g.fillRect(x + 9, y + 20, 10, 2);
    }
    if (low) {
      g.fillStyle = "#c02020";
      g.fillRect(x + 6, y + 6, 5, 2); g.fillRect(x + 19, y + 14, 3, 5); g.fillRect(x + 8, y + 21, 3, 2);
      g.fillStyle = "#801010"; g.fillRect(x + 7, y + 7, 3, 1);
    } else if (mid) {
      g.fillStyle = "#a03828"; g.fillRect(x + 19, y + 13, 3, 3);
    }
    g.strokeStyle = "#3a4568"; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, 27, 29);
  };

  Game.prototype.renderStatusStrip = function (g) {
    g.save(); g.scale(SCALE, SCALE);
    g.font = "bold 7px monospace"; g.textBaseline = "middle"; g.textAlign = "left";
    let x = 4;
    const mods = [["RAPID", this.mods.rapid, 20, "#ffd75e"], ["SPREAD", this.mods.spread, 20, "#ff9a50"], ["LIFE", this.mods.lifesteal, 15, "#63d97a"]];
    for (let i = 0; i < mods.length; i++) {
      const m = mods[i]; if (m[1] <= 0) continue;
      const ww = 42;
      g.fillStyle = "rgba(4,5,11,0.78)"; g.fillRect(x, 3, ww, 11);
      g.fillStyle = m[3]; g.fillRect(x, 13, (ww * m[1] / m[2]) | 0, 2);
      g.fillStyle = "#f0f4ff"; g.fillText(m[0] + " " + Math.ceil(m[1]) + "s", x + 2, 9);
      x += ww + 4;
    }
    g.textAlign = "right";
    let bx = BW - 4;
    if (dailyMode) { g.fillStyle = "#ff8a50"; g.fillText("DAILY #" + dailySeed, bx, 9); bx -= 70; }
    if (musicMuted) { g.fillStyle = "#8d99b8"; g.fillText("MUSIC OFF", bx, 9); bx -= 52; }
    if (this.allyOn) { g.fillStyle = "#8ad8ff"; g.fillText("ALLY", bx, 9); }
    g.restore();
  };

  // The static part of the status bar (plating, panel wells, labels, rivets) is
  // drawn once per resolution; only the numbers and bars are redrawn each frame.
  Game.prototype.buildHudBg = function () {
    const c = document.createElement("canvas");
    c.width = (BW * SCALE) | 0; c.height = Math.ceil(BHUD * SCALE);
    const g = c.getContext("2d");
    g.scale(SCALE, SCALE);
    const plate = g.createLinearGradient(0, 0, 0, BHUD);
    plate.addColorStop(0, "#1a2134"); plate.addColorStop(0.5, "#0e1322"); plate.addColorStop(1, "#070a13");
    g.fillStyle = plate; g.fillRect(0, 0, BW, BHUD);
    g.fillStyle = "#6f7ca6"; g.fillRect(0, 0, BW, 1);          // top edge catches the light
    g.fillStyle = "#0a0d18"; g.fillRect(0, 1, BW, 1);
    // sunken wells for each cluster of readouts
    const wells = [[33, 3, 68, 30], [104, 3, 107, 30], [214, 3, 57, 30], [274, 3, 44, 30]];
    for (let i = 0; i < wells.length; i++) {
      const w = wells[i];
      const wg = g.createLinearGradient(0, w[1], 0, w[1] + w[3]);
      wg.addColorStop(0, "#04060c"); wg.addColorStop(1, "#0b1020");
      g.fillStyle = wg; g.fillRect(w[0], w[1], w[2], w[3]);
      g.strokeStyle = "#2c3657"; g.lineWidth = 1; g.strokeRect(w[0] + 0.5, w[1] + 0.5, w[2] - 1, w[3] - 1);
      g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(w[0] + 1, w[1] + 1, w[2] - 2, 1);        // inner shadow
      g.fillStyle = "#59658c";                                                          // rivets
      g.fillRect(w[0] + 2, w[1] + 2, 1, 1); g.fillRect(w[0] + w[2] - 3, w[1] + 2, 1, 1);
      g.fillRect(w[0] + 2, w[1] + w[3] - 3, 1, 1); g.fillRect(w[0] + w[2] - 3, w[1] + w[3] - 3, 1, 1);
    }
    g.textBaseline = "middle"; g.textAlign = "left";
    g.font = "bold 7px monospace"; g.fillStyle = "#8f9cc0";
    g.fillText("HP", 37, 10); g.fillText("AR", 37, 24);
    g.fillText("AMMO", 108, 10);
    g.fillText("KEYS", 218, 10);
    g.textAlign = "right";
    g.fillText("SCORE", BW - 8, 8);
    // bar troughs
    g.fillStyle = "#2a0c12"; g.fillRect(49, 6, 48, 9);
    g.fillStyle = "#0c1a2c"; g.fillRect(49, 20, 48, 9);
    return c;
  };

  Game.prototype.renderHUD = function (g) {
    if (!this.hudBg) this.hudBg = this.buildHudBg();
    g.drawImage(this.hudBg, 0, (VIEW_B * SCALE) | 0);
    g.save(); g.scale(SCALE, SCALE);
    const y0 = VIEW_B;

    this.renderFace(g, 2, y0 + 3);

    g.textBaseline = "middle"; g.textAlign = "left";

    // health: a segmented bar that turns orange and pulses when you are in trouble
    const hpW = Math.max(0, Math.min(48, (48 * this.hp / 100) | 0));
    const low = this.hp <= 30;
    const hpG = g.createLinearGradient(0, y0 + 6, 0, y0 + 15);
    if (low) { hpG.addColorStop(0, "#ffb070"); hpG.addColorStop(1, "#e0401a"); }
    else { hpG.addColorStop(0, "#ff7a6a"); hpG.addColorStop(1, "#b8202a"); }
    g.fillStyle = hpG; g.fillRect(49, y0 + 6, hpW, 9);
    if (low) { g.fillStyle = "rgba(255,255,255," + (0.25 * Math.abs(Math.sin(this.time * 6))).toFixed(2) + ")"; g.fillRect(49, y0 + 6, hpW, 9); }
    const arW = Math.max(0, Math.min(48, (48 * (this.armor || 0) / 100) | 0));
    const arG = g.createLinearGradient(0, y0 + 20, 0, y0 + 29);
    arG.addColorStop(0, "#7cc4ff"); arG.addColorStop(1, "#2a6cb8");
    g.fillStyle = arG; g.fillRect(49, y0 + 20, arW, 9);
    g.fillStyle = "rgba(4,6,12,0.55)";                          // segment gaps
    for (let s = 1; s < 8; s++) { g.fillRect(49 + s * 6, y0 + 6, 1, 9); g.fillRect(49 + s * 6, y0 + 20, 1, 9); }
    g.fillStyle = "rgba(255,255,255,0.22)"; g.fillRect(49, y0 + 6, hpW, 1); g.fillRect(49, y0 + 20, arW, 1);
    g.font = "bold 9px monospace";
    g.fillStyle = "#000"; g.fillText(String(this.hp | 0), 52, y0 + 12); g.fillText(String((this.armor || 0) | 0), 52, y0 + 26);
    g.fillStyle = "#ffffff"; g.fillText(String(this.hp | 0), 51, y0 + 11);
    g.fillStyle = "#e8f4ff"; g.fillText(String((this.armor || 0) | 0), 51, y0 + 25);

    // weapon: ammo count, name, the six slots, and the dash charge
    const wpn = WEAPONS[this.cur];
    const shortName = ({ PISTOL: "PISTOL", SHOTGUN: "SHOTGUN", PLASMA: "PLASMA", BFG: "BFG", CHAINSAW: "SAW", ROCKET: "ROCKET" })[wpn.name] || wpn.name;
    const ammoVal = wpn.ammo === "none" ? "INF" : String(this[wpn.ammo] || 0);
    const ammoLow = wpn.ammo !== "none" && Number(ammoVal) <= 8;
    g.font = "bold 14px monospace";
    g.fillStyle = "#000"; g.fillText(ammoVal, 135, y0 + 12);
    g.fillStyle = wpn.ammo === "none" ? "#88cc44" : ammoLow ? "#ff7043" : "#ffd75e";
    g.fillText(ammoVal, 134, y0 + 11);
    g.font = "bold 8px monospace"; g.fillStyle = "#d8e4ff"; g.fillText(shortName, 108, y0 + 22);
    // dash: the little bar refills as the cooldown runs out
    const dashK = 1 - Math.max(0, Math.min(1, this.dashCd / 1.1));
    g.fillStyle = "#0c1a2c"; g.fillRect(108, y0 + 28, 34, 2);
    g.fillStyle = dashK >= 1 ? "#8ad8ff" : "#3f7ea6"; g.fillRect(108, y0 + 28, (34 * dashK) | 0, 2);
    for (let i = 0; i < 6; i++) {
      const ox = 149 + i * 10;
      const on = i === this.cur, owned = this.owned[i];
      g.fillStyle = on ? "#ffd75e" : owned ? "#1c2c48" : "#0b0f1a";
      g.fillRect(ox, y0 + 18, 8, 11);
      if (on) { g.fillStyle = "#fff3c4"; g.fillRect(ox, y0 + 18, 8, 1); }
      else if (owned) { g.fillStyle = "#3f5f96"; g.fillRect(ox, y0 + 18, 8, 1); }
      g.fillStyle = on ? "#1a1200" : owned ? "#8ad8ff" : "#2c3657";
      g.font = "bold 8px monospace"; g.textAlign = "center";
      g.fillText(String(i + 1), ox + 4, y0 + 24);
      g.textAlign = "left";
    }

    // keycards + mines
    const kc = this.keycards, kcCol = ["#e04040", "#3a7ae8", "#e8c020"], kcOwn = [kc.red, kc.blue, kc.yellow];
    for (let ki = 0; ki < 3; ki++) {
      const kx = 242 + ki * 9;
      if (kcOwn[ki]) {
        g.fillStyle = kcCol[ki]; g.fillRect(kx, y0 + 5, 7, 10);
        g.fillStyle = "rgba(255,255,255,0.4)"; g.fillRect(kx, y0 + 5, 7, 1);
        g.fillStyle = "rgba(0,0,0,0.4)"; g.fillRect(kx + 1, y0 + 8, 5, 2);
      } else {
        g.fillStyle = "#0b0f1a"; g.fillRect(kx, y0 + 5, 7, 10);
        g.strokeStyle = "#2c3657"; g.lineWidth = 1; g.strokeRect(kx + 0.5, y0 + 5.5, 6, 9);
      }
    }
    g.font = "bold 8px monospace";
    g.fillStyle = this.mineCount > 0 ? "#ff6a5e" : "#4a5578";
    g.fillText("MINE x" + (this.mineCount || 0), 218, y0 + 24);

    // score, level clock, kill count
    const tm = this.time;
    const tms = ((tm / 60) | 0) + ":" + ("0" + ((tm | 0) % 60)).slice(-2);
    g.textAlign = "right";
    g.font = "bold 10px monospace";
    g.fillStyle = "#000"; g.fillText(String(this.score), BW - 6, y0 + 17);
    g.fillStyle = "#ffd75e"; g.fillText(String(this.score), BW - 7, y0 + 16);
    g.font = "bold 7px monospace"; g.fillStyle = "#8ad8ff";
    g.fillText("L" + (this.levelIdx + 1) + " " + tms, BW - 7, y0 + 23.5);
    g.fillStyle = "#cfe8ff";
    g.fillText("K " + this.kills + "/" + this.L.totKills, BW - 7, y0 + 29.5);

    // combo: shows above the bar while a kill streak is alive
    if (this.streakCount >= 2 && this.streakT > 0 && this.mode === "play") {
      const mul = 1 + Math.min(8, this.streakCount) * 0.25;
      const cw = 58, cx = BW - cw - 4, cy = y0 - 15;
      g.fillStyle = "rgba(4,6,14,0.78)"; g.fillRect(cx, cy, cw, 11);
      g.fillStyle = "#ff9a50"; g.fillRect(cx, cy + 10, (cw * Math.min(1, this.streakT / 3)) | 0, 1);
      g.font = "bold 8px monospace"; g.textAlign = "center";
      g.fillStyle = "#ffb070"; g.fillText("COMBO x" + mul.toFixed(2), cx + cw / 2, cy + 5.5);
    }
    g.restore();
  };

  // The display face is very wide, so headings shrink to fit the room they get.
  function fitTitle(g, text, px, maxW) {
    const face = "px 'Syne','Arial Black',Impact,'Segoe UI',sans-serif";
    g.font = "900 " + px + face;
    const w = g.measureText(text).width;
    if (w > maxW) g.font = "900 " + Math.max(8, Math.floor(px * maxW / w)) + face;
  }
  function panel(g, x, y, w, h) {
    const pg = g.createLinearGradient(0, y, 0, y + h);
    pg.addColorStop(0, "rgba(14,19,34,0.94)"); pg.addColorStop(1, "rgba(6,8,16,0.94)");
    g.fillStyle = pg; g.fillRect(x, y, w, h);
    g.strokeStyle = "#2c3657"; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    g.fillStyle = "#59658c";
    g.fillRect(x + 2, y + 2, 1, 1); g.fillRect(x + w - 3, y + 2, 1, 1);
    g.fillRect(x + 2, y + h - 3, 1, 1); g.fillRect(x + w - 3, y + h - 3, 1, 1);
  }

  // level cleared: grade and stats on the left, the route you took on the right
  Game.prototype.renderTally = function (g, title, sub) {
    g.save(); g.scale(SCALE, SCALE);
    const vg = g.createRadialGradient(BW / 2, BH * 0.45, 20, BW / 2, BH * 0.45, 210);
    vg.addColorStop(0, "rgba(6,8,16,0.9)"); vg.addColorStop(1, "rgba(2,3,7,0.97)");
    g.fillStyle = vg; g.fillRect(0, 0, BW, BH);
    g.textAlign = "center"; g.textBaseline = "middle";
    fitTitle(g, title, 20, BW - 60);
    g.fillStyle = "rgba(0,0,0,0.8)"; g.fillText(title, BW / 2 + 1, 18);
    g.fillStyle = "#ffd75e"; g.fillText(title, BW / 2, 17);
    g.fillRect(BW / 2 - 60, 29, 120, 1);
    g.font = "bold 7px monospace"; g.fillStyle = "#8f9cc0";
    g.fillText(this.L.name, BW / 2, 37);

    // ---- left: grade plate and the numbers ----
    panel(g, 10, 46, 178, 112);
    const killPct = this.kills / Math.max(1, this.L.totKills);
    const secPct = this.secretsFound / Math.max(1, this.L.totSecrets || 1);
    const grade = this.computeGrade();
    const gradeColor = grade === "S" ? "#ffd75e" : grade === "A" ? "#88ff88" : grade === "B" ? "#8ad8ff" : "#8d99b8";
    g.fillStyle = "rgba(2,3,7,0.7)"; g.fillRect(16, 52, 42, 54);
    g.strokeStyle = gradeColor; g.globalAlpha = 0.55; g.strokeRect(16.5, 52.5, 41, 53); g.globalAlpha = 1;
    g.font = "bold 32px monospace";
    g.fillStyle = "rgba(0,0,0,0.8)"; g.fillText(grade, 38, 76);
    g.fillStyle = gradeColor; g.fillText(grade, 37, 75);
    g.font = "bold 7px monospace"; g.fillStyle = "#8f9cc0"; g.fillText("GRADE", 37, 98);

    const tm = this.time | 0, par = this.L.par | 0;
    const clock = function (s) { return ((s / 60) | 0) + ":" + ("0" + (s % 60)).slice(-2); };
    const rows = [
      ["KILLS", this.kills + " / " + this.L.totKills, ((100 * killPct) | 0) + "%"],
      ["SECRETS", this.secretsFound + " / " + (this.L.totSecrets || 0), ((100 * secPct) | 0) + "%"],
      ["ITEMS", this.itemsGot + " / " + this.L.totItems, ""],
      ["TIME", clock(tm), "par " + clock(par)],
      ["SCORE", String(this.score), ""]
    ];
    for (let i = 0; i < rows.length; i++) {
      const ry = 58 + i * 11.5;
      g.font = "bold 7px monospace";
      g.fillStyle = "#8f9cc0"; g.textAlign = "right"; g.fillText(rows[i][0], 100, ry);
      g.font = "bold 9px monospace";
      g.fillStyle = i === 4 ? "#ffd75e" : "#eef2ff"; g.textAlign = "left"; g.fillText(rows[i][1], 106, ry);
      if (rows[i][2]) {
        g.font = "bold 7px monospace"; g.textAlign = "right";
        g.fillStyle = i === 3 ? (tm <= par ? "#88ff88" : "#ff9a60") : "#8ad8ff";
        g.fillText(rows[i][2], 182, ry);
      }
    }
    g.fillStyle = "#1c2440"; g.fillRect(16, 116, 166, 1);
    g.textAlign = "left"; g.font = "bold 7px monospace";
    g.fillStyle = "#8f9cc0"; g.fillText("BEST GRADE ON RECORD", 16, 127);
    g.fillStyle = "#8f9cc0"; g.fillText("HI-SCORE", 16, 139);
    g.fillStyle = "#8f9cc0"; g.fillText("DIFFICULTY", 16, 151);
    g.textAlign = "right";
    g.fillStyle = "#eef2ff"; g.fillText(String((this.unlocks && this.unlocks.bestGrade) || grade), 182, 127);
    g.fillStyle = "#eef2ff"; g.fillText(String(Math.max(this.hi || 0, this.score)), 182, 139);
    g.fillStyle = "#eef2ff"; g.fillText(dailyMode ? "DAILY" : (["RECRUIT", "NORMAL", "NIGHTMARE"][diff] || "NORMAL"), 182, 151);

    // ---- right: the route through the level ----
    panel(g, 194, 46, 116, 112);
    g.textAlign = "center"; g.font = "bold 7px monospace"; g.fillStyle = "#8f9cc0";
    g.fillText("YOUR ROUTE", 252, 54);
    this.renderMiniMap(g, 200, 61, 104, 80);
    g.font = "bold 6px monospace";
    g.fillStyle = "rgba(138,216,255,0.9)"; g.fillRect(213, 149, 3, 3);
    g.fillStyle = "#c9333f"; g.fillRect(251, 149, 3, 3);
    g.fillStyle = "#ffd75e"; g.fillRect(286, 149, 3, 3);
    g.textAlign = "left"; g.fillStyle = "#8f9cc0";
    g.fillText("PATH", 218, 151); g.fillText("KILLS", 256, 151); g.fillText("EXIT", 291, 151);

    g.textAlign = "center";
    g.font = "bold 9px monospace";
    g.fillStyle = "rgba(2,3,7,0.92)"; g.fillRect(0, 162, BW, BH - 162);      // hide the status bar behind the prompt
    g.fillStyle = Math.sin(performance.now() / 260) > -0.3 ? "#8ad8ff" : "#4d7a96";
    g.fillText(sub.toUpperCase(), BW / 2, 172);
    g.fillStyle = "#8f9cc0"; g.font = "bold 7px monospace";
    g.fillText("S  DOWNLOAD SCORE CARD", BW / 2, 186);
    g.restore();
  };

  // mini top-down level art used on the intermission screen (chrome-space),
  // centred inside the box it is given
  Game.prototype.renderMiniMap = function (g, ox, oy, maxW, maxH) {
    const L = this.L;
    const sc = Math.max(1, Math.min(maxW / L.w, maxH / L.h));
    const mw = L.w * sc, mh = L.h * sc;
    ox += Math.max(0, (maxW - mw) / 2); oy += Math.max(0, (maxH - mh) / 2);
    g.fillStyle = "rgba(2,3,7,0.9)"; g.fillRect(ox - 2, oy - 2, mw + 4, mh + 4);
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      const v = L.map[y][x]; if (!v) continue;
      g.fillStyle = v === 5 ? "#ffd75e"
                  : (v >= 6 && v <= 11) ? "#3a4c6e"
                  : "#26314c";
      g.fillRect(ox + x * sc, oy + y * sc, Math.ceil(sc), Math.ceil(sc));
    }
    // player path this run
    g.fillStyle = "rgba(138,216,255,0.65)";
    const trail = this.pathTrail || [];
    for (let i = 0; i + 1 < trail.length; i += 6) {
      g.fillRect(ox + trail[i] * sc - 0.5, oy + trail[i + 1] * sc - 0.5, 1.5, 1.5);
    }
    // kill markers (dead enemies)
    for (let i = 0; i < L.enemies.length; i++) {
      const e = L.enemies[i]; if (e.state !== "dead") continue;
      g.fillStyle = "#c9333f"; g.fillRect(ox + e.x * sc - 1, oy + e.y * sc - 1, 2, 2);
    }
    // final player position
    g.fillStyle = "#fff"; g.fillRect(ox + this.px * sc - 1, oy + this.py * sc - 1, 2, 2);
  };

  Game.prototype.renderWin = function (g) {
    g.save(); g.scale(SCALE, SCALE);
    const vg = g.createRadialGradient(BW / 2, BH * 0.4, 16, BW / 2, BH * 0.4, 210);
    vg.addColorStop(0, "rgba(46,20,2,0.9)"); vg.addColorStop(1, "rgba(8,4,0,0.97)");
    g.fillStyle = vg; g.fillRect(0, 0, BW, BH);
    g.textAlign = "center"; g.textBaseline = "middle";
    const title = "THE CINDER KING FALLS";
    fitTitle(g, title, 22, BW - 36);
    g.fillStyle = "rgba(0,0,0,0.8)"; g.fillText(title, BW / 2 + 1, 37);
    g.fillStyle = "#ffd75e"; g.fillText(title, BW / 2, 36);
    g.fillRect(BW / 2 - 70, 51, 140, 1);
    g.font = "bold 7px monospace"; g.fillStyle = "#c9a878"; g.fillText("FINAL SCORE", BW / 2, 64);
    g.font = "bold 22px monospace";
    g.fillStyle = "rgba(0,0,0,0.8)"; g.fillText(String(this.score), BW / 2 + 1, 82);
    g.fillStyle = "#fff0b0"; g.fillText(String(this.score), BW / 2, 81);
    g.font = "bold 9px monospace";
    const record = this.score >= this.hi;
    g.fillStyle = record ? "#ffd75e" : "#8f9cc0";
    g.fillText(record ? "★ NEW HI-SCORE ★" : "HI-SCORE  " + this.hi, BW / 2, 101);
    g.fillStyle = "rgba(4,3,6,0.6)"; g.fillRect(20, 116, BW - 40, 18);
    g.fillStyle = "#8ad8ff";
    g.fillText("Now imagine what I could build for YOUR project.", BW / 2, 125.5);
    g.fillStyle = "rgba(8,4,0,0.92)"; g.fillRect(0, 144, BW, BH - 144);      // hide the status bar behind the prompt
    g.fillStyle = Math.sin(performance.now() / 260) > -0.3 ? "#eef2ff" : "#7d87a6";
    g.fillText("SPACE TO RETURN TO TITLE", BW / 2, 156);
    g.font = "bold 7px monospace"; g.fillStyle = "#8f9cc0";
    g.fillText("S  DOWNLOAD SCORE CARD", BW / 2, 170);
    g.restore();
  };
  // ---- ending cinematic ----
  Game.prototype.renderCinematic = function (g) {
    const t = (performance.now() - (this.cineStart || performance.now())) / 1000;
    if (t > 11) { this.endCinematic(); return; }
    g.save(); g.scale(SCALE, SCALE);
    g.fillStyle = "#070406"; g.fillRect(0, 0, BW, BH);
    // rising embers
    for (let i = 0; i < 30; i++) {
      const y = (BH - ((t * (12 + i % 9) + i * 41) % (BH + 40)));
      g.fillStyle = i % 3 ? "rgba(255,110,60,0.5)" : "rgba(255,200,90,0.5)";
      g.fillRect(((i * 61 + Math.sin(t + i) * 10) % BW + BW) % BW, y, 2, 3);
    }
    g.textAlign = "center"; g.textBaseline = "middle";
    // staged text crawl
    const lines = [
      [0.3, "THE CINDER KING FALLS...", "#ffd75e", 16],
      [3.0, "The gates of the inferno seal behind you.", "#eef2ff", 9],
      [5.0, "FINAL SCORE  " + this.score, "#ff8a50", 12],
      [7.0, "GRADE ON RECORD  " + this.unlocks.bestGrade, "#8ad8ff", 10],
      [9.0, "THANKS FOR PLAYING", "#ffd75e", 14]
    ];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]; if (t < l[0]) continue;
      g.globalAlpha = Math.min(1, (t - l[0]) * 1.5);
      g.font = "bold " + l[3] + "px monospace"; g.fillStyle = l[2];
      g.fillText(l[1], BW / 2, 50 + i * 22);
    }
    g.globalAlpha = 1;
    g.font = "bold 8px monospace"; g.fillStyle = "#8d99b8";
    if (Math.sin(t * 4) > 0) g.fillText("ENTER / CLICK TO CONTINUE", BW / 2, BH - 12);
    g.restore();
  };

  // ---- level editor (visitor try) ----
  Game.prototype.startEditor = function () {
    const W2 = 24, H2 = 16;
    const grid = [];
    for (let y = 0; y < H2; y++) {
      let row = "";
      for (let x = 0; x < W2; x++) row += (x === 0 || y === 0 || x === W2 - 1 || y === H2 - 1) ? "#" : ".";
      grid.push(row.split(""));
    }
    grid[1][1] = "P";
    this.editor = { w: W2, h: H2, grid: grid, cx: 2, cy: 2, tile: 0 };
    this.mode = "editor";
  };
  // palette: index → char + label
  Game.prototype.editorPalette = function () {
    return [
      { ch: "#", name: "WALL" }, { ch: ".", name: "FLOOR" }, { ch: "D", name: "DOOR" },
      { ch: "X", name: "EXIT" }, { ch: "k", name: "RED KEY" }, { ch: "G", name: "RED DOOR" },
      { ch: "E", name: "IMP" }, { ch: "B", name: "BARREL" }, { ch: "P", name: "PLAYER START" }
    ];
  };
  Game.prototype.editorKey = function (k) {
    const ed = this.editor; if (!ed) return;
    if (k === "escape") { this.mode = "title"; this.editor = null; return; }
    if (k === "w" || k === "arrowup") ed.cy = Math.max(0, ed.cy - 1);
    else if (k === "s" || k === "arrowdown") ed.cy = Math.min(ed.h - 1, ed.cy + 1);
    else if (k === "a" || k === "arrowleft") ed.cx = Math.max(0, ed.cx - 1);
    else if (k === "d" || k === "arrowright") ed.cx = Math.min(ed.w - 1, ed.cx + 1);
    else if (k >= "1" && k <= "9") {
      const pal = this.editorPalette(); const idx = +k - 1;
      if (idx < pal.length) {
        const ch = pal[idx].ch;
        // only one player start allowed
        if (ch === "P") for (let y = 0; y < ed.h; y++) for (let x = 0; x < ed.w; x++) if (ed.grid[y][x] === "P") ed.grid[y][x] = ".";
        ed.grid[ed.cy][ed.cx] = ch; ed.tile = idx;
      }
    } else if (k === " ") { this.playtestEditor(); }
  };
  Game.prototype.playtestEditor = function () {
    const ed = this.editor; if (!ed) return;
    // ensure a player start + an exit exist
    let hasP = false;
    for (let y = 0; y < ed.h; y++) for (let x = 0; x < ed.w; x++) if (ed.grid[y][x] === "P") hasP = true;
    if (!hasP) ed.grid[1][1] = "P";
    const rows = ed.grid.map(function (r) { return r.join(""); });
    // stash a custom level in a reserved slot (reused across playtests)
    if (this._customIdx == null) this._customIdx = LEVELS.length;
    LEVELS[this._customIdx] = { name: "CUSTOM MAP", theme: "hangar", par: 120, rows: rows };
    this.score = this.score || 0; this.hp = 100; this.armor = 0;
    this.bullets = 60; this.shells = 8; this.cells = 40; this.rockets = 5;
    this.owned = [true, true, true, false, false, false]; this.cur = 0;
    this.keycards = { red: true, blue: true, yellow: true };
    this.editor = null;
    this.loadLevel(this._customIdx);
    this.mode = "play";
  };
  Game.prototype.renderEditor = function (g) {
    g.save(); g.scale(SCALE, SCALE);
    g.fillStyle = "#0a0c14"; g.fillRect(0, 0, BW, BH);
    const ed = this.editor;
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = "bold 11px monospace";
    g.fillStyle = "#ffd75e"; g.fillText("LEVEL EDITOR", BW / 2, 10);
    const sc = Math.min(7, ((BW - 20) / ed.w) | 0);
    const ox = (BW - ed.w * sc) / 2, oy = 20;
    const colors = { "#": "#26314c", ".": "#0e1220", "D": "#5aa0e8", "X": "#ffd75e", "k": "#c9333f", "G": "#ff6a5e", "E": "#8f3a24", "B": "#3a4254", "P": "#63d97a" };
    for (let y = 0; y < ed.h; y++) for (let x = 0; x < ed.w; x++) {
      const ch = ed.grid[y][x];
      g.fillStyle = colors[ch] || "#0e1220";
      g.fillRect(ox + x * sc, oy + y * sc, sc - 0.5, sc - 0.5);
    }
    // cursor
    g.strokeStyle = "#fff"; g.lineWidth = 1;
    g.strokeRect(ox + ed.cx * sc, oy + ed.cy * sc, sc, sc);
    // palette
    const pal = this.editorPalette();
    g.textAlign = "left"; g.font = "bold 7px monospace";
    let py = oy + ed.h * sc + 8;
    for (let i = 0; i < pal.length; i++) {
      g.fillStyle = i === ed.tile ? "#ffd75e" : "#8d99b8";
      g.fillText((i + 1) + " " + pal[i].name, 8 + (i % 3) * 104, py + ((i / 3) | 0) * 9);
    }
    g.textAlign = "center"; g.fillStyle = "#8d99b8"; g.font = "bold 7px monospace";
    g.fillText("WASD move cursor · 1-9 place tile · SPACE playtest · ESC back", BW / 2, BH - 8);
    g.restore();
  };

  // ---- shareable score card (PNG download) ----
  Game.prototype.downloadScoreCard = function () {
    try {
      const cw = 640, ch = 360;
      const c = document.createElement("canvas"); c.width = cw; c.height = ch;
      const x = c.getContext("2d");
      const grd = x.createLinearGradient(0, 0, 0, ch);
      grd.addColorStop(0, "#1a0806"); grd.addColorStop(1, "#070810");
      x.fillStyle = grd; x.fillRect(0, 0, cw, ch);
      x.strokeStyle = "#ff8a50"; x.lineWidth = 4; x.strokeRect(8, 8, cw - 16, ch - 16);
      x.textAlign = "center"; x.textBaseline = "middle";
      x.fillStyle = "#ffd75e"; x.font = "bold 44px monospace"; x.fillText("INFERNO", cw / 2, 54);
      x.fillStyle = "#ff8a50"; x.font = "bold 16px monospace"; x.fillText("SCORE CARD", cw / 2, 84);
      x.fillStyle = "#eef2ff"; x.font = "bold 20px monospace";
      x.fillText(this.L.name, cw / 2, 128);
      const grade = this.computeGrade();
      x.font = "bold 90px monospace"; x.fillStyle = "#ffd75e"; x.fillText(grade, cw / 2, 200);
      x.font = "bold 16px monospace"; x.fillStyle = "#8d99b8"; x.fillText("GRADE", cw / 2, 248);
      x.font = "bold 15px monospace"; x.textAlign = "center";
      const tm = this.time | 0;
      const info = "KILLS " + this.kills + "/" + this.L.totKills +
                   "    SECRETS " + this.secretsFound + "/" + (this.L.totSecrets || 0) +
                   "    TIME " + ((tm / 60) | 0) + ":" + ("0" + tm % 60).slice(-2);
      x.fillStyle = "#eef2ff"; x.fillText(info, cw / 2, 284);
      x.fillStyle = "#ffd75e"; x.font = "bold 18px monospace"; x.fillText("SCORE  " + this.score, cw / 2, 312);
      x.fillStyle = "#8d99b8"; x.font = "bold 12px monospace";
      x.fillText((dailyMode ? "DAILY #" + dailySeed + "  ·  " : "") + new Date().toLocaleDateString(), cw / 2, 338);
      const finish = function (url) {
        const a = document.createElement("a");
        a.href = url; a.download = "inferno-scorecard.png";
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
      };
      if (c.toBlob) c.toBlob(function (b) { const u = URL.createObjectURL(b); finish(u); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); });
      else finish(c.toDataURL("image/png"));
      this.say("SCORE CARD DOWNLOADED", 1.4);
    } catch (e) { this.say("SCORE CARD FAILED", 1.2); }
  };

  // ---- title screen fire ----
  // The classic cellular fire: heat rises from a hot bottom row, cooling and
  // drifting sideways at random. Simulated on a small grid and stretched soft.
  const FIRE_W = 96, FIRE_H = 56;
  const FIRE = {
    heat: new Uint8Array(FIRE_W * FIRE_H),
    pal: null, cv: null, ctx: null, img: null, buf: null, acc: 0, lit: false
  };
  function fireInit() {
    FIRE.cv = document.createElement("canvas");
    FIRE.cv.width = FIRE_W; FIRE.cv.height = FIRE_H;
    FIRE.ctx = FIRE.cv.getContext("2d");
    FIRE.img = FIRE.ctx.createImageData(FIRE_W, FIRE_H);
    FIRE.buf = new Uint32Array(FIRE.img.data.buffer);
    // 37 steps: nothing -> deep red -> orange -> yellow -> white (ABGR words)
    const stops = [[0, 0, 0, 0], [0.18, 90, 8, 4], [0.38, 200, 38, 8], [0.58, 255, 110, 20], [0.8, 255, 205, 80], [1, 255, 250, 225]];
    FIRE.pal = new Uint32Array(37);
    for (let i = 0; i < 37; i++) {
      const t = i / 36;
      let a = stops[0], b = stops[stops.length - 1];
      for (let s = 0; s < stops.length - 1; s++) if (t >= stops[s][0] && t <= stops[s + 1][0]) { a = stops[s]; b = stops[s + 1]; break; }
      const k = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
      const r = (a[1] + (b[1] - a[1]) * k) | 0, g = (a[2] + (b[2] - a[2]) * k) | 0, bl = (a[3] + (b[3] - a[3]) * k) | 0;
      const al = i === 0 ? 0 : Math.min(255, 60 + i * 9);
      FIRE.pal[i] = (al << 24) | (bl << 16) | (g << 8) | r;
    }
    for (let x = 0; x < FIRE_W; x++) FIRE.heat[(FIRE_H - 1) * FIRE_W + x] = 36;
    FIRE.lit = true;
  }
  function fireStep() {
    const h = FIRE.heat;
    for (let x = 0; x < FIRE_W; x++) {
      for (let y = 1; y < FIRE_H; y++) {
        const src = y * FIRE_W + x, v = h[src];
        if (v === 0) { h[src - FIRE_W] = 0; continue; }
        const rnd = (Math.random() * 3) | 0;
        const dst = src - rnd + 1;
        h[Math.max(0, dst - FIRE_W)] = v - (Math.random() < 0.85 ? 1 : 0);
      }
    }
  }
  function fireDraw(dt) {
    if (!FIRE.lit) fireInit();
    FIRE.acc += dt;
    let steps = 0;
    while (FIRE.acc > 0.033 && steps < 3) { fireStep(); FIRE.acc -= 0.033; steps++; }   // ~30 Hz, whatever the display
    if (FIRE.acc > 0.1) FIRE.acc = 0;
    const h = FIRE.heat, buf = FIRE.buf, pal = FIRE.pal;
    for (let i = 0; i < h.length; i++) buf[i] = pal[h[i]];
    FIRE.ctx.putImageData(FIRE.img, 0, 0);
    return FIRE.cv;
  }

  // The logo is rendered once per resolution (gradient fill + glow) and then blitted.
  Game.prototype.buildLogo = function () {
    const c = document.createElement("canvas");
    c.width = (BW * SCALE) | 0; c.height = (70 * SCALE) | 0;
    const g = c.getContext("2d");
    g.scale(SCALE, SCALE);
    g.textAlign = "center"; g.textBaseline = "middle";
    const face = "px 'Syne','Arial Black',Impact,'Segoe UI',sans-serif";
    try { g.letterSpacing = "2px"; } catch (e) {}
    let fs = 46;
    g.font = "900 " + fs + face;
    const wide = g.measureText("INFERNO").width, room = BW - 44;
    if (wide > room) { fs = Math.floor(fs * room / wide); g.font = "900 " + fs + face; }
    const x = BW / 2, y = 36;
    // heat haze behind the letters
    g.shadowColor = "rgba(255,90,20,0.9)"; g.shadowBlur = 16 * SCALE;
    g.fillStyle = "#ff5a14"; g.fillText("INFERNO", x, y);
    g.shadowBlur = 0;
    // dark drop edge
    g.fillStyle = "#2a0503"; g.fillText("INFERNO", x + 1.5, y + 2.2);
    // molten face: white-hot at the top, cooling to deep red at the bottom
    const grd = g.createLinearGradient(0, y - 20, 0, y + 20);
    grd.addColorStop(0, "#fff6d0"); grd.addColorStop(0.35, "#ffd75e");
    grd.addColorStop(0.65, "#ff8a2a"); grd.addColorStop(1, "#c8200c");
    g.fillStyle = grd; g.fillText("INFERNO", x, y);
    g.lineWidth = 0.8; g.strokeStyle = "rgba(60,8,4,0.9)"; g.strokeText("INFERNO", x, y);
    return c;
  };

  Game.prototype.renderTitle = function (g) {
    const now = performance.now();
    const t = now * 0.001;
    const dt = Math.min(0.1, (now - (this._titleTs || now)) / 1000);
    this._titleTs = now;
    if (!this.logoCv) this.logoCv = this.buildLogo();

    g.save(); g.scale(SCALE, SCALE);
    // a hot floor glow fading up into darkness
    const bgG = g.createLinearGradient(0, 0, 0, BH);
    bgG.addColorStop(0, "#050307"); bgG.addColorStop(0.55, "#12060a"); bgG.addColorStop(1, "#3a0c06");
    g.fillStyle = bgG; g.fillRect(0, 0, BW, BH);

    // the demons wait in the flames
    g.globalAlpha = 0.92;
    g.drawImage(this.spr("imp")[(t * 2 | 0) % 2], 6, 78, 78, 78);
    g.drawImage(this.spr("boss")[(t * 2 | 0) % 2], 222, 60, 96, 96);
    g.globalAlpha = 1;

    // fire along the bottom, stretched soft, plus rising embers
    const fire = fireDraw(dt);
    g.imageSmoothingEnabled = true;
    g.globalCompositeOperation = "lighter";
    g.drawImage(fire, 0, 0, FIRE_W, FIRE_H, -4, 96, BW + 8, 106);
    const ember = glowSprite("255,150,60");
    for (let i = 0; i < 30; i++) {
      const life = ((t * (0.16 + (i % 7) * 0.035) + i * 0.137) % 1);
      const ex = ((i * 53 + Math.sin(t * 0.9 + i) * 10) % BW + BW) % BW;
      const ey = BH - 10 - life * (BH * 0.92);
      const es = 1.5 + (i % 3);
      g.globalAlpha = (1 - life) * 0.8;
      g.drawImage(ember, ex - es, ey - es, es * 2, es * 2);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";

    // darken the edges so the centre column reads
    const vg = g.createRadialGradient(BW / 2, BH * 0.45, 40, BW / 2, BH * 0.45, 210);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.6)");
    g.fillStyle = vg; g.fillRect(0, 0, BW, BH);
    g.restore();

    // logo (pre-rendered at device resolution), flickering like something burning
    g.globalAlpha = 0.9 + 0.1 * Math.sin(t * 9) * Math.sin(t * 3.7);
    g.drawImage(this.logoCv, 0, (4 * SCALE) | 0);
    g.globalAlpha = 1;

    g.save(); g.scale(SCALE, SCALE);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "bold 8px monospace"; g.fillStyle = "#ffb070";
    g.fillText("A DEMON PURGE BY RAYMOND VDW", BW / 2, 71);

    // start prompt
    const pulse = 0.55 + 0.45 * Math.sin(t * 4);
    g.font = "bold 11px monospace";
    g.fillStyle = "rgba(0,0,0,0.7)"; g.fillText("CLICK OR PRESS SPACE TO START", BW / 2 + 1, 93);
    g.fillStyle = "rgba(255,244,214," + (0.5 + 0.5 * pulse).toFixed(2) + ")";
    g.fillText("CLICK OR PRESS SPACE TO START", BW / 2, 92);

    // difficulty: three plates, the chosen one lit
    const dColors = ["#63d97a", "#ffd75e", "#ff5d52"];
    const pw = 62, gapX = 5, px0 = (BW - (pw * 3 + gapX * 2)) / 2;
    g.font = "bold 8px monospace";
    for (let i = 0; i < 3; i++) {
      const bx = px0 + i * (pw + gapX), on = i === diff;
      g.fillStyle = on ? "rgba(10,6,4,0.9)" : "rgba(6,4,6,0.6)";
      g.fillRect(bx, 104, pw, 13);
      g.strokeStyle = on ? dColors[i] : "rgba(140,120,120,0.35)"; g.lineWidth = 1;
      g.strokeRect(bx + 0.5, 104.5, pw - 1, 12);
      if (on) { g.fillStyle = dColors[i]; g.fillRect(bx + 1, 115, pw - 2, 1); }
      g.fillStyle = on ? dColors[i] : "#8a8090";
      g.fillText(DIFF_NAMES[i], bx + pw / 2, 111);
    }
    g.font = "bold 6px monospace"; g.fillStyle = "#9a90a0";
    g.fillText("[  ]  CHANGE DIFFICULTY", BW / 2, 123);

    // controls, in three tidy columns on a dark plate
    g.fillStyle = "rgba(4,3,6,0.72)"; g.fillRect(8, 130, BW - 16, 48);
    g.strokeStyle = "rgba(255,138,80,0.35)"; g.strokeRect(8.5, 130.5, BW - 17, 47);
    const cols = [
      [["WASD", "MOVE"], ["MOUSE", "AIM"], ["SHIFT", "SPRINT"], ["Q", "DASH"]],
      [["LMB / SPACE", "FIRE"], ["RMB / X", "ALT-FIRE"], ["WHEEL / 1-6", "WEAPONS"], ["F", "DROP MINE"]],
      [["M", "MAP"], ["P", "PAUSE"], ["N", "MUSIC " + (musicMuted ? "OFF" : "ON")], ["ESC", "FREE MOUSE"]]
    ];
    const colX = [16, 112, 224], keyW = [30, 52, 22];
    g.font = "bold 7px monospace";
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 4; r++) {
        const yy = 138 + r * 10.5;
        g.textAlign = "left";
        g.fillStyle = "#ffd75e"; g.fillText(cols[c][r][0], colX[c], yy);
        g.fillStyle = "#c9c2d2"; g.fillText(cols[c][r][1], colX[c] + keyW[c] + 4, yy);
      }
    }
    g.textAlign = "center";
    g.fillStyle = "rgba(4,3,6,0.78)"; g.fillRect(8, 180, BW - 16, 11);
    g.fillStyle = "#ffb070";
    g.fillText("C  DAILY CHALLENGE     E  LEVEL EDITOR     O  WRAITH ALLY " + (this.allyOn ? "[ON]" : "[OFF]"), BW / 2, 185.5);

    // hi-score + what you have unlocked
    const u = this.unlocks || {};
    const unl = [];
    if (this.hi > 0) unl.push("HI-SCORE " + this.hi);
    if (u.bestGrade && u.bestGrade !== "-") unl.push("BEST GRADE " + u.bestGrade);
    if (u.shellsBonus > 0) unl.push("+" + u.shellsBonus + " SHELLS");
    if (u.pistolSkin) unl.push("GOLD PISTOL");
    if (unl.length) {
      g.font = "bold 7px monospace";
      g.fillStyle = "rgba(0,0,0,0.75)"; g.fillText(unl.join("   ·   "), BW / 2 + 0.6, 196.1);
      g.fillStyle = "#fff0b0"; g.fillText(unl.join("   ·   "), BW / 2, 195.5);
    }
    // one-line feedback (ally toggled, music toggled)
    if (this.bigT > 0 && this.bigMsg) {
      g.globalAlpha = Math.min(1, this.bigT / 0.5);
      g.font = "bold 9px monospace"; g.fillStyle = this.bigColor || "#ffd75e";
      g.fillText(this.bigMsg, BW / 2, 82);
      g.globalAlpha = 1;
      this.bigT -= dt;
    }
    g.restore();
  };

  // pause / death: the scene dims toward the edges and the title lands with weight
  Game.prototype.renderOverlay = function (g, title, color, sub) {
    g.save(); g.scale(SCALE, SCALE);
    const dead = this.mode === "dead";
    const vg = g.createRadialGradient(BW / 2, BH * 0.45, 20, BW / 2, BH * 0.45, 200);
    vg.addColorStop(0, dead ? "rgba(60,0,0,0.55)" : "rgba(4,5,11,0.55)");
    vg.addColorStop(1, dead ? "rgba(20,0,0,0.92)" : "rgba(2,3,7,0.9)");
    g.fillStyle = vg; g.fillRect(0, 0, BW, BH);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "900 30px 'Syne','Arial Black',Impact,'Segoe UI',sans-serif";
    g.fillStyle = "rgba(0,0,0,0.8)"; g.fillText(title, BW / 2 + 1.5, 84);
    g.fillStyle = color; g.fillText(title, BW / 2, 82);
    g.fillStyle = color; g.fillRect(BW / 2 - 46, 100, 92, 1);
    g.font = "bold 9px monospace"; g.fillStyle = "#eef2ff";
    g.fillText(sub, BW / 2, 112);
    if (!dead) {
      g.font = "bold 7px monospace"; g.fillStyle = "#8f9cc0";
      g.fillText("SHIFT SPRINT  ·  Q DASH  ·  RMB / X ALT-FIRE  ·  WHEEL SWITCH", BW / 2, 128);
    }
    g.restore();
  };

  Game.prototype.loop = function () {
    if (!this.running) return;
    this._raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this._last) / 1000);
    this._last = now;
    this.update(dt);
    this.render();

    // adaptive quality: if the device can't hold the frame rate at this
    // resolution, step the render scale down (960 -> 640 -> 480 wide)
    if (this.mode === "play") {
      this._fr++;
      if (dt > 0.031) this._jank++;
      if (this._fr >= 120) {
        if (this._jank / this._fr > 0.35 && SCALE > 1.5) this.setResolution(SCALE >= 3 ? 2 : 1.5);
        this._fr = 0; this._jank = 0;
      }
    }
  };

  Game.prototype.destroy = function () {
    this.running = false;
    this.stopMusic();
    if (this._raf) cancelAnimationFrame(this._raf);
    removeEventListener("keydown", this._down);
    removeEventListener("keyup", this._up);
    removeEventListener("mousemove", this._mm);
    removeEventListener("mouseup", this._mu);
    this.canvas.removeEventListener("mousedown", this._md);
    this.canvas.removeEventListener("contextmenu", this._ctxMenu);
    this.canvas.removeEventListener("wheel", this._wheel);
    document.removeEventListener("fullscreenchange", this._fsc);
    if (this._resetTouch) this._resetTouch();
    this.mdown = false;
    if (document.fullscreenElement && document.exitFullscreen) {
      try { document.exitFullscreen(); } catch (e) {}
    }
    if (this._resetTouch) try { this._resetTouch(); } catch (e) {}
    if (document.pointerLockElement === this.canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (e) {}
    }
    if (actx) { try { actx.suspend(); } catch (e) {} }
  };

  // ============================ API ============================
  window.initArcade = function (canvasId) {
    const canvas = typeof canvasId === "string" ? document.getElementById(canvasId) : canvasId;
    if (!canvas) return;
    if (G) { G.destroy(); G = null; }
    G = new Game(canvas);
    window.__arcade = G; // debug handle
  };
  window.destroyArcade = function () {
    if (G) { G.destroy(); G = null; }
  };
})();
