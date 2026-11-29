// ========================== ELEMENTS ==========================
const bg = document.getElementById("bg-canvas");
const bctx = bg.getContext("2d", { alpha: false });

const stage = document.getElementById("stage");
const ui = document.getElementById("fps-canvas");
const uictx = ui.getContext("2d", { alpha: true });

const intro = document.getElementById("intro");
const introScroll = document.getElementById("intro-scroll");
const warpOverlay = document.getElementById("warp");
const startBtn = document.getElementById("start-button");
const shootSfx = document.getElementById("sfx-shoot");
const bgMusic = document.getElementById("bg-music");

// Intro crawl: pause while the visitor reads (scroll/touch), then resume
// automatically after ~3s of no interaction so the text keeps rising.
(() => {
  if (!intro || !introScroll) return;
  const crawlEl = intro.querySelector(".crawl");
  let resumeTimer = null;

  const pauseCrawl = () => {
    intro.classList.add("is-reading");
    crawlEl?.classList.add("is-paused");
    if (resumeTimer) clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => {
      intro.classList.remove("is-reading");
      crawlEl?.classList.remove("is-paused");
    }, 3000);
  };

  ["touchstart", "wheel", "scroll"].forEach(evt => {
    introScroll.addEventListener(evt, pauseCrawl, { passive: true });
  });
})();

// set default SFX volume
if (shootSfx) shootSfx.volume = 0.12;

// ---------- Sound toggle (music + SFX), persisted across visits ----------
const audioToggle = document.getElementById("audio-toggle");
let soundMuted = false;
try { soundMuted = localStorage.getItem("rvdw-sound-muted") === "1"; } catch {}

function applySoundState(){
  window.__RVDW_MUTED = soundMuted; // read by the arcade module
  if (bgMusic)  bgMusic.muted  = soundMuted;
  if (shootSfx) shootSfx.muted = soundMuted;
  if (bgMusic){
    if (soundMuted && !bgMusic.paused) bgMusic.pause();
    else if (!soundMuted && missionStarted && bgMusic.paused){
      bgMusic.volume = 0.12;
      bgMusic.play().catch(() => {});
    }
  }
  if (audioToggle){
    audioToggle.dataset.muted = soundMuted ? "true" : "false";
    audioToggle.setAttribute("aria-pressed", soundMuted ? "true" : "false");
    audioToggle.setAttribute("aria-label", soundMuted ? "Turn sound on" : "Turn sound off");
    audioToggle.title = soundMuted ? "Sound: off" : "Sound: on";
  }
}
audioToggle?.addEventListener("click", () => {
  soundMuted = !soundMuted;
  try { localStorage.setItem("rvdw-sound-muted", soundMuted ? "1" : "0"); } catch {}
  applySoundState();
});

// Site data (skills, links, etc.)
const SITE = (() => { try { return JSON.parse(document.getElementById("site-data")?.textContent || "{}"); } catch { return {}; } })();
const APP_OPTS = window.APP_OPTS || {};

// soft fade helper
function fadeTo(audio, target = 0.12, ms = 1200) {
  if (!audio) return;
  const steps = 24;
  const step = (target - (audio.volume || 0)) / steps;
  let i = 0;
  const id = setInterval(() => {
    i++;
    audio.volume = Math.max(0, Math.min(1, (audio.volume || 0) + step));
    if (i >= steps) clearInterval(id);
  }, Math.max(16, Math.floor(ms / steps)));
}

function startBgMusic() {
  if (!bgMusic || soundMuted) return;
  bgMusic.volume = 0.15;
  bgMusic.currentTime = 0;
  bgMusic.play().then(() => {
    fadeTo(bgMusic, 0.12, 1200);
  }).catch(() => {
    // fallback if blocked
    const tryResume = () => {
      bgMusic.play().then(() => {
        fadeTo(bgMusic, 0.12, 1200);
        removeEventListener("pointerdown", tryResume, true);
        removeEventListener("keydown", tryResume, true);
      }).catch(()=>{});
    };
    addEventListener("pointerdown", tryResume, true);
    addEventListener("keydown", tryResume, true);
  });
}

// example helper for playing shoot sound safely
function playShootSfx() {
  try {
    if (shootSfx) {
      shootSfx.volume = 0.22; // ensure volume each play
      shootSfx.currentTime = 0;
      shootSfx.play();
    }
  } catch {}
}


// ========================== CONFIG / STATE ==========================
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// WebGL worlds layer (js/gfx.js). True while planets/sun are drawn there;
// flips to false if WebGL is unavailable or the context is lost, in which
// case everything below falls back to the original 2D canvas renderer.
let gfxMode = !!(window.GFX && window.GFX.ok);
let gfxFrame = false;     // did GFX.begin() succeed for the frame being drawn?
let gfxHoverA = 0.15;     // per-frame hover easing factor (time-based)

// How much animation time this frame covers, in units of one 60 Hz frame
// (1.0 = 16.67 ms). Anything that moves "a bit per frame" multiplies its step
// by this, so it covers the same distance per SECOND at 30, 60, 120 or 144 fps.
// Set once per frame in loop(); capped so a tab switch can't cause a jump.
let frameK = 1;

const CONFIG = {
  STARS: {
    COUNT: 420,
    IDLE_SPEED: 0.0,
    CRUISE_SPEED: reduceMotion ? 0.002 : 0.006,
    WARP_SPEED: reduceMotion ? 0.10 : 0.24, // warp factor
    METEOR_PROB: 0.001,
    METEOR_MAX: 1
  },
  CAMERA: { ZOOM: reduceMotion ? 1.35 : 1.85, RETURN_DELAY: 180, LAND_HOLD: 300 },
  UI: { SHOW_CROSSHAIR: false },
  SHIP: { FLIGHT_MS: reduceMotion ? 500 : 850, LAND_MS: 950, ARC_HEIGHT: 0.18, LAND_SCALE: 0.55, APPROACH_SCALE: 0.6, ANGLE_OFFSET: 0 },
  AUTOPILOT_IDLE_MS: Infinity,

  WARP: {
    ENTER_FADE_MS: reduceMotion ? 0 : 450,
    HOLD_MS:       reduceMotion ? 200 : 1300,
    EXIT_FADE_MS:  reduceMotion ? 0 : 350,
    USE_PULSE:     !reduceMotion
  }
};

// === Lazy warmers for big planet PNGs (sequential, low priority) ===
const supportsCreateImageBitmap = 'createImageBitmap' in window;

async function warmImage(url, priority = 'low') {
  try {
    const resp = await fetch(url, { priority }).catch(() => fetch(url));
    if (!resp || !resp.ok) return;
    const blob = await resp.blob();
    if (supportsCreateImageBitmap) {
      await createImageBitmap(blob);        // off-main-thread decode in Chromium/Firefox
    } else {
      const img = new Image();
      try { img.decoding = 'async'; } catch {}
      img.src = URL.createObjectURL(blob);
      await img.decode().catch(() => {});
      URL.revokeObjectURL(img.src);
    }
  } catch (_) { /* ignore */ }
}

function warmImagesSequential(urls) {
  let i = 0;
  const next = () => {
    if (i >= urls.length) return;
    warmImage(urls[i++]).finally(() => {
      if ('requestIdleCallback' in window) requestIdleCallback(next, { timeout: 1500 });
      else setTimeout(next, 0);
    });
  };
  next();
}

// Cool palette preference (safer/less white)
const COOL_THEMES = ["theme-cyan","theme-violet"];
const ALL_THEMES  = ["theme-cyan","theme-violet","theme-magma","theme-emerald"];

// === NEW: star tint that follows the theme =========================
let starTint = [160,210,255]; // default cyan-ish
const THEME_TINTS = {
  "theme-cyan":   [160,210,255],
  "theme-violet": [200,170,255],
  "theme-magma":  [255,170,140],
  "theme-emerald":[140,255,200]
};
function setStarTintFromTheme(theme){ starTint = THEME_TINTS[theme] || [160,210,255]; }

// cached vanishing-point glow for the hyperspace tunnel (one per theme tint)
const warpGlowCache = new Map();
function getWarpGlow(){
  const key = starTint.join(",");
  let c = warpGlowCache.get(key);
  if (c) return c;
  const size = 256, half = size / 2;
  c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0,    "rgba(255,255,255,0.5)");
  g.addColorStop(0.25, `rgba(${starTint[0]},${starTint[1]},${starTint[2]},0.32)`);
  g.addColorStop(0.6,  `rgba(${starTint[0]},${starTint[1]},${starTint[2]},0.10)`);
  g.addColorStop(1,    `rgba(${starTint[0]},${starTint[1]},${starTint[2]},0)`);
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  warpGlowCache.set(key, c);
  return c;
}

// 3D ship state (Three.js only)
// phase: idle | cruise | landing. land: 0 flying .. 1 standing on a planet.
// site: the planet it is parked on. next: the planet it is about to land on.
let ship = { x: 0, y: 0, angle: -90, scale: 1, moving: false, onArrive: null, path: null, t0: 0, dur: CONFIG.SHIP.FLIGHT_MS,
             phase: "idle", land: 0, land0: 0, site: null, next: null, quiet: false, a0: 0, s0: 1, s1: 1, spin: 0 };

// DPI + input
let dpr = Math.max(1, window.devicePixelRatio || 1);
let mouseX = window.innerWidth / 2, mouseY = window.innerHeight / 2;
let lastInputAt = performance.now(), autopilotLock = false;

// ========================== VIEWPORT / SIZING ==========================
// cache canvas CSS pixel sizes to avoid layout reads per frame
let width = 0, height = 0, bgW = 0, bgH = 0;
let bgGradient = null;

// Dynamic --vh for mobile address-bar changes
function updateViewportVars(){
  const vv = window.visualViewport;
  const vh = (vv?.height || window.innerHeight) * 0.01;
  document.documentElement.style.setProperty("--vh", `${vh}px`);
}
updateViewportVars();

// Throttle util
function throttleRAF(fn){
  let ticking = false;
  return (...args) => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; fn(...args); });
  };
}

function sizeCanvas(c) {
  // Use visualViewport if available for more accurate iOS sizing
  const vw = Math.floor(window.visualViewport?.width || window.innerWidth);
  const vh = Math.floor(window.visualViewport?.height || window.innerHeight);

  c.width = Math.floor(vw * dpr);
  c.height = Math.floor(vh * dpr);
  c.style.width = vw + "px";
  c.style.height = vh + "px";

  const ctx = c.getContext("2d");
  // Reset transform each time we change backing size
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  return { w: vw, h: vh };
}

// ----- Sky: nebula + star field, baked ONCE per viewport size (js/gfx.js) -----
// The bake is SKY_PAD px larger than the viewport on every side so it can
// slide a few pixels with the pointer (parallax) and still be a 1:1 blit.
const SKY_PAD = 18;
const SKY_SUN = { u: 0.85, v: 0.15 };   // where the sun sits (0-1 of the viewport)
let skyW = 0, skyH = 0, skyDpr = 0;     // viewport the current bake was made for
let skyPadded = false, skyTimer = 0;
let skyOx = 0, skyOy = 0;               // parallax offset, CSS px

function rebuildBgGradient(force) {
  if (bgGradient && skyW === bgW && skyH === bgH && skyDpr === dpr) return;
  // During a live resize keep stretching the old bake; re-bake once it settles
  if (bgGradient && !force) {
    clearTimeout(skyTimer);
    skyTimer = setTimeout(() => rebuildBgGradient(true), 220);
    return;
  }
  skyW = bgW; skyH = bgH; skyDpr = dpr;

  if (window.GFX && typeof GFX.bakeSky === "function") {
    try {
      bgGradient = GFX.bakeSky(bgW, bgH, dpr, SKY_PAD, SKY_SUN.u, SKY_SUN.v);
      skyPadded = true;
      return;
    } catch (e) {
      console.warn("[sky] bake failed - using the flat gradient", e);
    }
  }
  skyPadded = false;

  // Fallback (gfx.js missing): bake the base gradient AND a soft nebula into
  // ONE cached canvas at DEVICE resolution - a single 1:1 blit per frame
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bgW * dpr));
  c.height = Math.max(1, Math.round(bgH * dpr));
  const x = c.getContext("2d");
  x.scale(dpr, dpr);

  const grd = x.createRadialGradient(bgW*0.2,bgH*0.15,0,bgW*0.5,bgH*0.5,Math.max(bgW,bgH));
  grd.addColorStop(0,"#0a0b12"); grd.addColorStop(0.6,"#06070d"); grd.addColorStop(1,"#000");
  x.fillStyle = grd; x.fillRect(0,0,bgW,bgH);

  if (!reduceMotion) {
    x.save();
    x.globalAlpha = 0.18;
    const nebula = x.createRadialGradient(bgW*0.5, bgH*0.5, 0, bgW*0.6, bgH*0.6, bgW*0.8);
    nebula.addColorStop(0,   "rgba(150, 100, 255, 0.12)");
    nebula.addColorStop(0.4, "rgba(100, 150, 255, 0.08)");
    nebula.addColorStop(0.7, "rgba(100, 255, 200, 0.05)");
    nebula.addColorStop(1,   "transparent");
    x.fillStyle = nebula; x.fillRect(0,0,bgW,bgH);
    x.restore();
  }

  bgGradient = c;
}

function resizeAll() {
  dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1)); // clamp DPR: >2 is invisible but 2x+ the fill cost
  const a = sizeCanvas(bg);
  const b = sizeCanvas(ui);

  bgW = a.w; bgH = a.h;
  width = b.w; height = b.h;
  rebuildBgGradient();
  if (window.GFX && GFX.resize) GFX.resize(width, height, dpr);

  placeShipAt(ship.x || (width/2),
              ship.y || (height*0.86),
              ship.angle);
  if (typeof layoutAllRooms === "function") layoutAllRooms();
  if (typeof reseatShip === "function") reseatShip();
}
const onResize = throttleRAF(() => { updateViewportVars(); resizeAll(); });
addEventListener("resize", onResize, { passive:true });
addEventListener("orientationchange", () => setTimeout(onResize, 50), { passive:true });
if (window.visualViewport){
  window.visualViewport.addEventListener("resize", onResize, { passive:true });
}

resizeAll();

// React to display scale changes (DPR)
try {
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener("change", onResize, { passive:true });
} catch { /* some browsers don't support this exact query */ }

// ========================== WARP FX ==========================
// The hyperspace jump, drawn on the background canvas (behind the ship and
// the planets). Four things are layered, all additive:
//   1. a glow at the vanishing point
//   2. tunnel walls: one pre-drawn texture of light rays, blitted 2-3 times
//      per frame while it zooms outward in a loop
//   3. star streaks: each one is a small pre-drawn sprite (colour tail,
//      white-hot head, a faint blue/red split across its width) placed with
//      a rotation, so no per-streak gradients or strokes are created
//   4. the jump itself: a flash and a shock ring when the speed kicks in
// Everything is time-based (same feel at 30 or 144 fps) and nothing is
// allocated in the hot loop. Sprites are cached per theme tint.
const WarpFX = (function () {
  // depth layers: far = thin, faint, slow ... near = thick, bright, fast
  const LAYERS = [
    { w: 1.5, a: 0.50, sp: 0.55 },
    { w: 2.6, a: 0.72, sp: 0.85 },
    { w: 4.2, a: 0.95, sp: 1.25 }
  ];
  const COUNT = 240; // divisible by 3 layers
  const parts = [];
  function seed() {
    parts.length = 0;
    for (let i = 0; i < COUNT; i++) {
      const ang = Math.random() * Math.PI * 2;
      parts.push({
        ca: Math.cos(ang), sa: Math.sin(ang),
        dist: 0.05 + Math.pow(Math.random(), 0.6), // 0..1 normalized radius
        v: 0.75 + Math.random() * 0.5              // personal speed, so streaks overtake
      });
    }
  }
  seed();

  const streakCache = new Map();
  function streakSprite(tint) {
    const key = tint[0] + "," + tint[1] + "," + tint[2];
    let c = streakCache.get(key);
    if (c) return c;
    const W = 256, H = 24;
    c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x = c.getContext("2d");
    // along the streak: transparent tail -> theme colour -> white-hot head
    const body = x.createLinearGradient(0, 0, W, 0);
    body.addColorStop(0,    "rgba(" + key + ",0)");
    body.addColorStop(0.55, "rgba(" + key + ",0.55)");
    body.addColorStop(0.92, "rgba(255,255,255,0.95)");
    body.addColorStop(1,    "rgba(255,255,255,1)");
    x.fillStyle = body;
    x.fillRect(0, 0, W, H);
    // a slight prism split across the width (blue one side, red the other)
    x.globalCompositeOperation = "lighter";
    const blue = x.createLinearGradient(0, 0, W, 0);
    blue.addColorStop(0, "rgba(70,150,255,0)");
    blue.addColorStop(1, "rgba(70,150,255,0.45)");
    x.fillStyle = blue;
    x.fillRect(0, 0, W, H * 0.42);
    const red = x.createLinearGradient(0, 0, W, 0);
    red.addColorStop(0, "rgba(255,90,120,0)");
    red.addColorStop(1, "rgba(255,90,120,0.40)");
    x.fillStyle = red;
    x.fillRect(0, H * 0.58, W, H * 0.42);
    // soft edges, so thick near-streaks read as light rather than bars
    x.globalCompositeOperation = "destination-in";
    const soft = x.createLinearGradient(0, 0, 0, H);
    soft.addColorStop(0,   "rgba(0,0,0,0)");
    soft.addColorStop(0.5, "rgba(0,0,0,1)");
    soft.addColorStop(1,   "rgba(0,0,0,0)");
    x.fillStyle = soft;
    x.fillRect(0, 0, W, H);
    streakCache.set(key, c);
    return c;
  }

  const tunnelCache = new Map();
  function tunnelSprite(tint) {
    const key = tint[0] + "," + tint[1] + "," + tint[2];
    let c = tunnelCache.get(key);
    if (c) return c;
    const S = 512, h = S / 2;
    c = document.createElement("canvas");
    c.width = c.height = S;
    const x = c.getContext("2d");
    x.translate(h, h);
    x.lineCap = "round";
    let sd = 20261128;                                  // fixed seed: same tunnel every time
    const rnd = () => (sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 190; i++) {
      const ang = rnd() * Math.PI * 2;
      const r0 = h * (0.10 + rnd() * 0.45);
      const r1 = Math.min(h * 0.98, r0 + h * (0.12 + rnd() * 0.5));
      const al = (0.05 + rnd() * 0.22).toFixed(3);
      x.strokeStyle = rnd() < 0.3 ? "rgba(255,255,255," + al + ")" : "rgba(" + key + "," + al + ")";
      x.lineWidth = 0.6 + rnd() * rnd() * 5;
      x.beginPath();
      x.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
      x.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      x.stroke();
    }
    // fade toward the middle and the rim so the zooming copies blend seamlessly
    x.setTransform(1, 0, 0, 1, 0, 0);
    const m = x.createRadialGradient(h, h, 0, h, h, h);
    m.addColorStop(0,    "rgba(0,0,0,0)");
    m.addColorStop(0.16, "rgba(0,0,0,0)");
    m.addColorStop(0.45, "rgba(0,0,0,1)");
    m.addColorStop(0.80, "rgba(0,0,0,0.85)");
    m.addColorStop(1,    "rgba(0,0,0,0)");
    x.globalCompositeOperation = "destination-in";
    x.fillStyle = m;
    x.fillRect(0, 0, S, S);
    tunnelCache.set(key, c);
    return c;
  }

  let phase = 0, lastK = 0, ringT = 1, flash = 0;

  function render(ctx, cx, cy, maxR, intensity, dt, tint) {
    const k = Math.max(0, Math.min(1, intensity));
    if (k <= 0.01) { lastK = k; return; }
    const step = Math.min(100, dt);
    const dtn = step / 16.7; // time-normalized step

    // the jump: crossing into high speed fires a flash and a shock ring
    if (lastK < 0.6 && k >= 0.6) { ringT = 0; flash = 1; }
    lastK = k;

    // vanishing-point glow (cached sprite, grows with speed)
    const glow = getWarpGlow();
    const gr = maxR * (0.35 + 0.45 * k);
    ctx.globalAlpha = 0.6 * k;
    ctx.drawImage(glow, cx - gr, cy - gr, gr * 2, gr * 2);
    ctx.globalAlpha = 1;

    if (reduceMotion) return; // glow only, nothing rushing at the viewer

    ctx.save();
    ctx.globalCompositeOperation = "lighter"; // overlaps build a bright core

    // ---- tunnel walls: the ray texture zooming outward in a loop ----
    const tun = tunnelSprite(tint);
    phase = (phase + step * (0.00035 + 0.0011 * k)) % 1;
    const copies = LOW_END ? 2 : 3;
    const tk = k * k;                         // mostly a full-warp effect
    for (let i = 0; i < copies; i++) {
      const ph = (phase + i / copies) % 1;
      const al = Math.sin(ph * Math.PI) * 0.55 * tk;
      if (al < 0.01) continue;
      const half = (0.45 + ph * 2.6) * maxR;
      const rot = i * 2.1 + ph * 0.25;
      const c = Math.cos(rot) * dpr, sn = Math.sin(rot) * dpr;
      ctx.setTransform(c, sn, -sn, c, cx * dpr, cy * dpr);
      ctx.globalAlpha = al;
      ctx.drawImage(tun, -half, -half, half * 2, half * 2);
    }

    // ---- star streaks ----
    const spr = streakSprite(tint);
    for (let L = 0; L < 3; L++) {
      const lay = LAYERS[L];
      const baseA = lay.a * (0.25 + 0.75 * k);
      const baseW = lay.w * (0.6 + 1.7 * k);
      for (let i = L; i < COUNT; i += 3) {
        const p = parts[i];
        // perspective: speed scales with distance from the vanishing point
        p.dist += (0.0025 + p.dist * 0.065 * lay.sp * p.v * k) * dtn;
        if (p.dist > 1.1) {                   // recycle in place, no allocation
          p.dist = 0.03 + Math.random() * 0.14;
          const ang = Math.random() * Math.PI * 2;
          p.ca = Math.cos(ang); p.sa = Math.sin(ang);
        }
        const len = Math.min(0.36, 0.012 + p.dist * 0.40 * k) * maxR;
        const w = baseW * (0.45 + p.dist);    // wider as it nears the edge
        const hx = cx + p.ca * p.dist * maxR, hy = cy + p.sa * p.dist * maxR;
        // x axis of the sprite = the streak's travel direction, head at the origin
        ctx.setTransform(p.ca * dpr, p.sa * dpr, -p.sa * dpr, p.ca * dpr, hx * dpr, hy * dpr);
        ctx.globalAlpha = baseA * Math.min(1, p.dist * 6); // fade in out of the core
        ctx.drawImage(spr, -len, -w / 2, len, w);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // ---- the jump: shock ring + flash ----
    if (ringT < 1) {
      ringT = Math.min(1, ringT + step / 620);
      const e = 1 - Math.pow(1 - ringT, 3);
      ctx.globalAlpha = (1 - ringT) * 0.7;
      ctx.strokeStyle = "rgb(" + tint[0] + "," + tint[1] + "," + tint[2] + ")";
      ctx.lineWidth = 2 + 16 * (1 - ringT);
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * (0.04 + 1.05 * e), 0, Math.PI * 2);
      ctx.stroke();
    }
    if (flash > 0.01) {
      flash *= Math.pow(0.86, dtn);
      const fr = maxR * 1.3;
      ctx.globalAlpha = flash * 0.55;
      ctx.drawImage(glow, cx - fr, cy - fr, fr * 2, fr * 2);
    }
    ctx.restore();
  }

  // build the sprites for a tint ahead of time (called while the page is idle)
  function warm(tint) { streakSprite(tint); tunnelSprite(tint); }

  return { render: render, reseed: seed, warm: warm };
})();

// Pre-build the warp sprites for every theme while the page is idle, so the
// first jump doesn't pay for them.
(function warmWarp() {
  const tints = Object.keys(THEME_TINTS).map(k => THEME_TINTS[k]);
  const next = () => {
    const t = tints.shift();
    if (!t) return;
    try { WarpFX.warm(t); } catch (e) { return; }
    if ("requestIdleCallback" in window) requestIdleCallback(next, { timeout: 1200 });
    else setTimeout(next, 120);
  };
  if ("requestIdleCallback" in window) requestIdleCallback(next, { timeout: 2000 });
  else setTimeout(next, 600);
})();

// ========================== STARFIELD ==========================
let starSpeed = CONFIG.STARS.IDLE_SPEED;
let warpTarget = CONFIG.STARS.IDLE_SPEED;
const stars = Array.from({ length: CONFIG.STARS.COUNT }, () => spawnStar());
const meteors = [];

// ADD: simple adaptive quality flag (auto toggled below)
let LOW_END = false;                   // heuristic jank detector flips this
let STAR_STEP = 1;                     // draw every STAR_STEP-th star

// ========================== DISTANT SUN/PLANET ==========================
// Glowing sun/planet in the far distance (top-right corner)
// Only shows after mission starts (Enter Mission button clicked)
let missionStarted = false; // Track if mission has started

const DISTANT_SUN = {
  x: SKY_SUN.u,      // Position (0-1): 85% from left (right side)
  y: SKY_SUN.v,      // Position (0-1): 15% from top (top area)
  baseRadius: 35,    // Base radius in pixels (scales with viewport) - much smaller!
  glowRadius: 80,   // Glow radius - much smaller!
  pulseSpeed: 0.0004, // MUCH slower pulse (more sun-like, less strobing)
  pulseAmount: 0.03,  // MUCH less pulsing (3% instead of 15% - more stable)
  color: [255, 235, 190], // Warmer, more sun-like orange/yellow
  glowColor: [255, 210, 160], // Glow color (softer, warmer)
  time: 0             // Animation time
};

// PERF: reset stars IN PLACE - allocating fresh objects for every respawn
// during warp caused GC pauses (= stutter) right in the middle of the effect
function resetStar(s) {
  s.x = (Math.random()-0.5)*bgW*2;
  s.y = (Math.random()-0.5)*bgH*2;
  s.base = 0.15+Math.random()*0.35;
  s.a = 0; s.ta = 0;
  s.next = performance.now()+500+Math.random()*1500;
  s.twEnd = 0;
  return s;
}
function spawnStar() { return resetStar({}); }
function spawnMeteor() {
  const edges = ["top","right","bottom","left"][Math.floor(Math.random()*4)];
  let x, y, vx, vy; const speed = 3.5 + Math.random()*2.2;
  if (edges==="top"){ x=Math.random()*width; y=-20; vx=(Math.random()*2-1)*0.6; vy=speed; }
  if (edges==="bottom"){ x=Math.random()*width; y=height+20; vx=(Math.random()*2-1)*0.6; vy=-speed; }
  if (edges==="left"){ x=-20; y=Math.random()*height; vx=speed; vy=(Math.random()*2-1)*0.6; }
  if (edges==="right"){ x=width+20; y=Math.random()*height; vx=-speed; vy=(Math.random()*2-1)*0.6; }
  meteors.push({ x, y, vx, vy, life: 0, maxLife: 120 + Math.random()*100, len: 40 + Math.random()*60 });
}
function updateMeteors(ctx, k = 1){
  // k = frame step (1 = one 60 Hz frame): speeds below are "per 60 Hz frame"
  if (!reduceMotion && Math.random() < CONFIG.STARS.METEOR_PROB * k && meteors.length < CONFIG.STARS.METEOR_MAX) spawnMeteor();
  ctx.lineCap = "round";
  for (let i = meteors.length - 1; i >= 0; i--){
    const m = meteors[i];
    m.x += m.vx * k; m.y += m.vy * k; m.life += k;
    const tailX = m.x - m.vx * (m.len / 10);
    const tailY = m.y - m.vy * (m.len / 10);
    const alpha = Math.max(0, 1 - m.life / m.maxLife);
    ctx.strokeStyle = `rgba(255,255,255,${0.50*alpha})`;
    ctx.lineWidth = Math.max(1, 1.6*alpha);
    ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tailX, tailY); ctx.stroke();
    if (m.life>m.maxLife || m.x<-120 || m.y<-120 || m.x>width+120 || m.y>height+120) meteors.splice(i,1);
  }
}

// ===== PERF: cached sprites (glows + labels) ==============================
// Canvas shadowBlur + per-frame gradient/text rendering were the main causes
// of jank during planet flights - everything below renders ONCE to an
// offscreen canvas and is drawn with a single drawImage per frame.

const glowSpriteCache = new Map();
function getGlowSprite(color){
  let c = glowSpriteCache.get(color);
  if (c) return c;
  const size = 128, half = size / 2;
  c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(half, half, size * 0.16, half, half, half);
  g.addColorStop(0,   color + "66");
  g.addColorStop(0.5, color + "22");
  g.addColorStop(1,   color + "00");
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  glowSpriteCache.set(color, c);
  return c;
}

const LABEL_SS = 2; // supersample so labels stay crisp under camera zoom
function ensureLabelSprite(t){
  if (t._labelSprite) return;
  const c = document.createElement("canvas");
  const x = c.getContext("2d");
  const f1 = "600 17px 'Space Grotesk', 'Segoe UI', sans-serif";
  const f2 = "13px 'Inter', 'Segoe UI', sans-serif";
  x.font = f1; const w1 = x.measureText(t.label || "").width;
  x.font = f2; const w2 = x.measureText(`· ${t.name}`).width;
  const pad = 16;
  const w = Math.ceil(Math.max(w1, w2)) + pad * 2;
  const h = 56;
  c.width = w * LABEL_SS; c.height = h * LABEL_SS;
  x.scale(LABEL_SS, LABEL_SS);
  x.textAlign = "center"; x.textBaseline = "top";
  x.font = f1;
  x.shadowColor = "rgba(138, 216, 255, 0.65)";
  x.shadowBlur = 10;
  x.fillStyle = "rgba(238, 242, 255, 0.96)";
  x.fillText(t.label || "", w / 2, 4);
  x.shadowBlur = 0;
  x.font = f2;
  x.fillStyle = "rgba(160, 172, 200, 0.95)";
  x.fillText(`· ${t.name}`, w / 2, 30);
  t._labelSprite = { canvas: c, w, h };
}

// PERF: the sun is pre-rendered to an offscreen sprite once per viewport size -
// building 4 radial gradients per frame was a major source of jank
let sunSprite = null, sunSpriteKey = "";
function buildSunSprite(scale){
  const half = Math.max(12, 100 * scale); // covers corona (radius*2.5) + margin
  const size = Math.ceil(half * 2);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d");
  const radius = DISTANT_SUN.baseRadius * scale;
  const glowRadius = DISTANT_SUN.glowRadius * scale;
  const gc = DISTANT_SUN.glowColor, cc = DISTANT_SUN.color;

  const outerGlow = x.createRadialGradient(half, half, radius * 0.4, half, half, glowRadius);
  outerGlow.addColorStop(0,   `rgba(${gc[0]}, ${gc[1]}, ${gc[2]}, 0.28)`);
  outerGlow.addColorStop(0.4, `rgba(${gc[0]}, ${gc[1]}, ${gc[2]}, 0.15)`);
  outerGlow.addColorStop(0.7, `rgba(${gc[0]}, ${gc[1]}, ${gc[2]}, 0.08)`);
  outerGlow.addColorStop(1,   "rgba(255, 200, 150, 0)");
  x.fillStyle = outerGlow;
  x.beginPath(); x.arc(half, half, glowRadius, 0, Math.PI * 2); x.fill();

  const middleGlow = x.createRadialGradient(half, half, radius * 0.6, half, half, radius * 1.5);
  middleGlow.addColorStop(0,   `rgba(${cc[0]}, ${cc[1]}, ${cc[2]}, 0.5)`);
  middleGlow.addColorStop(0.5, `rgba(${cc[0]}, ${cc[1]}, ${cc[2]}, 0.28)`);
  middleGlow.addColorStop(0.8, `rgba(${cc[0]}, ${cc[1]}, ${cc[2]}, 0.12)`);
  middleGlow.addColorStop(1,   "rgba(255, 220, 180, 0)");
  x.fillStyle = middleGlow;
  x.beginPath(); x.arc(half, half, radius * 1.5, 0, Math.PI * 2); x.fill();

  const innerCore = x.createRadialGradient(half, half, radius * 0.2, half, half, radius);
  innerCore.addColorStop(0,   "rgba(255, 255, 245, 0.98)");
  innerCore.addColorStop(0.2, "rgba(255, 250, 230, 0.95)");
  innerCore.addColorStop(0.4, `rgba(${cc[0]}, ${cc[1]}, ${cc[2]}, 0.9)`);
  innerCore.addColorStop(0.7, `rgba(${cc[0]}, ${cc[1]}, ${cc[2]}, 0.7)`);
  innerCore.addColorStop(1,   "rgba(255, 210, 160, 0.4)");
  x.fillStyle = innerCore;
  x.beginPath(); x.arc(half, half, radius, 0, Math.PI * 2); x.fill();

  x.save();
  x.globalCompositeOperation = "screen";
  x.globalAlpha = 0.12;
  const corona = x.createRadialGradient(half, half, radius * 0.9, half, half, radius * 2.5);
  corona.addColorStop(0,   "rgba(255, 245, 210, 0.25)");
  corona.addColorStop(0.5, "rgba(255, 230, 180, 0.15)");
  corona.addColorStop(1,   "rgba(255, 200, 150, 0)");
  x.fillStyle = corona;
  x.beginPath(); x.arc(half, half, radius * 2.5, 0, Math.PI * 2); x.fill();
  x.restore();

  return c;
}

// Where the sun is on screen right now (shared by the 2D sprite, the WebGL
// sun, and the planets' light direction). Reused object - no per-frame garbage.
const SUN = { x: 0, y: 0, scale: 1 };
function updateSunPos() {
  const parallaxFactor = 0.0002 * 15;
  SUN.scale = Math.min(bgW, bgH) / 1000;
  SUN.x = bgW * DISTANT_SUN.x + (mouseX - bgW/2) * parallaxFactor;
  SUN.y = bgH * DISTANT_SUN.y + (mouseY - bgH/2) * parallaxFactor;
}

function renderDistantSun(ctx, now) {
  if (!missionStarted || reduceMotion) return;
  if (gfxMode) return;   // the WebGL layer draws the sun (see drawUI)

  updateSunPos();
  const scale = SUN.scale;
  const key = Math.round(scale * 100);
  if (!sunSprite || sunSpriteKey !== key) { sunSprite = buildSunSprite(scale); sunSpriteKey = key; }

  const pulse = 1.0 + Math.sin(now * DISTANT_SUN.pulseSpeed) * DISTANT_SUN.pulseAmount;
  const half = (sunSprite.width / 2) * pulse;
  ctx.drawImage(sunSprite, SUN.x - half, SUN.y - half, half * 2, half * 2);
}

// ========================== DISTANT SCOUT SILHOUETTES ==========================
const SCOUTS = [];
let scoutLastUpdate = 0;
const SCOUT_UPDATE_INTERVAL = 50;

function initScouts() {
  const count = 2;
  for (let i = 0; i < count; i++) {
    SCOUTS.push({
      x: Math.random() * bgW,
      y: Math.random() * bgH * 0.3,
      speed: 0.12 + Math.random() * 0.18,
      size: 8 + Math.random() * 6,
      alpha: 0.1 + Math.random() * 0.07,
      time: Math.random() * Math.PI * 2
    });
  }
}

function drawScouts(ctx, now) {
  if (reduceMotion || !missionStarted) return;
  if (SCOUTS.length === 0) initScouts();

  const sinceScout = now - scoutLastUpdate;
  const doUpdate = sinceScout >= SCOUT_UPDATE_INTERVAL;
  // scale each step by the time that really passed since the last one
  const sk = Math.min(4, sinceScout / SCOUT_UPDATE_INTERVAL);
  if (doUpdate) scoutLastUpdate = now;

  ctx.save();
  SCOUTS.forEach(s => {
    if (doUpdate) {
      s.time += 0.0005 * sk;
      s.x += Math.sin(s.time) * 0.18 * sk;
      s.y += s.speed * sk;
      if (s.x < -40) s.x = bgW + 40;
      if (s.x > bgW + 40) s.x = -40;
      if (s.y > bgH + 40) {
        s.y = -40;
        s.x = Math.random() * bgW;
      }
    }
    // Simple chevron / dart silhouette - original, not franchise homage
    ctx.globalAlpha = s.alpha;
    ctx.fillStyle = "rgba(170, 190, 220, 0.65)";
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - s.size * 0.55);
    ctx.lineTo(s.x + s.size * 0.55, s.y + s.size * 0.35);
    ctx.lineTo(s.x, s.y + s.size * 0.12);
    ctx.lineTo(s.x - s.size * 0.55, s.y + s.size * 0.35);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();
}

// (nebula is baked into the background cache - see rebuildBgGradient)

function renderStars(dt = 16.7) {
  const now = performance.now();

  // paint bg (nebula + stars pre-baked at device res; 1:1 copy, no filtering)
  bctx.save();
  bctx.setTransform(1, 0, 0, 1, 0, 0);
  if (skyPadded && skyW === bgW && skyH === bgH && skyDpr === dpr) {
    // pointer parallax: the deep sky slides opposite to the cursor, a few px.
    // Whole device pixels only - a fractional offset would re-filter (blur)
    // every star and cost a full-screen resample per frame.
    if (!reduceMotion) {
      const tx = -((mouseX - bgW / 2) / Math.max(1, bgW)) * SKY_PAD * 1.6;
      const ty = -((mouseY - bgH / 2) / Math.max(1, bgH)) * SKY_PAD * 1.6;
      const a = Math.min(1, 1 - Math.pow(0.93, dt / 16.7));
      skyOx += (tx - skyOx) * a;
      skyOy += (ty - skyOy) * a;
    }
    bctx.drawImage(bgGradient,
      Math.round((skyOx - SKY_PAD) * dpr),
      Math.round((skyOy - SKY_PAD) * dpr));
  } else if (skyW === bgW && skyH === bgH && skyDpr === dpr) {
    bctx.drawImage(bgGradient, 0, 0);
  } else {
    // viewport changed and the re-bake is pending - stretch the old sky
    bctx.drawImage(bgGradient, 0, 0, bg.width, bg.height);
  }
  bctx.restore();

  // Draw distant sun/planet BEFORE stars (so stars appear in front)
  renderDistantSun(bctx, now);
  
  // Distant scout silhouettes
  drawScouts(bctx, now);

  // adaptive quality while page/tab hidden (skip work)
  const hidden = document.visibilityState === "hidden";
  const step = hidden ? 3 : STAR_STEP;

  // punchy ramp-up, smooth wind-down - feels like a hyperspace kick
  const rampBase = warpTarget > starSpeed ? 0.88 : 0.95;
  starSpeed += (warpTarget - starSpeed) * Math.min(1, 1 - Math.pow(rampBase, dt / 16.7));
  const cx = bgW/2, cy = bgH/2;
  const parallaxFactor = starSpeed > 0.02 ? 0.0006 : 0.00008;
  const parallaxX = (mouseX - cx) * parallaxFactor;
  const parallaxY = (mouseY - cy) * parallaxFactor;

  if (starSpeed < 0.01) {
    bctx.fillStyle = "#fff";
    // twinkle chance per star is per SECOND (not per frame), so a 144 Hz
    // display doesn't sparkle more than a 60 Hz one
    const twChance = 0.075 * Math.min(100, dt) / 1000;
    // brightness eases toward its target at the same rate per second on any display
    const fadeA = 1 - Math.pow(0.95, Math.min(100, dt) / 16.667);
    for (let k = 0; k < stars.length; k += step) {
      const s = stars[k];
      if (s.twEnd === 0 && Math.random() < twChance) { s.twEnd = now + 800; s.ta = 1.0; }
      if (s.twEnd && now >= s.twEnd) { s.twEnd = 0; s.ta = s.base; }
      if (!s.twEnd && now >= s.next) {
        s.next = now + 500 + Math.random() * 1500;
        s.ta = s.base + (Math.random() * 0.15 - 0.07);
        s.ta = Math.min(0.7, Math.max(0.05, s.ta));
      }
      s.a += (s.ta - s.a) * fadeA;
      const rx = cx + s.x + parallaxX*40;
      const ry = cy + s.y + parallaxY*40;
      // PERF: fillRect instead of arc - identical look at 1-2px, far cheaper
      bctx.globalAlpha = Math.max(0, Math.min(1, s.a));
      if (s.twEnd) {
        // a twinkle flares into a tiny four-point glint
        bctx.fillRect(rx - 2.4, ry - 0.5, 4.8, 1);
        bctx.fillRect(rx - 0.5, ry - 2.4, 1, 4.8);
        bctx.fillRect(rx - 0.9, ry - 0.9, 1.8, 1.8);
      } else {
        bctx.fillRect(rx - 0.8, ry - 0.8, 1.6, 1.6);
      }
    }
    bctx.globalAlpha = 1;
  } else {
    // --- WARP - rendered by the WarpFX module (3 strokes + 1 blit total) ---
    const speedNorm = Math.min(1, starSpeed / CONFIG.STARS.WARP_SPEED);
    WarpFX.render(bctx, cx, cy, Math.hypot(bgW, bgH) * 0.56, speedNorm, dt, starTint);
  }
  updateMeteors(bctx, Math.min(100, dt) / 16.667);
}

// Helper: choose a warp theme (bias to cool)
function pickWarpTheme(preferred = true){
  const pool = preferred ? COOL_THEMES : ALL_THEMES;
  return pool[Math.floor(Math.random()*pool.length)];
}

function startWarp(theme = pickWarpTheme(true)){
  // Mark orbit as started - distant sun appears
  missionStarted = true;

  // Soft distant scouts (not franchise homage)
  if (SCOUTS.length === 0) initScouts();
  
  // Safety: remove previous theme classes
  warpOverlay.classList.remove("theme-cyan","theme-violet","theme-magma","theme-emerald","pulse");
  if (theme) warpOverlay.classList.add(theme);
  setStarTintFromTheme(theme);                       // <-- NEW: tint stars to match theme
  if (CONFIG.WARP.USE_PULSE) warpOverlay.classList.add("pulse");

  warpOverlay.hidden = false;
  warpOverlay.classList.add("active");
  bg.classList.add("is-warping");                    // zoom punch, see .bg-canvas.is-warping
  warpTarget = CONFIG.STARS.WARP_SPEED;

  setTimeout(() => {
    intro.style.display = "none";
    stage.hidden = false;
    resizeAll();
    ensureShip();
    ensureShip3D();
  }, CONFIG.WARP.ENTER_FADE_MS);

  // Warm planet PNGs only AFTER the warp fully settles - fetching/decoding
  // megabytes of images during the warp animation caused visible stutter
  setTimeout(() => {
    if (gfxMode) return; // planets are drawn procedurally in WebGL - no artwork to fetch
    try {
      const allTargets = ROOMS.flatMap(room => room.targets);
      const seen = new Set();
      const urls = [];
      allTargets.forEach(t => {
        if (t.noSprite) return;
        const key = (t.name || "").toLowerCase().replace(/[^a-z0-9]/g,'');
        if (!key) return;
        const file = FILE_OVERRIDE[key] || key;
        const url = `assets/planets/${file}.png`;
        if (!seen.has(url)) { seen.add(url); urls.push(url); }
      });
      if (urls.length) {
        if ('requestIdleCallback' in window) requestIdleCallback(() => warmImagesSequential(urls), { timeout: 4_000 });
        else setTimeout(() => warmImagesSequential(urls), 500);
      }
    } catch {}
  }, CONFIG.WARP.ENTER_FADE_MS + CONFIG.WARP.HOLD_MS + CONFIG.WARP.EXIT_FADE_MS + 1500);

  setTimeout(() => {
    warpTarget = CONFIG.STARS.CRUISE_SPEED;
    warpOverlay.classList.remove("active","pulse");
    bg.classList.remove("is-warping");
    setTimeout(() => {
      warpOverlay.hidden = true;
      maybeShowCompass();
    }, CONFIG.WARP.EXIT_FADE_MS);
  }, CONFIG.WARP.ENTER_FADE_MS + CONFIG.WARP.HOLD_MS);
}

// ========================== PLANETS & DATA ==========================
const PLANETS = {
  amber:  { base:"#ffd84a", shade:"#f4b800", highlight:"#fff8c9", glow:"#ffe05e", ring:false },
  aqua:   { base:"#78d7ff", shade:"#3682ff", highlight:"#eaffff", glow:"#9edbff", ring:true,  ringColor:"rgba(160,210,255,.6)" },
  coral:  { base:"#ff9aa2", shade:"#ff4f6d", highlight:"#ffe9ec", glow:"#ffc3ca", ring:false },
  mint:   { base:"#9df6c7", shade:"#2ce6a1", highlight:"#eafff6", glow:"#aefbd7", ring:false },
  violet: { base:"#b99cff", shade:"#6e52ff", highlight:"#efeaff", glow:"#c9b3ff", ring:true,  ringColor:"rgba(185,156,255,.55)" }
};
const WARP_THEME = { amber:"theme-magma", aqua:"theme-cyan", coral:"theme-magma", mint:"theme-emerald", violet:"theme-violet" };

function makePlanetName(){
  const A=["Vy","Xe","Ka","Or","Ny","Au","Ze","Vo","Sy","Ty","Qui","Ara","Lo"];
  const B=["ris","thos","lune","dris","ron","vera","drax","lyx","phos","thia","nox","lyra","dune"];
  return A[Math.floor(Math.random()*A.length)]+B[Math.floor(Math.random()*B.length)];
}

const LINKS = {
  resume: SITE.links?.resume || "assets/docs/Raymond-Van-Der-Walt-Resume.pdf",
  github: SITE.links?.github || "https://github.com/",
  linkedin: SITE.links?.linkedin || "https://www.linkedin.com/",
  w4d: SITE.links?.whats4dinner || "https://whts4dinner.com",
  email: (SITE.links?.email && `mailto:${SITE.links.email}`) || (SITE.contact?.email && `mailto:${SITE.contact.email}`) || "mailto:Raymondvdw@gmail.com"
};

// inline SVG icons for link buttons
const ICONS = {
  resume: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm4 18H6V4h7v5h5v11zM8 12h8v2H8v-2zm0 4h8v2H8v-2z"/></svg>`,
  github: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55v-2.15c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.59.23 2.76.11 3.05.73.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.25 5.67.41.35.77 1.04.77 2.1v3.12c0 .3.21.66.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>`,
  linkedin: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45z"/></svg>`,
  email: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4.24-8 5-8-5V6l8 5 8-5v2.24z"/></svg>`,
  w4d: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z"/></svg>`
};

// helper to reuse link row
function renderLinksRow(){
  return `
    <div class="link-row">
      <a class="link-btn" href="${LINKS.resume}" target="_blank" rel="noopener">${ICONS.resume}Resume</a>
      <a class="link-btn" href="${LINKS.github}" target="_blank" rel="noopener">${ICONS.github}GitHub</a>
      <a class="link-btn" href="${LINKS.linkedin}" target="_blank" rel="noopener">${ICONS.linkedin}LinkedIn</a>
      <a class="link-btn" href="${LINKS.w4d}" target="_blank" rel="noopener">${ICONS.w4d}Whts4dinner</a>
      <a class="link-btn" href="${LINKS.email}">${ICONS.email}Email</a>
    </div>`;
}

// ---------- Contact form endpoint (optional) ----------
const CONTACT_ENDPOINT = (SITE.forms && SITE.forms.contact) || (SITE.contact && SITE.contact.formEndpoint) || "";

// ---------- Skills ----------
const SKILLS = (SITE.skills || []).map(g => ({
  title: g.group || g.title || "Skills",
  accent: String(g.accent || SITE.skillsPlanet?.palette || "aqua").toLowerCase(),
  mark: g.mark || (g.group || "SK").slice(0, 2).toUpperCase(),
  items: (g.items || []).map(it => ({ name: it.name, pct: it.level ?? it.pct ?? 0 })),
  badges: g.badges || []
}));

function skillFillClass(accent){
  const p = String(accent || "aqua").toLowerCase();
  if (p === "amber" || p === "gold") return "skill__fill--amber";
  if (p === "coral") return "skill__fill--coral";
  if (p === "mint" || p === "emerald") return "skill__fill--mint";
  if (p === "violet" || p === "purple") return "skill__fill--violet";
  return "skill__fill--aqua";
}

function skillLevelLabel(pct){
  if (pct >= 88) return "Expert";
  if (pct >= 78) return "Strong";
  if (pct >= 68) return "Solid";
  return "Building";
}

function renderSkillsHTML(){
  const all = SKILLS.flatMap(g => g.items);
  const avg = all.length
    ? Math.round(all.reduce((sum, s) => sum + s.pct, 0) / all.length)
    : 0;
  const expert = all.filter(s => s.pct >= 88).length;
  const top = [...all].sort((a, b) => b.pct - a.pct).slice(0, 5);

  const groups = SKILLS.map((g, gi) => {
    const fill = skillFillClass(g.accent);
    const rows = g.items.map((s, si) => `
      <div class="skill" style="--i:${si}">
        <div class="skill__row">
          <div class="skill__name">${s.name}</div>
          <div class="skill__meta">
            <span class="skill__tier">${skillLevelLabel(s.pct)}</span>
            <span class="skill__pct">${s.pct}%</span>
          </div>
        </div>
        <div class="skill__bar" aria-hidden="true">
          <div class="skill__fill ${fill}" style="--w:${s.pct}%; --delay:${0.08 + si * 0.06}s"></div>
        </div>
      </div>`).join("");
    const badges = g.badges?.length
      ? `<div class="badges">${g.badges.map(b => `<span class="badge">${b}</span>`).join("")}</div>`
      : "";
    return `
      <section class="skill-group skill-group--${g.accent}" style="--gi:${gi}">
        <header class="skill-group__head">
          <span class="skill-group__mark" aria-hidden="true">${g.mark}</span>
          <div>
            <h3 class="skill-group__title">${g.title}</h3>
            <p class="skill-group__count">${g.items.length} systems</p>
          </div>
        </header>
        <div class="skill-group__body">${rows}</div>
        ${badges}
      </section>`;
  }).join("");

  const chips = top.map(s =>
    `<span class="skills__chip"><strong>${s.name}</strong><em>${s.pct}%</em></span>`
  ).join("");

  return `
    <div class="skills-panel">
      <div class="skills__hero">
        <div>
          <p class="skills__kicker">Loadout</p>
          <p class="skills__summary">
            Cinematic UI and performance-first tooling:
            <strong>${all.length}</strong> skills across
            <strong>${SKILLS.length}</strong> tracks · avg
            <strong>${avg}%</strong> ·
            <strong>${expert}</strong> expert-tier.
          </p>
        </div>
        <div class="skills__stats" aria-label="Skills snapshot">
          <div class="skills__stat"><span>${SKILLS.length}</span><small>Tracks</small></div>
          <div class="skills__stat"><span>${all.length}</span><small>Skills</small></div>
          <div class="skills__stat"><span>${avg}%</span><small>Avg</small></div>
        </div>
      </div>
      <div class="skills__signature">
        <p class="skills__signature-label">Signature stack</p>
        <div class="skills__chips">${chips}</div>
      </div>
      <div class="skills">${groups}</div>
      ${renderLinksRow()}
    </div>`;
}

// Skills planet config
const skillsCfg = SITE.skillsPlanet || {};
const skillsPalette = PLANETS[(skillsCfg.palette || "violet")] || PLANETS.violet;
const SKILLS_PLANET = {
  name: skillsCfg.name || makePlanetName(),
  label: skillsCfg.label || "My Skills",
  r: Math.max(36, Math.min(80, (skillsCfg.size || 54))),
  planet: skillsPalette,
  asteroids: { count: 130, inner: 1.6, outer: 2.15, tilt: -0.28 }
};

// ---------- Video helper ----------
function renderVideo(url){
  if (!url) return "";
  const safe = String(url).trim();
  try {
    const u = new URL(safe, window.location.href);
    const href = u.href;

    // YouTube
    if (/youtube\.com\/watch|youtu\.be\//i.test(href)) {
      const id = href.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/)?.[1] || "";
      if (id) {
        return `<div class="video-wrap"><iframe src="https://www.youtube.com/embed/${id}?rel=0" title="Video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
      }
    }
    // Vimeo
    if (/vimeo\.com\/(\d+)/i.test(href)) {
      const vid = href.match(/vimeo\.com\/(\d+)/i)[1];
      return `<div class="video-wrap"><iframe src="https://player.vimeo.com/video/${vid}" title="Video" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
    }
    // MP4 direct
    if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(href)) {
      return `<div class="video-wrap"><video src="${href}" controls playsinline preload="metadata"></video></div>`;
    }
  } catch {}
  return "";
}

// ---------- Case studies ----------
function casePreviewGallery(cs){
  const shots = Array.isArray(cs.previews) ? cs.previews.filter(Boolean) : [];
  const fallback = cs.hero || cs.thumb || "";
  if (!shots.length && fallback) shots.push(fallback);
  if (!shots.length) return `<div class="case__preview-empty">Preview coming soon</div>`;

  const main = shots[0];
  const listAttr = shots.map(s => encodeURIComponent(s)).join("|");
  const thumbs = shots.map((src, i) => `
    <button type="button" class="case__thumb${i === 0 ? " is-active" : ""}" data-preview-src="${src}" data-preview-index="${i}" aria-label="Show preview ${i + 1}">
      <img src="${src}" alt="" loading="lazy" decoding="async" onerror="this.parentElement.style.display='none'">
    </button>`).join("");

  return `
    <div class="case__gallery" data-case-gallery data-preview-list="${listAttr}">
      <button type="button" class="case__preview-frame" data-open-lightbox aria-label="Open preview fullscreen">
        <img class="case__hero" src="${main}" alt="${cs.title} preview" loading="lazy" decoding="async"
          onerror="this.onerror=null;this.src='${cs.thumb || fallback || ""}';">
        <span class="case__zoom-hint" aria-hidden="true">Click to enlarge</span>
      </button>
      ${shots.length > 1 ? `<div class="case__thumbs">${thumbs}</div>` : ""}
    </div>`;
}

let lightbox;
let lightboxState = { srcs: [], index: 0 };

function ensureLightbox(){
  if (lightbox) return lightbox;
  lightbox = document.createElement("div");
  lightbox.id = "preview-lightbox";
  lightbox.hidden = true;
  lightbox.setAttribute("role", "dialog");
  lightbox.setAttribute("aria-modal", "true");
  lightbox.setAttribute("aria-label", "Image preview");
  lightbox.innerHTML = `
    <div class="lightbox__backdrop" data-lightbox-close></div>
    <div class="lightbox__dialog">
      <button type="button" class="lightbox__close" data-lightbox-close aria-label="Close preview">×</button>
      <button type="button" class="lightbox__nav lightbox__nav--prev" data-lightbox-prev aria-label="Previous image">‹</button>
      <figure class="lightbox__figure">
        <img class="lightbox__img" alt="Project preview">
        <figcaption class="lightbox__caption"></figcaption>
      </figure>
      <button type="button" class="lightbox__nav lightbox__nav--next" data-lightbox-next aria-label="Next image">›</button>
    </div>`;
  document.body.appendChild(lightbox);

  lightbox.addEventListener("click", (e) => {
    if (e.target.closest("[data-lightbox-close]")) closeLightbox();
    else if (e.target.closest("[data-lightbox-prev]")) stepLightbox(-1);
    else if (e.target.closest("[data-lightbox-next]")) stepLightbox(1);
  });

  // Thumb-friendly swipe between previews
  let touchX = 0, touchY = 0, swiping = false;
  lightbox.addEventListener("touchstart", (e) => {
    const t = e.changedTouches?.[0];
    if (!t) return;
    touchX = t.clientX; touchY = t.clientY; swiping = true;
  }, { passive: true });
  lightbox.addEventListener("touchend", (e) => {
    if (!swiping) return;
    swiping = false;
    const t = e.changedTouches?.[0];
    if (!t) return;
    const dx = t.clientX - touchX;
    const dy = t.clientY - touchY;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
    stepLightbox(dx < 0 ? 1 : -1);
  }, { passive: true });

  document.addEventListener("keydown", (e) => {
    if (!lightbox || lightbox.hidden) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeLightbox(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); stepLightbox(-1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); stepLightbox(1); }
  }, true);

  return lightbox;
}

function renderLightbox(){
  if (!lightbox) return;
  const { srcs, index } = lightboxState;
  const img = lightbox.querySelector(".lightbox__img");
  const caption = lightbox.querySelector(".lightbox__caption");
  const prev = lightbox.querySelector("[data-lightbox-prev]");
  const next = lightbox.querySelector("[data-lightbox-next]");
  const src = srcs[index] || "";
  img.src = src;
  caption.textContent = srcs.length > 1 ? `${index + 1} / ${srcs.length}` : "";
  const multi = srcs.length > 1;
  prev.hidden = !multi;
  next.hidden = !multi;
}

function openLightbox(srcs, index = 0){
  const list = (srcs || []).filter(Boolean);
  if (!list.length) return;
  ensureLightbox();
  lightboxState = { srcs: list, index: Math.max(0, Math.min(index, list.length - 1)) };
  renderLightbox();
  lightbox.hidden = false;
  document.documentElement.classList.add("lightbox-open");
  lightbox.querySelector(".lightbox__close")?.focus?.();
}

function closeLightbox(){
  if (!lightbox || lightbox.hidden) return;
  lightbox.hidden = true;
  document.documentElement.classList.remove("lightbox-open");
  const img = lightbox.querySelector(".lightbox__img");
  if (img) img.removeAttribute("src");
}

function stepLightbox(delta){
  const { srcs } = lightboxState;
  if (!srcs.length) return;
  lightboxState.index = (lightboxState.index + delta + srcs.length) % srcs.length;
  renderLightbox();
}

function bindCaseGalleries(root){
  root?.querySelectorAll?.("[data-case-gallery]")?.forEach(gallery => {
    const hero = gallery.querySelector(".case__hero");
    const openBtn = gallery.querySelector("[data-open-lightbox]");
    const list = (gallery.getAttribute("data-preview-list") || "")
      .split("|")
      .map(s => { try { return decodeURIComponent(s); } catch { return s; } })
      .filter(Boolean);
    let activeIndex = 0;

    const setActive = (src, index) => {
      activeIndex = index;
      if (hero && src) hero.src = src;
      gallery.querySelectorAll(".case__thumb").forEach(b => b.classList.remove("is-active"));
      const active = gallery.querySelector(`.case__thumb[data-preview-index="${index}"]`);
      active?.classList.add("is-active");
      active?.scrollIntoView?.({ inline: "center", block: "nearest", behavior: "smooth" });
    };

    gallery.querySelectorAll(".case__thumb").forEach(btn => {
      btn.addEventListener("click", () => {
        const src = btn.getAttribute("data-preview-src");
        const index = Number(btn.getAttribute("data-preview-index") || 0);
        setActive(src, index);
      });
    });

    openBtn?.addEventListener("click", () => {
      openLightbox(list, activeIndex);
    });

    // Swipe main preview left/right on touch devices
    let tx = 0, ty = 0, tracking = false;
    openBtn?.addEventListener("touchstart", (e) => {
      const t = e.changedTouches?.[0];
      if (!t) return;
      tx = t.clientX; ty = t.clientY; tracking = true;
    }, { passive: true });
    openBtn?.addEventListener("touchend", (e) => {
      if (!tracking || list.length < 2) { tracking = false; return; }
      tracking = false;
      const t = e.changedTouches?.[0];
      if (!t) return;
      const dx = t.clientX - tx;
      const dy = t.clientY - ty;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
      const next = (activeIndex + (dx < 0 ? 1 : -1) + list.length) % list.length;
      setActive(list[next], next);
    }, { passive: true });
  });
}

function statusBadge(status){
  if (status === "live") return `<span class="status-badge status-badge--live">Live</span>`;
  if (status === "built") return `<span class="status-badge status-badge--built">Built</span>`;
  if (status === "prototype") return `<span class="status-badge status-badge--proto">Prototype</span>`;
  return "";
}

function caseStudyHTML(cs){
  const pills = (cs.stack||cs.tags||[]).map(t=>`<span class="pill">${t}</span>`).join("");
  const bullets = (cs.points||cs.bullets||[]).map(b=>`<li>${b}</li>`).join("");
  const links = (cs.links||[]).map(l=>`<a class="link-btn" href="${l.href}" target="_blank" rel="noopener">${l.label}</a>`).join("");
  const gallery = casePreviewGallery(cs);
  const video = cs.video ? renderVideo(cs.video) : "";
  const badge = statusBadge(cs.status);
  const meta = [
    cs.role ? `<div class="case__meta-item"><span class="case__meta-label">Role</span><span>${cs.role}</span></div>` : "",
    cs.year ? `<div class="case__meta-item"><span class="case__meta-label">Year</span><span>${cs.year}</span></div>` : "",
    cs.type ? `<div class="case__meta-item"><span class="case__meta-label">Type</span><span>${cs.type}</span></div>` : ""
  ].filter(Boolean).join("");
  const section = (label, body) => body
    ? `<section class="case__block"><h4 class="case__block-title">${label}</h4><p class="case__block-body">${body}</p></section>`
    : "";
  const highlights = (cs.highlights||[]).map(h => `
    <div class="case__stat">
      <strong class="case__stat-value">${h.value}</strong>
      <span class="case__stat-label">${h.label}</span>
    </div>`).join("");
  return `
    <article class="case case--rich">
      <header class="case__intro">
        <div class="case__heading">
          <h3 class="case__title">${cs.title}</h3>
          ${badge}
        </div>
        <p class="case__summary">${cs.summary}</p>
        ${meta ? `<div class="case__meta">${meta}</div>` : ""}
        ${highlights ? `<div class="case__stats">${highlights}</div>` : ""}
        <div class="pills">${pills}</div>
      </header>
      <div class="case__media">
        ${gallery}${video}
      </div>
      <div class="case__body">
        ${section("The problem", cs.problem)}
        ${section("What I built", cs.solution)}
        ${bullets ? `<section class="case__block"><h4 class="case__block-title">Highlights</h4><ul class="case__bullets">${bullets}</ul></section>` : ""}
        ${section("Outcome", cs.outcome)}
        ${links ? `<div class="link-row case__actions">${links}</div>` : ""}
      </div>
    </article>`;
}
const CASE_A = {
  title:"Horror Mission HUD",
  summary:"Cinematic, moment-to-moment HUD for objectives, markers, and state transitions in a horror FPS.",
  role:"UI/UX · Blueprints + UMG/CommonUI",
  year:"2025",
  type:"Game UI",
  stack:["UE5","UMG/CommonUI","Blueprints","HUD","Materials"],
  status:"prototype",
  problem:"Horror games die when the HUD feels like a spreadsheet. Players need guidance that stays diegetic, readable in the dark, and cheap on frame time.",
  solution:"A state-driven mission HUD with timed objective beats, distance-gated markers, and screen-edge hints, all budgeted for 60fps+ on mid-range hardware.",
  outcome:"A reusable horror HUD pattern with cinematic transitions that still respects a hard performance budget.",
  highlights:[
    { value:"60fps+", label:"HUD budget target" },
    { value:"UMG", label:"CommonUI widgets" },
    { value:"Diegetic", label:"Marker language" }
  ],
  points:[
    "Objective pipeline with timed beats and diegetic transitions.",
    "Marker system with distance-gated hints and screen-edge indicators.",
    "Budgeted animation curves + lightweight materials.",
    "Data-driven design for fast iteration and polish passes."
  ],
  hero:"assets/images/cases/Demo.png",
  thumb:"assets/images/thumb-hud.svg",
  previews:[
    "assets/images/cases/Demo.png",
    "assets/images/cases/1.jpg",
    "assets/images/cases/2.jpg",
    "assets/images/cases/3.jpg"
  ],
  video:"",
  links:[{ label:"GitHub →", href:"https://github.com/KraToSza1/HorrorFPS" }]
};
const CASE_B = {
  title:"Will Tool: Dynamic PDF Builder",
  summary:"React app that turns smart forms into legally structured PDFs. The MVP is live and clients can click through it today.",
  role:"Frontend Lead · Full product slice",
  year:"2025",
  type:"Client MVP",
  stack:["React","TypeScript","PDF","Forms","Validation","Vercel"],
  status:"live",
  problem:"Legal document intake was slow, error-prone, and hard to turn into a clean printable PDF without manual cleanup.",
  solution:"A schema-driven question graph with autofill, validation, and a printer-friendly export pipeline that assembles structured PDFs from form state.",
  outcome:"A deployable MVP on Vercel that demonstrates the full path from intake to PDF for stakeholders.",
  highlights:[
    { value:"Live", label:"Vercel MVP" },
    { value:"Schema", label:"Question graph" },
    { value:"PDF", label:"Export pipeline" }
  ],
  points:[
    "Composable question graph with schema-backed output.",
    "Autofill + validation + printer-friendly themes.",
    "Export pipeline with embedded signatures (prototype).",
    "Production-ready demo path for client walkthroughs."
  ],
  hero:"assets/images/cases/previews/will/01-home.jpg",
  thumb:"assets/images/thumb-willtool.svg",
  previews:[
    "assets/images/cases/previews/will/01-home.jpg",
    "assets/images/cases/previews/will/02-scroll.jpg",
    "assets/images/cases/previews/will/03-mobile.jpg",
    "assets/images/cases/willtool.png"
  ],
  video:"",
  links:[
    { label:"Open live demo →", href:"https://mvp-tool-will-form-generator.vercel.app" },
    { label:"GitHub →", href:"https://github.com/KraToSza1/MVP-Tool-Will-Form-Generator" }
  ]
};
const CASE_C = {
  title:"Hack & Slash ARPG UI",
  summary:"Reusable CommonUI menu scaffolding with rotators, EnhancedInput, and animation hooks for an action RPG.",
  role:"Gameplay UI · UE5 (C++/BP)",
  year:"2025",
  type:"Game UI",
  stack:["UE5","C++","Blueprints","CommonUI","EnhancedInput","HUD"],
  status:"prototype",
  problem:"ARPG menus get brittle fast. Inventory, skills, and equipment each want their own navigation rules, skins, and input paths.",
  solution:"A slot-based CommonUI framework with data-driven options, EnhancedInput mapping, rotators, and style assets so menus stay consistent and skinnable.",
  outcome:"A reusable menu foundation that can grow with combat systems without rewriting focus and input every time.",
  highlights:[
    { value:"CommonUI", label:"Menu system" },
    { value:"C++/BP", label:"Hybrid stack" },
    { value:"Input", label:"EnhancedInput" }
  ],
  points:[
    "Slot-based widgets with data-driven options.",
    "Controller/keyboard navigation rules and sound cues.",
    "Rotators for inventory, skills, and equipment.",
    "Skinning via style assets and data tables.",
    "Animation hooks for cinematic transitions."
  ],
  hero:"assets/images/cases/Equipped Axe.png",
  thumb:"assets/images/thumb-commonui.svg",
  previews:[
    "assets/images/cases/Equipped Axe.png",
    "assets/images/cases/2.jpg",
    "assets/images/cases/3.jpg",
    "assets/images/cases/4.jpg"
  ],
  video:"",
  links:[{ label:"GitHub →", href:"https://github.com/KraToSza1/SlashRPG" }]
};
const CASE_W4D = {
  title:"Whts4dinner.com",
  summary:"Our flagship product: a recipe finder and meal-planning web app that answers \"what's for dinner?\" in seconds.",
  role:"Co-founder · Design · Build · Ship",
  year:"2025-26",
  type:"SaaS product",
  stack:["React","TypeScript","Tailwind","Supabase","OAuth","Spoonacular API","Stripe","Vercel"],
  status:"live",
  problem:"People waste time staring at the fridge. Recipe sites are bloated, and planning dinner from ingredients on hand is still annoying.",
  solution:"A fast meal-planning product with recipe search, ingredient-aware discovery, OAuth accounts, serverless API proxying (Spoonacular), caching, and production auth via Supabase. Designed, built, and shipped with my beautiful partner.",
  outcome:"A live consumer product at whts4dinner.com with real accounts, ongoing iteration, and the full founder lifecycle, from idea to deploy to maintenance.",
  highlights:[
    { value:"Live", label:"Production SaaS" },
    { value:"Partners", label:"Built together" },
    { value:"OAuth", label:"Real accounts" },
    { value:"API", label:"Cached proxy" }
  ],
  points:[
    "End-to-end product: discovery, planning flows, auth, and hosting.",
    "Supabase auth (magic link + Google OAuth) with persisted preferences.",
    "Serverless Spoonacular proxy so API keys never hit the browser.",
    "Client + server caching for snappy recipe search.",
    "Stripe-ready billing path for paid tiers.",
    "Designed, developed, deployed and maintained with my beautiful partner."
  ],
  hero:"assets/images/cases/previews/w4d/01-home.jpg",
  thumb:"assets/images/thumb-w4d.svg",
  previews:[
    "assets/images/cases/previews/w4d/01-home.jpg",
    "assets/images/cases/previews/w4d/02-search.jpg",
    "assets/images/cases/previews/w4d/03-mobile.jpg"
  ],
  video:"",
  links:[
    { label:"Visit whts4dinner.com →", href:"https://whts4dinner.com" },
    { label:"GitHub →", href:"https://github.com/KraToSza1/whats-4-dinner" }
  ]
};
const CASE_D = {
  title:"Farmily: Mobile Foundations",
  summary:"Expo/React Native foundations for a farm-produce ordering app with auth and a PayFast payments plan.",
  role:"Mobile · React Native (Expo)",
  year:"2024-25",
  type:"Mobile prototype",
  stack:["React Native","Expo","TypeScript","Auth","PayFast"],
  status:"prototype",
  problem:"Farm produce ordering needed a mobile-first flow (browse, sign in, pay) without waiting for a full native team.",
  solution:"An Expo app skeleton with protected routes, theming, reusable components, and a clear PayFast integration plan.",
  outcome:"A solid mobile foundation ready to grow into a full ordering product.",
  highlights:[
    { value:"Expo", label:"Cross-platform" },
    { value:"Auth", label:"Protected routes" },
    { value:"PayFast", label:"Payments plan" }
  ],
  points:[
    "Auth flow + protected screens.",
    "Theming, icons, and responsive components.",
    "Payments integration plan (PayFast).",
    "Built as a product foundation for farm produce orders."
  ],
  hero:"assets/images/cases/1.jpg",
  thumb:"assets/images/thumb-farmily.svg",
  previews:[
    "assets/images/cases/1.jpg",
    "assets/images/cases/4.jpg",
    "assets/images/cases/3.jpg",
    "assets/images/cases/2.jpg"
  ],
  video:"",
  links:[{ label:"GitHub →", href:"https://github.com/KraToSza1/Farmilly_Mobile_App" }]
};
const CASE_STORIQ = {
  title:"StorIQ Location SEO Builder",
  summary:"A production cockpit for facility location pages. Generate and ship SEO-ready location pages at scale.",
  role:"Full-stack product build",
  year:"2026",
  type:"Internal / ops tool",
  stack:["React","TypeScript","SEO","Content Ops","Vercel"],
  status:"live",
  problem:"Multi-location businesses drown in near-duplicate location pages. Manual SEO copy doesn't scale and quality drifts.",
  solution:"A production cockpit that structures facility/location content, keeps local SEO fields consistent, and speeds page generation for publishing workflows.",
  outcome:"A live tooling surface teams can use to produce location pages without starting from a blank doc every time.",
  highlights:[
    { value:"SEO", label:"Location pages" },
    { value:"Ops", label:"Content cockpit" },
    { value:"Live", label:"On Vercel" }
  ],
  points:[
    "Structured workflows for facility / location page generation.",
    "Consistency checks aimed at local SEO fields and messaging.",
    "Shipped as a working tool people can use, not a mockup."
  ],
  hero:"assets/images/cases/previews/storiq/01-home.jpg",
  thumb:"assets/images/thumb-storiq.svg",
  previews:[
    "assets/images/cases/previews/storiq/01-home.jpg",
    "assets/images/cases/previews/storiq/02-scroll.jpg",
    "assets/images/cases/previews/storiq/03-mobile.jpg"
  ],
  video:"",
  links:[
    { label:"Open live app →", href:"https://storiq-location-seo-builder.vercel.app" },
    { label:"GitHub →", href:"https://github.com/KraToSza1/storiq-location-seo-builder" }
  ]
};
const CASE_FORGE = {
  title:"ForgeQuest AI",
  summary:"Personalized Unreal learning through build / break / fix quests, with AI-guided practice for game developers.",
  role:"Product · AI UX · Web",
  year:"2026",
  type:"EdTech / AI",
  stack:["React","TypeScript","AI","UE5 Learning","Vercel"],
  status:"live",
  problem:"Learning Unreal from long courses is passive. People need short, active quests that force them to build, break, and repair systems.",
  solution:"A web learning experience that turns UE concepts into quest loops: build something, break it on purpose, then fix it. Practice paths are personalized.",
  outcome:"A live ForgeQuest experience focused on retention, clarity, and hands-on Unreal practice.",
  highlights:[
    { value:"Build", label:"Quest loop" },
    { value:"Break", label:"Failure practice" },
    { value:"Fix", label:"Retention" }
  ],
  points:[
    "Quest-style learning loops for Unreal concepts.",
    "Personalized practice paths for aspiring UE developers.",
    "Shipped web UX tuned for clarity and repeat sessions."
  ],
  hero:"assets/images/cases/previews/forge/01-home.jpg",
  thumb:"assets/images/thumb-forge.svg",
  previews:[
    "assets/images/cases/previews/forge/01-home.jpg",
    "assets/images/cases/previews/forge/02-scroll.jpg",
    "assets/images/cases/previews/forge/03-mobile.jpg"
  ],
  video:"",
  links:[
    { label:"Open ForgeQuest →", href:"https://forgequest-ai-web.vercel.app" },
    { label:"GitHub →", href:"https://github.com/KraToSza1/forgequest-ai" }
  ]
};
const CASE_QUOTE = {
  title:"QuotePilot AI",
  summary:"Lead, quote & follow-up PWA for service SMEs: capture leads, send quotes, follow up, get paid.",
  role:"Product · PWA · SME tooling",
  year:"2026",
  type:"SaaS / PWA",
  stack:["React","TypeScript","PWA","Supabase","AI Assist","Vercel"],
  status:"live",
  problem:"Quote-driven service SMEs lose work in WhatsApp threads and spreadsheets. Enterprise CRMs are too heavy when all you need is to send a quote and chase the payment.",
  solution:"A focused PWA: capture enquiries, draft/send quotes (with AI assist), schedule follow-ups, and keep the pipeline visible on mobile and desktop.",
  outcome:"A live pilot product with marketing site, auth, and an `/app` workspace aimed at real service businesses.",
  highlights:[
    { value:"PWA", label:"Mobile quoting" },
    { value:"AI", label:"Draft assist" },
    { value:"SME", label:"No heavy CRM" }
  ],
  points:[
    "Lead, quote and follow-up pipeline without enterprise CRM bloat.",
    "Mobile-friendly PWA so teams can quote on site.",
    "AI-assisted drafting to cut time-to-quote.",
    "Public marketing pages + authenticated app workspace."
  ],
  hero:"assets/images/cases/previews/quote/01-home.jpg",
  thumb:"assets/images/thumb-quote.svg",
  previews:[
    "assets/images/cases/previews/quote/01-home.jpg",
    "assets/images/cases/previews/quote/02-features.jpg",
    "assets/images/cases/previews/quote/03-pricing.jpg"
  ],
  video:"",
  links:[
    { label:"Open QuotePilot →", href:"https://quote-pilot-ai.vercel.app" },
    { label:"GitHub →", href:"https://github.com/KraToSza1/QuotePilot-AI" }
  ]
};
const CASE_CANTEEN = {
  title:"Elize's Canteen (MiniSME)",
  summary:"Corporate canteen ordering for MiniSME: menus, orders, and a clean daily flow for staff.",
  role:"Frontend · Product UI",
  year:"2026",
  type:"SME product demo",
  stack:["React","TypeScript","Vite","Vercel"],
  status:"live",
  problem:"Office canteens need a simple digital menu and order path that staff will actually use. A full restaurant platform is overkill.",
  solution:"A focused MiniSME canteen UI: browse the menu, place orders, and keep the operational surface clean for everyday use.",
  outcome:"A live demo product that shows how a small SME tool can feel polished and practical.",
  highlights:[
    { value:"SME", label:"Real context" },
    { value:"UI", label:"Daily ops" },
    { value:"Live", label:"Demo product" }
  ],
  points:[
    "Menu browsing and order flow for a corporate canteen.",
    "Operational UI aimed at daily staff use.",
    "Deployed MiniSME demo on Vercel."
  ],
  hero:"assets/images/cases/previews/canteen/01-home.jpg",
  thumb:"assets/images/thumb-canteen.svg",
  previews:[
    "assets/images/cases/previews/canteen/01-home.jpg",
    "assets/images/cases/previews/canteen/02-scroll.jpg",
    "assets/images/cases/previews/canteen/03-mobile.jpg"
  ],
  video:"",
  links:[
    { label:"Open live demo →", href:"https://mini-sme-elizes-canteen.vercel.app" },
    { label:"GitHub →", href:"https://github.com/KraToSza1/MiniSME-elizes-canteen" }
  ]
};
const CASE_MEDIA = {
  title:"Media.co.uk: Shopify Horizon",
  summary:"Client storefront for Media.co.uk: a full Horizon theme pass plus a custom OOH and Radio filter system.",
  role:"Shopify theme · client work for Marwan / ADSPLAY",
  year:"2026",
  type:"Client storefront",
  stack:["Shopify","Liquid","Horizon","Tailwind","Search & Discovery","Metafields"],
  status:"live",
  problem:"Buyers needed to pick a country, then move between Out of Home and Radio without losing that context. Stock collection links dropped filters, and station detail lived in modals that did not follow campaign length.",
  solution:"Customized the Horizon theme end to end: homepage country context carried into collection URLs, OOH/Radio sidebars for country, city, category and price, AJAX collection updates, a category switch that keeps the current filters, and radio/OOH modals with 1, 2 and 4 week pricing. Blog layout and structure were part of the same client engagement.",
  outcome:"Published on the live Media.co.uk Shopify store, with filter behavior wired to Shopify Search & Discovery metafields instead of a fake client-side list.",
  highlights:[
    { value:"Live", label:"media.co.uk" },
    { value:"Horizon", label:"Theme overhaul" },
    { value:"Filters", label:"Country + category" }
  ],
  hero:"assets/images/cases/previews/media/01-home.jpg",
  thumb:"assets/images/cases/previews/media/01-home.jpg",
  previews:[
    "assets/images/cases/previews/media/01-home.jpg",
    "assets/images/cases/previews/media/02-ooh.jpg"
  ],
  points:[
    "Homepage country choice is carried into OOH and Radio collection links.",
    "Filter sidebars for country, city, category, and min/max price, with AJAX grid updates.",
    "Switch between OOH and Radio without dropping the active filters.",
    "Station cards open detail modals with duration-based pricing.",
    "Theme templates, sections, and snippets rebuilt around the media marketplace, not a generic shop."
  ],
  links:[{ label:"Visit Media.co.uk →", href:"https://www.media.co.uk" }]
};
const CASE_FEEDBACK = {
  title:"Client Feedback Portal",
  summary:"Inbox for client feedback: one submission per engagement, owner replies, and a clear addressed state.",
  role:"Full-stack · Next.js + Supabase",
  year:"2026",
  type:"Client tool",
  stack:["Next.js","Supabase","Postgres RLS","Auth","Storage"],
  status:"live",
  problem:"Feedback scattered across email is hard to filter, reply to, and close.",
  solution:"A Next.js app where clients submit once per engagement and owners filter the inbox, reply, and mark items addressed. Postgres row-level security keeps each side on its own data.",
  outcome:"A live portal with auth, private storage, and an owner inbox.",
  highlights:[
    { value:"RLS", label:"Row security" },
    { value:"Inbox", label:"Owner workflow" },
    { value:"Live", label:"On Vercel" }
  ],
  hero:"assets/images/cases/previews/feedback/01-home.jpg",
  thumb:"assets/images/cases/previews/feedback/01-home.jpg",
  previews:["assets/images/cases/previews/feedback/01-home.jpg"],
  points:[
    "Client submit-once flow per engagement.",
    "Owner filters, replies, and marks items addressed.",
    "Supabase Auth, Postgres RLS, and private Storage."
  ],
  links:[{ label:"Open live app →", href:"https://client-feedback-portal-two.vercel.app" }]
};
const CASE_BRAND = {
  title:"Brand Design System",
  summary:"A brand expressed as code: design tokens, a React component library built only from those tokens, and a script that extracts tokens from PowerPoint theme XML.",
  role:"Design systems · frontend",
  year:"2026",
  type:"Design system",
  stack:["React","CSS","Design tokens","PowerPoint XML"],
  status:"built",
  problem:"Brand rules drift when they live in slide decks instead of the UI that ships.",
  solution:"tokens.json is the source of truth. CSS custom properties, element defaults, and components all read from it. A zero-dependency script pulls the exact tokens out of a PowerPoint theme so the system is extracted, not invented.",
  outcome:"A readable, machine-checkable brand system with components, layouts, and a demo that renders every piece.",
  highlights:[
    { value:"Tokens", label:"Single source" },
    { value:"11", label:"Components" },
    { value:"PPTX", label:"Token extract" }
  ],
  points:[
    "Design tokens as JSON, mirrored into CSS custom properties.",
    "Component library that is not allowed to invent colors outside the tokens.",
    "Extractor for PowerPoint theme XML."
  ],
  links:[{ label:"GitHub →", href:"https://github.com/KraToSza1/brand-design-system" }]
};
const CASE_DDQ = {
  title:"DDQ Consistency",
  summary:"A reference fix so a RAG questionnaire returns exactly one Yes, No, or Unknown per question.",
  role:"Evaluation pipeline",
  year:"2026",
  type:"AI reliability",
  stack:["Python","RAG","pytest","Static site"],
  status:"live",
  problem:"One model call for a whole questionnaire can drop questions. The response length is whatever came back, and a filter can shorten it again, with no error.",
  solution:"A pipeline that guarantees one result per question, with a browser bench and a pytest suite that runs the invariant across failure rates.",
  outcome:"A public interactive bench and a tested invariant: N questions in, N answers out.",
  highlights:[
    { value:"1:1", label:"Question to answer" },
    { value:"125", label:"Invariant runs" },
    { value:"Live", label:"Browser bench" }
  ],
  hero:"assets/images/cases/previews/ddq/01-home.jpg",
  thumb:"assets/images/cases/previews/ddq/01-home.jpg",
  previews:["assets/images/cases/previews/ddq/01-home.jpg"],
  points:[
    "Stops silent question loss from a single batched model call.",
    "Side-by-side demo that needs no API key.",
    "Tests cover the invariant from 0% to 100% failure rates."
  ],
  links:[
    { label:"Open the bench →", href:"https://kratosza1.github.io/ddq-consistency/" },
    { label:"GitHub →", href:"https://github.com/KraToSza1/ddq-consistency" }
  ]
};
const CASE_DAWN = {
  title:"Dawnward Learning",
  summary:"Eight-page static site for Dawnward Learning, built to Brand Guidelines v1.0.",
  role:"Frontend · static site",
  year:"2026",
  type:"Marketing site",
  stack:["HTML","CSS","JavaScript"],
  status:"built",
  problem:"The brand needed a site that matched the guidelines without a framework or a build step.",
  solution:"One shared stylesheet, one shared script, and eight pages. The deployable site is the dist folder.",
  outcome:"A brand-accurate static site that can be dropped on any host.",
  highlights:[
    { value:"8", label:"Pages" },
    { value:"0", label:"Build step" },
    { value:"v1", label:"Brand guidelines" }
  ],
  hero:"assets/images/cases/previews/dawnward/01-home.jpg",
  thumb:"assets/images/cases/previews/dawnward/01-home.jpg",
  previews:["assets/images/cases/previews/dawnward/01-home.jpg"],
  points:[
    "Applied the written brand guidelines instead of approximating them.",
    "Shared CSS and JS across every page.",
    "No framework and no install required to ship."
  ],
  links:[]
};
const CASE_STRIDE = {
  title:"Stride Rewards",
  summary:"Mobile-first web app for the Ovitoz fitness-to-earn beta.",
  role:"Product UI · Ovitoz",
  year:"2026",
  type:"Mobile web MVP",
  stack:["Mobile web","Dark UI","Rewards"],
  status:"prototype",
  problem:"The beta needed a phone-first rewards experience with a specific obsidian and glow visual system, not a generic fitness template.",
  solution:"A mobile-first rewards app skinned to the Ovitoz palette and structured for the beta MVP.",
  outcome:"A beta-ready mobile web surface for fitness-to-earn.",
  highlights:[
    { value:"Mobile", label:"First" },
    { value:"Ovitoz", label:"Beta MVP" },
    { value:"Glow", label:"Visual system" }
  ],
  points:[
    "Built to the specified dark obsidian gradient and accent glow.",
    "Structured as the Ovitoz beta, not a generic tracker.",
    "Mobile-first layout for the rewards loop."
  ],
  links:[]
};
const CASE_OVITOZ = {
  title:"Ovitoz Web Platform",
  summary:"Member portal, B2B portal, and super-admin for the Ovitoz fitness-to-earn platform.",
  role:"Product UI · Ovitoz",
  year:"2026",
  type:"Web platform",
  stack:["Responsive web","Member portal","B2B","Admin"],
  status:"prototype",
  problem:"The public app, members, business customers, and admins each needed a surface in the same dark glow system.",
  solution:"A responsive platform covering the member portal, B2B portal, and super-admin, aligned to the VIP beta and the healthy-lifestyle rewards pillar.",
  outcome:"One visual system across the public site and the three portals.",
  highlights:[
    { value:"3", label:"Portals" },
    { value:"B2B", label:"Business side" },
    { value:"Admin", label:"Super-admin" }
  ],
  points:[
    "Member, B2B, and super-admin surfaces in one system.",
    "Dark glow aesthetic carried through every portal.",
    "Scoped to the fitness rewards beta."
  ],
  links:[]
};
const CASE_MALL = {
  title:"Mall Pilot",
  summary:"Mall discovery and floor-plan prototype seeded from OpenStreetMap, with permission-aware indoor maps.",
  role:"Product · maps",
  year:"2026",
  type:"PWA prototype",
  stack:["React","TypeScript","Vite","PWA","OpenStreetMap"],
  status:"prototype",
  problem:"Public map data can find malls. It cannot pretend to be an official indoor route.",
  solution:"A React PWA that seeds Gauteng mall records from OpenStreetMap, keeps the license and source on each record, and treats indoor floor plans as permissioned data rather than scraped maps.",
  outcome:"A discovery prototype with an auditable open-data import and a separate path for official floor plans.",
  highlights:[
    { value:"OSM", label:"Open data seed" },
    { value:"ODbL", label:"Attribution kept" },
    { value:"PWA", label:"Installable" }
  ],
  points:[
    "Curated mall records normalized from OpenStreetMap.",
    "Raw Overpass response kept so the import can be audited.",
    "Indoor routing treated as permissioned floor-plan data."
  ],
  links:[]
};
const CASE_LIFE = {
  title:"Life Admin Copilot",
  summary:"Local document Q&A: files are embedded into SQLite and answered through a Fastify API and an Expo client.",
  role:"Full-stack · local-first",
  year:"2026",
  type:"Personal ops tool",
  stack:["Fastify","SQLite","Embeddings","Expo"],
  status:"built",
  problem:"Life admin documents are useless if the only way to search them is opening every PDF.",
  solution:"Ingest documents, embed them in a local SQLite store, and serve questions from a Fastify API to an Expo app. The corpus stays on the machine.",
  outcome:"A local-first copilot for personal documents, with no cloud document store.",
  highlights:[
    { value:"Local", label:"SQLite corpus" },
    { value:"API", label:"Fastify" },
    { value:"Expo", label:"Mobile client" }
  ],
  points:[
    "Document ingest and embeddings in a local database.",
    "Question answering through a small API.",
    "Expo client for asking from a phone."
  ],
  links:[]
};
const CASE_SEO = {
  title:"SEO Dashboard",
  summary:"Streamlit dashboard for domain SEO: on-page analysis, keywords, and backlinks.",
  role:"Data tool · Python",
  year:"2025-26",
  type:"Ops tool",
  stack:["Python","Streamlit","SEO"],
  status:"built",
  problem:"SEO checks spread across tabs and spreadsheets do not stay scoped to one domain.",
  solution:"A professional Streamlit dashboard with domain-level tracking, on-page analysis, keyword tracking, and backlink analytics.",
  outcome:"One place to manage more than one domain's SEO work.",
  highlights:[
    { value:"Domains", label:"Scoped analysis" },
    { value:"On-page", label:"Checks" },
    { value:"Python", label:"Streamlit" }
  ],
  points:[
    "Add and switch domains without mixing their stats.",
    "On-page, keyword, and backlink views in one app.",
    "Built as an operator tool, not a one-off script."
  ],
  links:[]
};
const CASE_PURGE = {
  title:"PurgeDeck",
  summary:"Windows maintenance app: cleanup, a game deck, sleep and focus modes, plus thermal and process attribution.",
  role:"Desktop · .NET",
  year:"2026",
  type:"Windows app",
  stack:["C#",".NET 10","WPF","SQLite"],
  status:"built",
  problem:"Cleanup tools either do too little or sleep processes that games and anti-cheat still need.",
  solution:"A personal Windows app with cleanup, a game deck, live sleep and focus modes, GPU and process attribution, and thermal and fan guidance. Protected game and anti-cheat processes are left running.",
  outcome:"A tested desktop app with UI smoke tests on both themes and a local database under LocalAppData.",
  highlights:[
    { value:".NET", label:"Windows app" },
    { value:"Focus", label:"Sleep mode" },
    { value:"Safe", label:"Games stay up" }
  ],
  points:[
    "Cleanup plus a game-oriented deck.",
    "Sleep and focus modes that refuse to suspend protected processes.",
    "Thermal, acoustic, GPU, and process views.",
    "UI tests cover both themes."
  ],
  links:[]
};
const CASE_POE = {
  title:"POE2 Progression Doctor",
  summary:"Local Path of Exile 2 companion that explains why a build is stuck. Read-only. No injection, no automation.",
  role:"Desktop companion",
  year:"2026",
  type:"Game companion",
  stack:["Local-first","Read-only files"],
  status:"built",
  problem:"Players get stuck and the usual advice is a wall of build-guide text.",
  solution:"A local companion that uses read-only file access and manual input to point at the next fix. It does not read memory, inject, automate input, or control the game.",
  outcome:"A safe progression tool that stays outside the game process.",
  highlights:[
    { value:"Read-only", label:"No injection" },
    { value:"Local", label:"On your machine" },
    { value:"Next", label:"What to fix" }
  ],
  points:[
    "Finds the next concrete fix for a stuck build.",
    "Read-only files and manual input only.",
    "Not affiliated with Grinding Gear Games."
  ],
  links:[]
};
const CASE_SOUL = {
  title:"Buried Alive Studios",
  summary:"Studio site for Buried Alive Studios and the flagship game Soulbound Logistics.",
  role:"Web · game studio",
  year:"2026",
  type:"Studio site",
  stack:["Next.js","React"],
  status:"built",
  problem:"An unreleased game still needs a studio home: brand, world, how it plays, and a press sheet.",
  solution:"A sectioned site from studio brand through the game's zones, play loop, press fact sheet, and wishlist contact.",
  outcome:"A complete studio and game presentation, ready to deploy.",
  highlights:[
    { value:"Studio", label:"Brand site" },
    { value:"Zones", label:"Game world" },
    { value:"Press", label:"Fact sheet" }
  ],
  points:[
    "Studio story and the Soulbound Logistics pitch on one site.",
    "World zones and play loop written for players and press.",
    "Contact and wishlist close the page."
  ],
  links:[]
};
const CASE_STUDIES = {
  title:"UE5 Studies",
  summary:"A 24-module Unreal Engine 5.8 curriculum inside one third-person project, with an Epic docs library and checkpoint gates.",
  role:"UE5 tools · curriculum",
  year:"2026",
  type:"Learning tool",
  stack:["UE5.8","Blueprints","C++","Desktop launcher"],
  status:"built",
  problem:"Unreal tutorials do not stack into one project, and the official docs are too large to browse beside the editor.",
  solution:"One Studies project. Twenty-four modules build a third-person game. A desktop launcher opens a path through those modules, a large Epic library index, genres, and question gates.",
  outcome:"A curriculum you can launch from the desktop and walk in order.",
  highlights:[
    { value:"24", label:"Modules" },
    { value:"UE 5.8", label:"One project" },
    { value:"Gates", label:"Checkpoints" }
  ],
  points:[
    "Modules stack into a single third-person game.",
    "Epic Learning and docs entries indexed beside the path.",
    "Question and checkpoint gates before you move on."
  ],
  links:[]
};
const CASE_INFERNO = {
  title:"Inferno: Retro FPS",
  summary:"A complete retro FPS drawn in a canvas: raycast walls, six weapons, and five themed levels.",
  role:"Game · canvas",
  year:"2026",
  type:"Playable game",
  stack:["Canvas","JavaScript","Raycasting"],
  status:"live",
  problem:"A portfolio game that needs an engine is a demo reel. This one had to run as plain script in the page.",
  solution:"Raycast rendering, sliding doors, six weapons, 19 enemy types, keycards, hazards, teleporters, a level editor, a daily challenge, and an ending cinematic. Every pixel is drawn in code.",
  outcome:"Playable from the Arcade planet on this site, including a mobile touch layout.",
  highlights:[
    { value:"6", label:"Weapons" },
    { value:"5", label:"Themed levels" },
    { value:"0", label:"Game engine" }
  ],
  points:[
    "Raycast walls, doors, lifts, and hazards.",
    "Weapons, keycards, and a bestiary including minibosses.",
    "Level editor, daily challenge, and co-op wraith ally.",
    "Open it from the Arcade planet."
  ],
  links:[]
};
const CASE_OATH = {
  title:"Silent Oath & Blood Rift",
  summary:"One link, two short games: a tactical FPS and an action RPG, routed by who is playing.",
  role:"Web games",
  year:"2026",
  type:"Game prototype",
  stack:["TypeScript","three.js","Kenney assets"],
  status:"prototype",
  problem:"Two different players needed two different five-minute games without two different URLs.",
  solution:"An identity gate sends one player into a tactical FPS and the other into a dungeon action RPG, using Kenney's factory, blaster, dungeon, and graveyard kits.",
  outcome:"A dual-game prototype that branches on the player instead of the link.",
  highlights:[
    { value:"2", label:"Games" },
    { value:"1", label:"Link" },
    { value:"~5m", label:"Each run" }
  ],
  points:[
    "Tactical FPS path with a factory and blaster kit.",
    "Action RPG path with dungeon and graveyard kits.",
    "The gate picks the game. The URL stays the same."
  ],
  links:[]
};
const CASE_MENU = {
  title:"UE5 Main Menu",
  summary:"A modular Unreal Engine 5 main menu, built as a complete UI rather than a single widget.",
  role:"Game UI · UE5",
  year:"2025",
  type:"Game UI",
  stack:["UE5","UMG","Blueprints"],
  status:"built",
  problem:"Main menus turn into one giant widget that cannot be restyled or extended.",
  solution:"A modular main-menu UI with separated screens so navigation, settings, and presentation can change independently.",
  outcome:"A finished menu system ready to drop into a game.",
  highlights:[
    { value:"Modular", label:"Screens" },
    { value:"UE5", label:"UMG" },
    { value:"Complete", label:"Menu flow" }
  ],
  points:[
    "Split the menu into modules instead of one widget.",
    "Built as a full front-end for a game, not a mock.",
    "Structured so later games can reuse the flow."
  ],
  links:[]
};
const CASE_MP = {
  title:"UE5 Multiplayer Setup",
  summary:"A baseline Unreal Engine 5 multiplayer setup for LAN and Steam online play.",
  role:"Gameplay · UE5",
  year:"2025",
  type:"Multiplayer foundation",
  stack:["UE5","C++","LAN","Steam"],
  status:"built",
  problem:"Every online prototype re-solves sessions, LAN discovery, and Steam before the game exists.",
  solution:"A small, explicit setup for LAN and Steam sessions so later games start from a working online skeleton.",
  outcome:"A reusable multiplayer baseline rather than a one-off match.",
  highlights:[
    { value:"LAN", label:"Local sessions" },
    { value:"Steam", label:"Online" },
    { value:"UE5", label:"Foundation" }
  ],
  points:[
    "LAN session flow for local play.",
    "Steam path for online sessions.",
    "Kept as a setup other UE5 games can start from."
  ],
  links:[]
};
const CASE_FOREX = {
  title:"Forex Assist",
  summary:"A machine-learning assistant for forex workflows, published as a research project.",
  role:"ML experiment",
  year:"2025",
  type:"Research project",
  stack:["Python","Machine learning"],
  status:"prototype",
  problem:"Manual chart watching does not scale into a repeatable research loop.",
  solution:"A machine-learning project aimed at assisting forex decisions, kept as an experiment with public source.",
  outcome:"A public research repo, not a broker or a promise of returns.",
  highlights:[
    { value:"ML", label:"Assist" },
    { value:"Python", label:"Research" },
    { value:"Public", label:"Source" }
  ],
  points:[
    "Explores machine learning as an assist for forex workflows.",
    "Source is public for review.",
    "It is research code, not financial advice."
  ],
  links:[{ label:"GitHub →", href:"https://github.com/KraToSza1/My_Forex_Trading_Machinelearning_Bot" }]
};

// ---------- Certifications (richer) ----------
const RAW_CERTS = (SITE.certifications && SITE.certifications.length ? SITE.certifications : [
  { name:"(Example) Meta Front-End Developer", issuer:"Coursera", year:"2024", link:"#", status:"complete" },
  { name:"(Example) Google UX Design", issuer:"Coursera", year:"2023", link:"#", status:"complete" },
  { name:"(Example) Advanced JavaScript", issuer:"Udemy", year:"2022", progress: 60 }
]);

function normalizeCert(c){
  // Accept: c.status, c.progress number, or c.progress string ("Completed", "In progress", "75%")
  const rawProg = (c.progress ?? "").toString().trim().toLowerCase();
  const rawStatus = (c.status ?? rawProg).toString().trim().toLowerCase();

  let status = "";         // "complete" | "in-progress" | "planned" | ""
  let pct;

  if (typeof c.progress === "number") {
    pct = Math.max(0, Math.min(100, c.progress));
    status = pct >= 100 ? "complete" : "in-progress";
  } else if (/^\d{1,3}%?$/.test(rawProg)) {
    pct = Math.max(0, Math.min(100, parseInt(rawProg, 10)));
    status = pct >= 100 ? "complete" : "in-progress";
  } else {
    if (rawStatus.includes("complete"))   { status = "complete";   pct = 100; }
    else if (rawStatus.includes("progress")) { status = "in-progress"; }
    else if (rawStatus.includes("plan"))  { status = "planned"; }
  }

  const safeLink = c.verify || c.link ? encodeURI(c.verify || c.link) : "";

  return {
    name: c.name || "",
    issuer: c.issuer || "",
    year: c.year || c.date || "",
    link: safeLink,
    skills: c.skills || [],
    image: c.image || c.cover || "",
    track: c.track || "",
    profile: c.profile || "",
    hero: !!c.hero,
    status, pct
  };
}

function statusBadgeHTML(status, pct){
  if (status === "complete" || pct === 100) {
    return `<span class="status-badge status-badge--live">Completed</span>`;
  }
  if (status === "in-progress" || (typeof pct === "number" && pct < 100)) {
    return `<span class="status-badge">In progress${typeof pct === "number" ? ` · ${pct}%` : ""}</span>`;
  }
  if (status === "planned") {
    return `<span class="status-badge">Planned</span>`;
  }
  return "";
}

function progressBarHTML(pct){
  if (typeof pct !== "number" || pct >= 100) return "";
  return `<div class="cert__progress" aria-hidden="true">
            <div class="cert__progress-fill" style="--w:${pct}%"></div>
          </div>`;
}

function certCardHTML(c){
  const meta = [c.issuer, c.year].filter(Boolean).join(" · ");
  const badge = statusBadgeHTML(c.status, c.pct);
  const bar = progressBarHTML(c.pct);
  const track = c.track ? `<span class="cert__track">${c.track}</span>` : "";
  const img = c.image
    ? `<img class="cert__cover" src="${c.image}" alt="" loading="lazy" decoding="async">`
    : `<div class="cert__cover cert__cover--fallback" aria-hidden="true"></div>`;
  const btn = c.link
    ? `<a class="link-btn" href="${c.link}" target="_blank" rel="noopener">View credential</a>`
    : "";

  return `
    <article class="cert-card${c.status === "complete" ? " cert-card--done" : ""}">
      <div class="cert__media">${img}${badge}</div>
      <div class="cert__body">
        ${track}
        <h3 class="cert__title">${c.name}</h3>
        <p class="cert__meta">${meta}</p>
        ${bar}
        ${btn ? `<div class="link-row cert__actions">${btn}</div>` : ""}
      </div>
    </article>`;
}

function certificationsHTML(){
  const all = (SITE.certifications?.length ? SITE.certifications : RAW_CERTS).map(normalizeCert);
  const showcase = all.filter(c => c.hero);
  const grid = showcase.length ? showcase : all.filter(c => c.status === "complete" || c.pct === 100).slice(0, 6);
  const activeCount = all.filter(c => !(c.status === "complete" || c.pct === 100)).length;
  const extraComplete = Math.max(0, all.filter(c => c.status === "complete" || c.pct === 100).length - grid.length);
  const profile = "https://www.udemy.com/user/raymond-van-der-walt/";

  return `
    <div class="certs">
      <div class="certs__hero">
        <div>
          <p class="certs__kicker">Credentials</p>
          <p class="certs__summary">
            A formal IIE Higher Certificate plus focused UE5 and React courses.
            These are the ones that matter for the work I do.
          </p>
        </div>
        <a class="link-btn" href="${profile}" target="_blank" rel="noopener">Udemy profile →</a>
      </div>

      <section class="certs__section">
        <h3 class="certs__heading">Highlights</h3>
        <div class="certs__grid">${grid.map(certCardHTML).join("")}</div>
      </section>

      ${(extraComplete + activeCount) > 0 ? `
      <p class="certs__more">
        ${extraComplete ? `${extraComplete} additional completed courses` : ""}${extraComplete && activeCount ? " · " : ""}${activeCount ? `${activeCount} UE tracks in progress` : ""}.
        <a href="${profile}" target="_blank" rel="noopener">See the full learning log →</a>
      </p>` : ""}
    </div>`;
}

// ---------- About ----------
const YEARS = Number(SITE.years) || 4;
const PROFILE_SRC =
  (typeof SITE.profile === "string" ? SITE.profile :
   SITE.profile?.photo || SITE.profile?.src) || "assets/images/profile.png";

const CONTACT_LOCATION = SITE.contact?.location || "";
const CONTACT_EMAIL = SITE.links?.email || SITE.contact?.email || "Raymondvdw@gmail.com";
const CONTACT_PHONE = SITE.contact?.phone || "";

const aboutHTML = `
  <div class="about about--professional">
    <div class="about__header-section">
      <p class="about__main-title">${SITE.contact?.availability || "Open to opportunities"}</p>
      <div class="about__contact-pills">
        ${CONTACT_LOCATION ? `<div class="contact-pill">
          <span class="contact-pill__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M12 2C8.1 2 5 5.1 5 9c0 5.2 7 13 7 13s7-7.8 7-13c0-3.9-3.1-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/></svg>
          </span>
          <span class="contact-pill__text">${CONTACT_LOCATION}</span>
        </div>` : ""}
        <div class="contact-pill">
          <span class="contact-pill__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5L4 8V6l8 5 8-5v2z"/></svg>
          </span>
          <span class="contact-pill__text">
            <a href="mailto:${CONTACT_EMAIL}" class="contact-pill__link">Email me</a>
          </span>
        </div>
        ${CONTACT_PHONE ? `<div class="contact-pill">
          <span class="contact-pill__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1.1-.3 1.2.4 2.5.6 3.8.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.6.6 3.8.1.4 0 .8-.3 1.1L6.6 10.8z"/></svg>
          </span>
          <span class="contact-pill__text">
            <a href="tel:${CONTACT_PHONE}" class="contact-pill__link">${CONTACT_PHONE}</a>
          </span>
        </div>` : ""}
      </div>
    </div>

    <div class="about__content-grid">
      <div class="about__left-column">
        <figure class="about__profile-image">
          <img
            class="about__portrait"
            src="${PROFILE_SRC}"
            alt="Illustrated portrait of Raymond Van Der Walt in a creative developer workspace"
            width="200"
            height="216"
            onerror="this.style.display='none'"
            decoding="async"
          />
        </figure>
        <div class="about__profile-info">
          <h3 class="about__name">Raymond Van Der Walt</h3>
          <p class="about__title">Frontend &amp; Game Developer</p>
          <p class="about__bio-text">
            I'm based in <strong class="highlight">South Africa</strong> and I build
            <strong class="highlight">product UI</strong> and
            <strong class="highlight">interactive systems</strong>.
            That can be a production web app or an Unreal HUD that has to feel alive at 60fps.
          </p>
          <p class="about__bio-text">
            With <strong class="highlight">${YEARS}+ years</strong> shipping interfaces, I work across
            <strong class="highlight-cyan">React / TypeScript</strong>,
            <strong class="highlight-cyan">UE5 (UMG / CommonUI / Blueprints)</strong>, and
            <strong class="highlight-cyan">Canvas / WebGL</strong>.
            I care about moment-to-moment feel, accessibility, and keeping frame time lean so polish never costs performance.
          </p>
          <p class="about__bio-text">
            I also build my own products. The main one is
            <a href="https://whts4dinner.com" target="_blank" rel="noopener"><strong class="highlight">Whts4dinner.com</strong></a>,
            a live meal-planning app I built with my beautiful partner. Others include QuotePilot, ForgeQuest AI, Elize's Canteen, and Will Tool.
            Client work includes the live <a href="https://www.media.co.uk" target="_blank" rel="noopener"><strong class="highlight">Media.co.uk</strong></a> Shopify theme: Horizon template, OOH and Radio filters, shipped for Marwan at ADSPLAY.
            On the game side I build cinematic mission HUDs, ARPG menu systems, and UI that stays in sync with game state.
          </p>
          <p class="about__bio-text">
            Outside client work I'm usually deep in UE5 C++ / UI courses, prototyping product ideas, or tuning micro-interactions until they feel right.
            If you need someone who can own the UI from design through to shipping, let's talk.
          </p>
          <div class="about__focus">
            <p class="about__focus-label">Currently focused on</p>
            <div class="about__soft-skills">
              <span class="soft-skill-tag">UE5 UI systems</span>
              <span class="soft-skill-tag">React products</span>
              <span class="soft-skill-tag">Mission HUDs</span>
              <span class="soft-skill-tag">AI-assisted tools</span>
              <span class="soft-skill-tag">Shopify themes</span>
              <span class="soft-skill-tag">Performance budgets</span>
            </div>
          </div>
        </div>
      </div>

      <div class="about__right-column">
        <div class="about__details-grid">
          <div class="about__detail-section">
            <h4 class="about__detail-title">Experience</h4>
            <div class="about__detail-item">
              <div class="detail-item__years">2025-26</div>
              <div class="detail-item__desc">
                <strong>Whts4dinner.com, Founder &amp; Developer</strong><br>
                Designed, built, and shipped a live meal-planning web app with my beautiful partner. It's in production at whts4dinner.com.
              </div>
            </div>
            <div class="about__detail-item">
              <div class="detail-item__years">2026</div>
              <div class="detail-item__desc">
                <strong>Media.co.uk, Shopify theme</strong><br>
                Horizon template overhaul and a custom OOH / Radio filter system for ADSPLAY, live on media.co.uk.
              </div>
            </div>
            <div class="about__detail-item">
              <div class="detail-item__years">2025-26</div>
              <div class="detail-item__desc">
                <strong>Product builds: QuotePilot, ForgeQuest, MiniSME</strong><br>
                Shipped AI / SME web tools and location SEO tooling end-to-end on Vercel.
              </div>
            </div>
            <div class="about__detail-item">
              <div class="detail-item__years">2022-25</div>
              <div class="detail-item__desc">
                <strong>Frontend &amp; Game Developer</strong><br>
                Cinematic HUDs, CommonUI systems, and performance-first web experiences with UE5, React, and WebGL.
              </div>
            </div>
            <div class="about__detail-item">
              <div class="detail-item__years">2020-22</div>
              <div class="detail-item__desc">
                <strong>Web Developer</strong><br>
                Responsive web apps and dynamic form flows with React, TypeScript, and Node.js.
              </div>
            </div>
          </div>

          <div class="about__detail-section">
            <h4 class="about__detail-title">How I work</h4>
            <div class="about__detail-item">
              <div class="detail-item__years">01</div>
              <div class="detail-item__desc">
                <strong>UI wired to real state</strong><br>
                Interfaces that react to gameplay, data, and what the user is doing, instead of static mockups.
              </div>
            </div>
            <div class="about__detail-item">
              <div class="detail-item__years">02</div>
              <div class="detail-item__desc">
                <strong>Feel first, then polish</strong><br>
                Micro-feedback, motion, and input response, tuned until clicks and hovers feel right.
              </div>
            </div>
            <div class="about__detail-item">
              <div class="detail-item__years">03</div>
              <div class="detail-item__desc">
                <strong>Ship clean systems</strong><br>
                Maintainable React / UE5 UI architecture, performance budgets, and accessibility baked in.
              </div>
            </div>
          </div>

          <div class="about__detail-section">
            <h4 class="about__detail-title">Education</h4>
            <div class="about__detail-item">
              <div class="detail-item__years">IIE</div>
              <div class="detail-item__desc">
                <strong>Higher Certificate in Web and Mobile Development</strong><br>
                The Independent Institute of Education (IIE). Formal training in web &amp; mobile development.
              </div>
            </div>
            <div class="about__detail-item">
              <div class="detail-item__years">Ongoing</div>
              <div class="detail-item__desc">
                <strong>Continuous Learning</strong><br>
                Deep UE5 C++ / UI tracks on Udemy, plus hands-on product and game projects on top of formal study.
              </div>
            </div>
          </div>

          <div class="about__detail-section">
            <h4 class="about__detail-title">Technical Skills</h4>
            <div class="about__skills-grid">
              <div class="skill-card">
                <div class="skill-card__icon">UE5</div>
                <div class="skill-card__name">Unreal Engine 5</div>
                <div class="skill-card__rating">
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot"></span>
                </div>
              </div>
              <div class="skill-card">
                <div class="skill-card__icon">&lt;/&gt;</div>
                <div class="skill-card__name">React</div>
                <div class="skill-card__rating">
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot"></span>
                </div>
              </div>
              <div class="skill-card">
                <div class="skill-card__icon">TS</div>
                <div class="skill-card__name">TypeScript</div>
                <div class="skill-card__rating">
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot"></span>
                  <span class="skill-dot"></span>
                </div>
              </div>
              <div class="skill-card">
                <div class="skill-card__icon">GL</div>
                <div class="skill-card__name">Canvas/WebGL</div>
                <div class="skill-card__rating">
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot skill-dot--filled"></span>
                  <span class="skill-dot"></span>
                  <span class="skill-dot"></span>
                </div>
              </div>
            </div>
          </div>

          <div class="about__detail-section">
            <h4 class="about__detail-title">Soft Skills</h4>
            <div class="about__soft-skills">
              <span class="soft-skill-tag">Creativity</span>
              <span class="soft-skill-tag">Attention to Detail</span>
              <span class="soft-skill-tag">Problem Solving</span>
              <span class="soft-skill-tag">Communication</span>
              <span class="soft-skill-tag">Team Collaboration</span>
              <span class="soft-skill-tag">Performance Focus</span>
              <span class="soft-skill-tag">Founder mindset</span>
              <span class="soft-skill-tag">Self-directed learning</span>
            </div>
          </div>
        </div>

        <div class="about__contact-section">
          ${renderLinksRow()}
        </div>
      </div>
    </div>
  </div>
`;

// ---------- Work With Me (services + contact merged into one panel) ----------
const SERVICES = SITE.services || {};
function workWithMeHTML(){
  const tiers = (SERVICES.tiers || []).map(t => `
    <article class="price-card outcome-card${t.featured ? " price-card--featured" : ""}">
      ${t.featured ? `<div class="price-card__flag">Signature</div>` : ""}
      <h3 class="price-card__name">${t.name}</h3>
      <div class="price-card__tagline">${t.tagline || ""}</div>
      <ul class="price-card__features">${(t.features || []).map(f => `<li>${f}</li>`).join("")}</ul>
      <div class="price-card__price">${t.price || "Scoped quote"}</div>
    </article>`).join("");
  const includes = (SERVICES.includes || []).map(i => `<span class="badge">${i}</span>`).join("");
  return `
    <p>${SERVICES.intro || "I design and build interfaces. Get in touch for a scoped quote."}</p>
    <div class="price-grid">${tiers}</div>
    ${includes ? `<p class="subhead">Every engagement includes</p><div class="badges">${includes}</div>` : ""}
    ${SERVICES.note ? `<p class="input-help" style="margin-top:12px">${SERVICES.note}</p>` : ""}
    <p class="subhead" style="margin-top:20px">Start a conversation</p>
    ${CONTACT_HTML}`;
}

// ---------- Arcade (retro FPS, lazy-loaded) ----------
function arcadeHTML(){
  return `
    <p>A complete retro FPS I built from scratch in a canvas, with raycast walls, sliding
    doors, <strong>6 weapons</strong> (pistol, shotgun, plasma, BFG, chainsaw &amp; rockets), 19 enemy
    types including minibosses and egg hatchers, colored keycards, crushers, lava &amp; toxic
    hazards, teleporters, lifts, breakable walls, berserk &amp; weapon mods, sticky mines, a
    co-op wraith ally, a daily challenge, a level editor, and five
    themed levels with an ending cinematic. Three difficulty modes. No engine: every pixel drawn in code.</p>
    <div class="arcade">
      <div class="arcade__rotate">↻ Rotate your phone sideways for the best experience</div>
      <div class="arcade__stage" id="arcade-stage">
        <canvas id="arcade-canvas" width="320" height="200" tabindex="0" aria-label="Retro FPS game"></canvas>
        <div class="arcade__touch" id="arcade-touch" aria-hidden="true">
          <button type="button" class="arcade__btn arcade__btn--map" data-touch-key="m" aria-label="Map">Map</button>
          <button type="button" class="arcade__btn arcade__btn--fs" data-touch-fs aria-label="Fullscreen">⛶</button>
          <button type="button" class="arcade__btn arcade__btn--music" data-touch-music aria-label="Toggle music">♪</button>
          <div class="arcade__weapons" role="group" aria-label="Weapons">
            <button type="button" class="arcade__btn" data-touch-key="1" aria-label="Pistol">1</button>
            <button type="button" class="arcade__btn" data-touch-key="2" aria-label="Shotgun">2</button>
            <button type="button" class="arcade__btn" data-touch-key="3" aria-label="Plasma">3</button>
            <button type="button" class="arcade__btn" data-touch-key="4" aria-label="BFG">4</button>
            <button type="button" class="arcade__btn" data-touch-key="5" aria-label="Chainsaw">5</button>
            <button type="button" class="arcade__btn" data-touch-key="6" aria-label="Rocket">6</button>
          </div>
          <div class="arcade__stick" id="arcade-stick" data-stick>
            <div class="arcade__stick-base"></div>
            <div class="arcade__stick-knob" data-stick-knob></div>
            <span class="arcade__stick-label">Move</span>
          </div>
          <div class="arcade__actions">
            <button type="button" class="arcade__btn arcade__btn--dash" data-touch-key="q" aria-label="Dash">Dash</button>
            <button type="button" class="arcade__btn arcade__btn--alt" data-touch-key="x" aria-label="Alt-fire">Alt</button>
            <button type="button" class="arcade__btn arcade__btn--fire" data-touch-fire aria-label="Fire">Fire</button>
          </div>
          <div class="arcade__look" id="arcade-look" data-look>
            <span class="arcade__look-label">Drag to aim</span>
          </div>
        </div>
      </div>
      <div class="arcade__controls">
        <span><strong>Desktop:</strong> WASD move · Shift sprint · Q dash · click to capture mouse look (Esc releases) · click/space fire · right-click or X alt-fire · wheel or 1-6 weapons · F drop mine · M map · P pause · [ ] difficulty</span>
        <span><strong>Alt-fire:</strong> pistol burst · shotgun double blast · plasma orb · chainsaw lunge · rocket salvo</span>
        <span><strong>Keycards:</strong> red / blue / yellow open matching doors · <strong>Mods:</strong> rapid · spread · lifesteal</span>
        <span><strong>Title screen:</strong> C daily · E editor · O ally · N mute music · <strong>In-game:</strong> N mute music · <strong>Intermission/win:</strong> S score card</span>
        <span class="arcade__controls-mobile"><strong>Mobile:</strong> left stick move · right pad aim, or drag from Fire to aim while shooting · Dash and Alt buttons beside Fire · 1-6 weapons</span>
      </div>
    </div>`;
}
function openArcadePanel(){
  openLanding("Inferno: Retro FPS", arcadeHTML(), "arcade");
  if (window.initArcade) { window.initArcade("arcade-canvas"); return; }
  const s = document.createElement("script");
  s.src = "js/arcade.js";
  s.onload = () => { if (window.initArcade) window.initArcade("arcade-canvas"); };
  s.onerror = () => { const el = document.getElementById("landing-body"); if (el) el.insertAdjacentHTML("beforeend", "<p>Couldn't load the game module.</p>"); };
  document.head.appendChild(s);
}

// ---------- Projects (rich details) ----------
const PROJECTS = [
  {
    title:"Whts4dinner.com",
    summary:"Flagship product. A smart recipe finder and meal planner that answers \"what's for dinner?\" in seconds.",
    status:"live",
    thumb:"assets/images/cases/previews/w4d/01-home.jpg",
    requires:["React","TypeScript","Tailwind","OAuth","Supabase","Vercel"],
    does:[
      "Recipe discovery and meal planning flows",
      "OAuth sign-in with real user accounts",
      "Shipped, hosted and iterated in production"
    ],
    links:[
      { label:"Visit live site", href:"https://whts4dinner.com" },
      { label:"Case study →", href:"#case-w4d", case:"W4D" }
    ]
  },
  {
    title:"Media.co.uk",
    summary:"Shopify Horizon theme for Media.co.uk, with custom OOH and Radio filters and a full template pass for Marwan / ADSPLAY.",
    status:"live",
    thumb:"assets/images/cases/previews/media/01-home.jpg",
    requires:["Shopify","Liquid","Horizon","Tailwind","Metafields"],
    does:[
      "Country, city, category, and price filters on OOH and Radio",
      "Homepage country context carried into collection results",
      "Station modals with 1, 2, and 4 week pricing",
      "Published theme on the live store"
    ],
    links:[
      { label:"Visit Media.co.uk", href:"https://www.media.co.uk" },
      { label:"Case study →", case:"MEDIA" }
    ]
  },
  {
    title:"QuotePilot AI",
    summary:"Lead, quote & follow-up PWA for service SMEs that cuts time-to-quote.",
    status:"live",
    thumb:"assets/images/cases/previews/quote/01-home.jpg",
    requires:["React","TypeScript","PWA","AI Assist","Vercel"],
    does:[
      "Enquiry, quote and follow-up pipeline",
      "Mobile-friendly PWA for on-site quoting",
      "AI-assisted draft quotes"
    ],
    links:[
      { label:"Open live app", href:"https://quote-pilot-ai.vercel.app" },
      { label:"Case study →", case:"QUOTE" }
    ]
  },
  {
    title:"ForgeQuest AI",
    summary:"Personalized Unreal learning via build / break / fix quests.",
    status:"live",
    thumb:"assets/images/cases/previews/forge/01-home.jpg",
    requires:["React","TypeScript","AI","UE5 Learning","Vercel"],
    does:[
      "Quest-style practice loops for UE concepts",
      "Personalized learning paths",
      "Shipped web learning experience"
    ],
    links:[
      { label:"Open ForgeQuest", href:"https://forgequest-ai-web.vercel.app" },
      { label:"Case study →", case:"FORGE" }
    ]
  },
  {
    title:"Elize's Canteen (MiniSME)",
    summary:"Corporate canteen ordering UI with menus and daily staff flows.",
    status:"live",
    thumb:"assets/images/cases/previews/canteen/01-home.jpg",
    requires:["React","TypeScript","Vite","Vercel"],
    does:[
      "Menu browsing + order flow",
      "Operational UI for SME canteen use",
      "Live MiniSME demo product"
    ],
    links:[
      { label:"Open live demo", href:"https://mini-sme-elizes-canteen.vercel.app" },
      { label:"Case study →", case:"CANTEEN" }
    ]
  },
  {
    title:"Will Tool: Dynamic PDF",
    summary:"Schema-driven forms that export legally structured PDFs.",
    status:"live",
    thumb:"assets/images/cases/previews/will/01-home.jpg",
    requires:["React","TypeScript","PDF","Forms","Vercel"],
    does:[
      "Schema-driven questions with validation + autofill",
      "Printer-friendly themes",
      "Live MVP clients can click through"
    ],
    links:[
      { label:"Open live demo", href:"https://mvp-tool-will-form-generator.vercel.app" },
      { label:"Case study →", case:"B" }
    ]
  },
  {
    title:"Client Feedback Portal",
    summary:"Clients submit once per engagement. Owners filter, reply, and close the loop.",
    status:"live",
    thumb:"assets/images/cases/previews/feedback/01-home.jpg",
    requires:["Next.js","Supabase","Postgres RLS","Auth"],
    does:[
      "One submission per engagement",
      "Owner inbox with replies and addressed state",
      "Row-level security so each side only sees its own data"
    ],
    links:[
      { label:"Open live app", href:"https://client-feedback-portal-two.vercel.app" },
      { label:"Case study →", case:"FEEDBACK" }
    ]
  },
  {
    title:"DDQ Consistency",
    summary:"RAG questionnaires that return exactly one Yes, No, or Unknown per question.",
    status:"live",
    thumb:"assets/images/cases/previews/ddq/01-home.jpg",
    requires:["Python","RAG","pytest"],
    does:[
      "Stops silent dropped questions",
      "Browser bench with no API key",
      "Invariant tested across failure rates"
    ],
    links:[
      { label:"Open the bench", href:"https://kratosza1.github.io/ddq-consistency/" },
      { label:"Case study →", case:"DDQ" }
    ]
  },
  {
    title:"Brand Design System",
    summary:"Design tokens, a React library built only from those tokens, and a PowerPoint theme extractor.",
    status:"built",
    requires:["React","CSS","Design tokens"],
    does:[
      "tokens.json as the only source of color and type",
      "Components that cannot invent values outside the tokens",
      "Extractor for PowerPoint theme XML"
    ],
    links:[
      { label:"GitHub", href:"https://github.com/KraToSza1/brand-design-system" },
      { label:"Case study →", case:"BRAND" }
    ]
  },
  {
    title:"Horror Mission HUD",
    summary:"Mission HUD driving objectives, diegetic markers, and guided flow.",
    status:"prototype",
    thumb:"assets/images/cases/Demo.png",
    requires:["UE5","Blueprints","CommonUI","Materials/Shaders"],
    does:[
      "Objective state machine driving HUD states and timed beats",
      "Marker hints, distance gating, screen-edge arrows",
      "Strict frame-time budget for animations/materials"
    ],
    links:[
      { label:"GitHub", href:"https://github.com/KraToSza1/HorrorFPS" },
      { label:"Case study →", case:"A" }
    ]
  },
  {
    title:"Hack & Slash ARPG UI",
    summary:"UE5 CommonUI menus with rotators, EnhancedInput and styling.",
    status:"prototype",
    thumb:"assets/images/cases/Equipped Axe.png",
    requires:["UE5","C++","Blueprints","CommonUI"],
    does:[
      "Slot-based widgets and data-driven options",
      "EnhancedInput navigation + sound cues",
      "Skins via style assets and data tables"
    ],
    links:[
      { label:"GitHub", href:"https://github.com/KraToSza1/SlashRPG" },
      { label:"Case study →", case:"C" }
    ]
  },
  {
    title:"Farmily",
    summary:"Expo/React Native foundations for farm-produce orders with auth + payments plan.",
    status:"prototype",
    thumb:"assets/images/thumb-farmily.svg",
    requires:["React Native","Expo","TypeScript","Auth","PayFast"],
    does:[
      "Auth flow + protected routes",
      "Responsive components + theming",
      "Payments integration plan"
    ],
    links:[
      { label:"GitHub", href:"https://github.com/KraToSza1/Farmilly_Mobile_App" },
      { label:"Case study →", case:"D" }
    ]
  },
  {
    title:"Dawnward Learning",
    summary:"Eight-page static site matched to Dawnward's brand guidelines, with no build step.",
    status:"built",
    thumb:"assets/images/cases/previews/dawnward/01-home.jpg",
    requires:["HTML","CSS","JavaScript"],
    does:[
      "Eight pages on one stylesheet and one script",
      "Brand Guidelines v1.0 applied as written",
      "Deployable as static files"
    ],
    links:[{ label:"Case study →", case:"DAWN" }]
  },
  {
    title:"Stride Rewards",
    summary:"Mobile-first fitness-to-earn beta for Ovitoz.",
    status:"prototype",
    requires:["Mobile web","Rewards UI"],
    does:[
      "Phone-first rewards loop",
      "Obsidian and glow visual system",
      "Scoped to the Ovitoz beta"
    ],
    links:[{ label:"Case study →", case:"STRIDE" }]
  },
  {
    title:"Ovitoz Web Platform",
    summary:"Member portal, B2B portal, and super-admin in the Ovitoz glow system.",
    status:"prototype",
    requires:["Responsive web","Portals","Admin"],
    does:[
      "Member, business, and admin surfaces",
      "Shared dark glow visual system",
      "Built around the fitness rewards beta"
    ],
    links:[{ label:"Case study →", case:"OVITOZ" }]
  },
  {
    title:"Mall Pilot",
    summary:"Mall discovery seeded from OpenStreetMap, with indoor maps kept as permissioned floor plans.",
    status:"prototype",
    requires:["React","TypeScript","PWA","OpenStreetMap"],
    does:[
      "Gauteng mall records from open data",
      "License and source kept on each import",
      "Indoor routing separated from public map data"
    ],
    links:[{ label:"Case study →", case:"MALL" }]
  },
  {
    title:"Life Admin Copilot",
    summary:"Local document Q&A with SQLite embeddings, a Fastify API, and an Expo client.",
    status:"built",
    requires:["Fastify","SQLite","Embeddings","Expo"],
    does:[
      "Ingests documents on the machine",
      "Answers questions from a local store",
      "Expo client for the phone"
    ],
    links:[{ label:"Case study →", case:"LIFE" }]
  },
  {
    title:"SEO Dashboard",
    summary:"Streamlit cockpit for domain SEO, on-page checks, keywords, and backlinks.",
    status:"built",
    requires:["Python","Streamlit","SEO"],
    does:[
      "Domain-scoped tracking",
      "On-page, keyword, and backlink views",
      "Built for more than one site"
    ],
    links:[{ label:"Case study →", case:"SEO" }]
  },
  {
    title:"PurgeDeck",
    summary:"Windows maintenance app with cleanup, focus mode, and thermal views. Protected game processes stay running.",
    status:"built",
    requires:["C#",".NET 10","WPF"],
    does:[
      "Cleanup, game deck, and focus / sleep modes",
      "GPU, process, and thermal attribution",
      "Will not sleep anti-cheat or game processes"
    ],
    links:[{ label:"Case study →", case:"PURGE" }]
  },
  {
    title:"POE2 Progression Doctor",
    summary:"Read-only Path of Exile 2 companion. No memory reading, injection, or automation.",
    status:"built",
    requires:["Local-first","Read-only"],
    does:[
      "Points at the next fix for a stuck build",
      "Uses files and manual input only",
      "Stays outside the game process"
    ],
    links:[{ label:"Case study →", case:"POE" }]
  },
  {
    title:"Buried Alive Studios",
    summary:"Studio site for Buried Alive Studios and Soulbound Logistics.",
    status:"built",
    requires:["Next.js","React"],
    does:[
      "Studio brand and game pitch",
      "World zones and play loop",
      "Press fact sheet and wishlist"
    ],
    links:[{ label:"Case study →", case:"SOUL" }]
  },
  {
    title:"UE5 Studies",
    summary:"24-module Unreal Engine 5.8 curriculum in one third-person project.",
    status:"built",
    requires:["UE5.8","Blueprints","C++"],
    does:[
      "Modules that stack into one game",
      "Epic docs library beside the path",
      "Checkpoint gates between modules"
    ],
    links:[{ label:"Case study →", case:"STUDIES" }]
  },
  {
    title:"Inferno: Retro FPS",
    summary:"Raycast FPS in a canvas: six weapons, five themed levels, no engine.",
    status:"live",
    requires:["Canvas","JavaScript","Raycasting"],
    does:[
      "Doors, hazards, keycards, and 19 enemy types",
      "Level editor and daily challenge",
      "Playable on this site from the Arcade planet"
    ],
    links:[
      { label:"Play it", arcade:true },
      { label:"Case study →", case:"INFERNO" }
    ]
  },
  {
    title:"Silent Oath & Blood Rift",
    summary:"One link that routes into either a short tactical FPS or a short action RPG.",
    status:"prototype",
    requires:["TypeScript","WebGL"],
    does:[
      "Identity gate picks the game",
      "Tactical FPS and dungeon ARPG",
      "About five minutes each"
    ],
    links:[{ label:"Case study →", case:"OATH" }]
  },
  {
    title:"UE5 Main Menu",
    summary:"Modular Unreal main menu, split into screens instead of one widget.",
    status:"built",
    requires:["UE5","UMG","Blueprints"],
    does:[
      "Separated menu screens",
      "Full front-end flow",
      "Reusable across later games"
    ],
    links:[{ label:"Case study →", case:"MENU" }]
  },
  {
    title:"UE5 Multiplayer Setup",
    summary:"LAN and Steam session baseline for Unreal Engine 5.",
    status:"built",
    requires:["UE5","C++","Steam","LAN"],
    does:[
      "Local LAN sessions",
      "Steam online path",
      "A skeleton later games can start from"
    ],
    links:[{ label:"Case study →", case:"MP" }]
  },
  {
    title:"Forex Assist",
    summary:"Machine-learning research project for assisting forex workflows. Not financial advice.",
    status:"prototype",
    requires:["Python","Machine learning"],
    does:[
      "Research loop around forex signals",
      "Public source for review",
      "An experiment, not a trading product"
    ],
    links:[
      { label:"GitHub", href:"https://github.com/KraToSza1/My_Forex_Trading_Machinelearning_Bot" },
      { label:"Case study →", case:"FOREX" }
    ]
  }
];

const CASE_BY_KEY = {
  W4D: CASE_W4D, A: CASE_A, B: CASE_B, C: CASE_C, D: CASE_D,
  FORGE: CASE_FORGE, QUOTE: CASE_QUOTE, CANTEEN: CASE_CANTEEN,
  MEDIA: CASE_MEDIA, FEEDBACK: CASE_FEEDBACK, BRAND: CASE_BRAND, DDQ: CASE_DDQ,
  DAWN: CASE_DAWN, STRIDE: CASE_STRIDE, OVITOZ: CASE_OVITOZ, MALL: CASE_MALL,
  LIFE: CASE_LIFE, SEO: CASE_SEO, PURGE: CASE_PURGE, POE: CASE_POE, SOUL: CASE_SOUL,
  STUDIES: CASE_STUDIES, INFERNO: CASE_INFERNO, OATH: CASE_OATH, MENU: CASE_MENU,
  MP: CASE_MP, FOREX: CASE_FOREX
};

// ---------- Projects browser: status filters, search, pages ----------
// The catalogue is too long for one scroll, so the panel shows a page at a
// time. The view is remembered while the site stays open, so coming back from
// a case study lands on the same page.
const PROJ_VIEW = { filter: "all", q: "", page: 1, size: 6 };
const PROJ_FILTERS = [["all", "All"], ["live", "Live"], ["built", "Built"], ["prototype", "Prototype"]];
const PROJ_COVER_HUES = [200, 42, 265, 158, 350, 222];        // cyan, gold, violet, mint, coral, blue
const PROJ_BACK_HTML = `<button type="button" class="crumb" data-back-projects>All projects</button>`;
const projEsc = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function projPageSize(){
  return (typeof matchMedia === "function" && matchMedia("(max-width: 640px)").matches) ? 4 : 6;
}
function projMatches(p){
  if (PROJ_VIEW.filter !== "all" && p.status !== PROJ_VIEW.filter) return false;
  const q = PROJ_VIEW.q.trim().toLowerCase();
  if (!q) return true;
  const hay = [p.title, p.summary, (p.requires || []).join(" "), (p.does || []).join(" ")].join(" ").toLowerCase();
  return q.split(/\s+/).every(w => hay.includes(w));
}

function projectCardHTML(p, i){
  const n = PROJECTS.indexOf(p) + 1;
  // every card gets cover art, so the ones without a screenshot still fill the grid
  const words = p.title.replace(/[^A-Za-z0-9 ]+/g, " ").trim().split(/\s+/);
  const mono = (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
  let h = 0;
  for (let k = 0; k < p.title.length; k++) h = (h * 31 + p.title.charCodeAt(k)) >>> 0;
  const hue = PROJ_COVER_HUES[h % PROJ_COVER_HUES.length];
  const img = p.thumb
    ? `<img class="card__thumb" src="${p.thumb}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`
    : "";
  const linkHtml = (p.links||[]).map((l, li) => {
    const cls = "link-btn" + (li === 0 ? " link-btn--primary" : "");
    if (l.arcade) return `<button type="button" class="${cls}" data-open-arcade>${l.label}</button>`;
    if (l.case && CASE_BY_KEY[l.case]) {
      return `<button type="button" class="${cls}" data-case="${l.case}">${l.label}</button>`;
    }
    if (!l.href) return "";
    return `<a class="${cls}" href="${l.href}" target="_blank" rel="noopener">${l.label}</a>`;
  }).join("");
  return `
    <article class="card card--project" style="--card-i:${i};--h:${hue}">
      <div class="card__media">
        <div class="card__cover" aria-hidden="true"><span>${mono}</span></div>
        ${img}
        <span class="card__status">${statusBadge(p.status)}</span>
        <span class="card__num" aria-hidden="true">${String(n).padStart(2, "0")}</span>
      </div>
      <div class="card__body">
        <h3 class="card__title">${p.title}</h3>
        <p class="card__desc">${p.summary}</p>
        <h4 class="card__sub">What it does</h4>
        <ul class="list">${p.does.map(d=>`<li>${d}</li>`).join("")}</ul>
        <h4 class="card__sub">Stack</h4>
        <div class="pills">${p.requires.map(t=>`<span class="pill">${t}</span>`).join("")}</div>
        ${linkHtml ? `<div class="link-row">${linkHtml}</div>` : ""}
      </div>
    </article>`;
}

// page numbers to show: all of them when there are few, otherwise the ends
// plus the pages around the current one (0 marks a gap)
function projPageList(page, pages){
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out = [1];
  const a = Math.max(2, page - 1), b = Math.min(pages - 1, page + 1);
  if (a > 2) out.push(0);
  for (let i = a; i <= b; i++) out.push(i);
  if (b < pages - 1) out.push(0);
  out.push(pages);
  return out;
}
function projPagerHTML(page, pages){
  const chev = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const nums = projPageList(page, pages).map(n => n === 0
    ? `<span class="pager__gap" aria-hidden="true">· ·</span>`
    : `<button type="button" class="pager__num${n === page ? " is-active" : ""}" data-page="${n}" aria-label="Page ${n}"${n === page ? ' aria-current="page"' : ""}>${n}</button>`
  ).join("");
  return `
    <button type="button" class="pager__btn" data-page="prev" aria-label="Previous page"${page <= 1 ? " disabled" : ""}>${chev("M14.7 5.3a1 1 0 0 1 0 1.4L9.4 12l5.3 5.3a1 1 0 1 1-1.4 1.4l-6-6a1 1 0 0 1 0-1.4l6-6a1 1 0 0 1 1.4 0z")}<span>Prev</span></button>
    <div class="pager__nums">${nums}</div>
    <span class="pager__label">Page ${page} of ${pages}</span>
    <button type="button" class="pager__btn" data-page="next" aria-label="Next page"${page >= pages ? " disabled" : ""}><span>Next</span>${chev("M9.3 5.3a1 1 0 0 1 1.4 0l6 6a1 1 0 0 1 0 1.4l-6 6a1 1 0 1 1-1.4-1.4l5.3-5.3-5.3-5.3a1 1 0 0 1 0-1.4z")}</button>`;
}

function projectsHTML(){
  const counts = { all: PROJECTS.length };
  PROJECTS.forEach(p => { counts[p.status] = (counts[p.status] || 0) + 1; });
  const chips = PROJ_FILTERS.map(([key, label]) => {
    const on = PROJ_VIEW.filter === key;
    return `<button type="button" class="proj-chip${on ? " is-active" : ""}" data-filter="${key}" aria-pressed="${on}">${label}<span>${counts[key] || 0}</span></button>`;
  }).join("");
  return `
    <div class="projects" data-projects>
      <p class="projects-intro">Shipped products, client storefronts, and game systems, with live work first. The main projects are in the solar system. The Milky Way and Andromeda hold the rest.</p>
      <div class="proj-bar">
        <div class="proj-filters" role="group" aria-label="Filter projects by status">${chips}</div>
        <label class="proj-search">
          <span class="sr-only">Search projects</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 3a7.5 7.5 0 0 1 5.96 12.05l4.25 4.24-1.42 1.42-4.24-4.25A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z"/></svg>
          <input type="search" class="proj-search__input" placeholder="Search by name or tech" value="${projEsc(PROJ_VIEW.q)}" autocomplete="off" spellcheck="false">
        </label>
      </div>
      <div class="proj-meta">
        <span data-proj-count aria-live="polite"></span>
        <span data-proj-pageof></span>
      </div>
      <div class="grid-cards proj-grid" data-proj-grid></div>
      <nav class="pager" data-proj-pager aria-label="Project pages"></nav>
      <p class="projects-outro">Want the source or a deeper walkthrough? <a href="${LINKS.email}">Email me</a>, or jump to <strong>Solar System</strong> for the full case studies.</p>
    </div>`;
}

// Draw the current page. moved = the visitor changed page, so bring the top
// of the list back into view.
function renderProjects(root, moved){
  const grid = root.querySelector("[data-proj-grid]");
  const pager = root.querySelector("[data-proj-pager]");
  if (!grid || !pager) return;
  const list = PROJECTS.filter(projMatches);
  const size = PROJ_VIEW.size = projPageSize();
  const pages = Math.max(1, Math.ceil(list.length / size));
  PROJ_VIEW.page = Math.min(pages, Math.max(1, PROJ_VIEW.page));
  const from = (PROJ_VIEW.page - 1) * size;
  const shown = list.slice(from, from + size);

  grid.innerHTML = shown.length
    ? shown.map((p, i) => projectCardHTML(p, i)).join("")
    : `<div class="proj-empty"><p>Nothing matches that.</p><button type="button" class="link-btn" data-proj-reset>Show all projects</button></div>`;

  const count = root.querySelector("[data-proj-count]"), pageof = root.querySelector("[data-proj-pageof]");
  if (count) count.textContent = list.length
    ? `Showing ${from + 1} to ${from + shown.length} of ${list.length} ${list.length === 1 ? "project" : "projects"}`
    : "No projects found";
  if (pageof) pageof.textContent = pages > 1 ? `Page ${PROJ_VIEW.page} of ${pages}` : "";

  pager.hidden = pages < 2;
  pager.innerHTML = pages < 2 ? "" : projPagerHTML(PROJ_VIEW.page, pages);
  root.querySelectorAll(".proj-chip").forEach(c => {
    const on = c.dataset.filter === PROJ_VIEW.filter;
    c.classList.toggle("is-active", on);
    c.setAttribute("aria-pressed", on ? "true" : "false");
  });

  if (moved) {
    const panel = root.closest(".landing__panel"), bar = root.querySelector(".proj-bar");
    if (panel && bar) {
      const head = panel.querySelector(".landing__head");
      const top = bar.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop
                - (head ? head.offsetHeight : 0) - 10;
      if (panel.scrollTop > top) panel.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? "auto" : "smooth" });
    }
  }
}

function projGoTo(root, where){
  const before = PROJ_VIEW.page;
  if (where === "prev") PROJ_VIEW.page--;
  else if (where === "next") PROJ_VIEW.page++;
  else PROJ_VIEW.page = parseInt(where, 10) || 1;
  renderProjects(root, true);
  return PROJ_VIEW.page !== before;
}

function bindProjectsBrowser(scope){
  const root = scope.querySelector("[data-projects]");
  if (!root) return;
  const input = root.querySelector(".proj-search__input");
  renderProjects(root, false);

  // one listener for everything inside the browser: the cards are redrawn on
  // every page change, so nothing is bound to them directly
  root.addEventListener("click", (e) => {
    const el = e.target.closest("[data-filter],[data-page],[data-proj-reset],[data-case],[data-open-arcade]");
    if (!el || !root.contains(el)) return;
    if (el.hasAttribute("data-filter")) {
      PROJ_VIEW.filter = el.dataset.filter; PROJ_VIEW.page = 1;
      renderProjects(root, false);
    } else if (el.hasAttribute("data-page")) {
      const where = el.dataset.page;
      projGoTo(root, where);
      // the pager was redrawn: put keyboard focus back where it was
      const again = root.querySelector(`.pager [data-page="${where}"]:not([disabled])`) || root.querySelector(".pager__num.is-active");
      if (again) again.focus({ preventScroll: true });
    } else if (el.hasAttribute("data-proj-reset")) {
      PROJ_VIEW.filter = "all"; PROJ_VIEW.q = ""; PROJ_VIEW.page = 1;
      if (input) input.value = "";
      renderProjects(root, false);
    } else if (el.hasAttribute("data-case")) {
      const cs = CASE_BY_KEY[el.dataset.case];
      if (cs) openLanding(cs.title, PROJ_BACK_HTML + caseStudyHTML(cs), "case");
    } else if (el.hasAttribute("data-open-arcade")) {
      openArcadePanel();
    }
  });
  if (input) input.addEventListener("input", () => {
    PROJ_VIEW.q = input.value; PROJ_VIEW.page = 1;
    renderProjects(root, false);
  });
}

function openProjects(){ openLanding("Projects", projectsHTML(), "projects"); }
function openProjectsRoot(){
  return (landing && !landing.hidden) ? landing.querySelector("[data-projects]") : null;
}
// left and right arrow keys turn the page
document.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const root = openProjectsRoot();
  if (!root || (lightbox && !lightbox.hidden)) return;
  const t = e.target;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
  if (projGoTo(root, e.key === "ArrowLeft" ? "prev" : "next")) e.preventDefault();
});
// a phone shows fewer cards per page than a desktop: redraw if that changes
addEventListener("resize", () => {
  const root = openProjectsRoot();
  if (root && projPageSize() !== PROJ_VIEW.size) renderProjects(root, false);
}, { passive: true });

// ---------- Contact ----------
const CONTACT_HTML = `
  <form id="contact-form" class="contact" novalidate>
    <div class="contact__row">
      <label class="sr-only" for="c-name">Name</label>
      <input id="c-name" class="input" name="name" type="text" placeholder="Your name" required>

      <label class="sr-only" for="c-email">Email</label>
      <input id="c-email" class="input" name="email" type="email" placeholder="you@email.com" required>
    </div>

    <label class="sr-only" for="c-msg">Message</label>
    <textarea id="c-msg" class="textarea" name="message" placeholder="How can I help?" required></textarea>

    <!-- Honeypot -->
    <input type="text" name="_hp" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px">

    <div class="link-row">
      <button class="btn" type="submit">Send message</button>
      <a class="link-btn" href="${LINKS.email}">Or email me directly</a>
    </div>
    <p id="contact-status" aria-live="polite" style="margin:6px 0 0; color:#cfe1ff;"></p>
  </form>
  <p class="subhead">Or find me here</p>
  ${renderLinksRow()}
`;

function bindContactForm(){
  const form = landing?.querySelector?.("#contact-form");
  if (!form) return;

  const status = landing.querySelector("#contact-status");
  const endpoint = (CONTACT_ENDPOINT || "").trim();
  const btn = form.querySelector("button[type=submit]");

  const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v||"").trim());

  function setInvalid(el, on){
    el.classList.toggle("is-invalid", !!on);
    el.setAttribute("aria-invalid", on ? "true" : "false");
  }

  function validate(){
    const okName = !!form.name.value.trim();
    const okEmail = emailOk(form.email.value);
    const okMsg = !!form.message.value.trim();
    setInvalid(form.name, !okName);
    setInvalid(form.email, !okEmail);
    setInvalid(form.message, !okMsg);
    return okName && okEmail && okMsg;
  }

  ["input","blur","keyup"].forEach(ev=>{
    form.addEventListener(ev, e => {
      if (e.target.matches(".input, .textarea")) validate();
    }, true);
  });

  function mailtoFallback() {
    const n = encodeURIComponent(form.name.value || "");
    const e = encodeURIComponent(form.email.value || "");
    const m = encodeURIComponent(form.message.value || "");
    const subject = encodeURIComponent(`Portfolio contact from ${form.name.value || "visitor"}`);
    const body = encodeURIComponent(`Name: ${decodeURIComponent(n)}\nEmail: ${decodeURIComponent(e)}\n\n${decodeURIComponent(m)}`);
    const emailAddr = (SITE.links?.email || "Raymondvdw@gmail.com").replace(/^mailto:/,"");
    window.location.href = `mailto:${emailAddr}?subject=${subject}&body=${body}`;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!validate()) { status.textContent = "Please fill all fields correctly."; return; }
    status.textContent = "Sending...";
    btn.disabled = true;

    if (form["_hp"]?.value) { status.textContent = "Thanks!"; form.reset(); btn.disabled = false; return; }

    if (!endpoint) {
      mailtoFallback();
      status.textContent = "Opening your email app...";
      btn.disabled = false;
      return;
    }

    try {
      const payload = {
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        message: form.message.value.trim(),
        _hp: form["_hp"]?.value || ""
      };
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      });
      if (!resp.ok) throw new Error("Network error");
      status.textContent = "Thanks! I'll get back to you shortly.";
      form.reset();
      try { window.va?.("event", { name: "contact_submit" }); } catch {}
    } catch (err) {
      status.textContent = "Email service is busy. Opening your email app instead...";
      mailtoFallback();
    } finally {
      btn.disabled = false;
    }
  });
}

// ---------- About ----------
const aboutHTMLPanel = aboutHTML;

// ROOMS
const NAMES = ["Volara","Nyxus","Aurelia","Thal-3","Kairon","Xerith","Cindrix","Abyssium","Vespera","Solyn"];

let currentRoom = 0;
const ROOMS = [
  { targets: [
    { name: NAMES[0], px: 18, py: 26, r: 46, planet: PLANETS.amber,  label: "About Me",        action: () => openLanding("About Me", aboutHTMLPanel), warp: "theme-magma" },
    // ring tilt variations added
    { name: NAMES[7], px: 47, py: 42, r: 36, planet: PLANETS.aqua,   label: "Projects",        action: () => openProjects(), warp: "theme-cyan",   ringTilt:  0.32 },
    { name: NAMES[9], px: 60, py: 18, r: 34, planet: PLANETS.violet, label: "Certifications",  action: () => openLanding("Certifications", certificationsHTML()), warp: "theme-violet", ringTilt: -0.38 },
    { name: SKILLS_PLANET.name, px: 75, py: 68, r: SKILLS_PLANET.r, planet: SKILLS_PLANET.planet, label: SKILLS_PLANET.label, action: () => openLanding("Skills", renderSkillsHTML()), asteroids: SKILLS_PLANET.asteroids, warp: WARP_THEME[skillsCfg.palette || "violet"] || "theme-violet" },
    { name: "Aurum", px: 78, py: 22, mobilePy: 48, r: 42, planet: PLANETS.amber, label: "Work With Me", action: () => openLanding("Work With Me", workWithMeHTML()), warp: "theme-magma", noSprite: true },
    { name: "Inferno", px: 14, py: 70, r: 40, planet: PLANETS.coral, label: "Arcade", action: () => openArcadePanel(), warp: "theme-magma", noSprite: true },
    { name: NAMES[3], px: 42, py: 74, r: 40, planet: PLANETS.mint,   label: "Solar System →",     action: () => setRoom(1), warp: "theme-emerald" },
  ]},
  { targets: [
    { name: "Verdis", px:50, py:42, r:46, planet: PLANETS.mint, label:"Whts4dinner", action: () => openLanding("Whts4dinner.com: Live Product", caseStudyHTML(CASE_W4D)), warp: "theme-emerald", noSprite: true, ringTilt: 0.3 },
    { name: "Helion", px:50, py:28, r:30, planet: PLANETS.coral, label:"Media.co.uk", action: () => openLanding("Media.co.uk: Shopify Theme", caseStudyHTML(CASE_MEDIA), "case"), warp: "theme-magma", noSprite: true, ringTilt: -0.18 },
    { name: NAMES[4], px:22, py:22, r:40, planet: PLANETS.coral,  label:"QuotePilot", action: () => openLanding("QuotePilot AI", caseStudyHTML(CASE_QUOTE)), warp: "theme-magma", ringTilt: 0.18 },
    { name: NAMES[8], px:78, py:20, r:40, planet: PLANETS.violet, label:"ForgeQuest", action: () => openLanding("ForgeQuest AI", caseStudyHTML(CASE_FORGE)), warp: "theme-violet", ringTilt: -0.22 },
    { name: NAMES[7], px:82, py:55, r:38, planet: PLANETS.aqua,   label:"Will Tool", action: () => openLanding("Will Tool: Dynamic PDF", caseStudyHTML(CASE_B)), warp: "theme-cyan" },
    { name: NAMES[5], px:28, py:78, r:34, planet: PLANETS.mint,   label:"Elize's Canteen", action: () => openLanding("Elize's Canteen", caseStudyHTML(CASE_CANTEEN)), warp: "theme-emerald", ringTilt: -0.15 },
    { name: "Helixa", kind:"galaxy", px:50, py:72, r:36, planet: PLANETS.violet, label:"Milky Way", action: () => setRoom(2), warp: "theme-violet", noSprite: true },
  ]},
  { targets: [
    { name:"Pellion", px:22, py:28, r:28, planet: PLANETS.aqua,   label:"Feedback",    noSprite:true, warp:"theme-cyan",    action: () => openLanding("Client Feedback Portal", caseStudyHTML(CASE_FEEDBACK), "case") },
    { name:"Quorin",  px:50, py:24, r:28, planet: PLANETS.violet, label:"DDQ",         noSprite:true, warp:"theme-violet",  ringTilt: 0.2, action: () => openLanding("DDQ Consistency", caseStudyHTML(CASE_DDQ), "case") },
    { name:"Bront",   px:78, py:30, r:28, planet: PLANETS.amber,  label:"Brand",       noSprite:true, warp:"theme-magma",   action: () => openLanding("Brand Design System", caseStudyHTML(CASE_BRAND), "case") },
    { name:"Dawnis",  px:30, py:52, r:28, planet: PLANETS.coral,  label:"Dawnward",    noSprite:true, warp:"theme-magma",   action: () => openLanding("Dawnward Learning", caseStudyHTML(CASE_DAWN), "case") },
    { name:"Stravos", px:62, py:48, r:28, planet: PLANETS.mint,   label:"Stride",      noSprite:true, warp:"theme-emerald", action: () => openLanding("Stride Rewards", caseStudyHTML(CASE_STRIDE), "case") },
    { name:"Ovion",   px:84, py:58, r:28, planet: PLANETS.mint,   label:"Ovitoz",      noSprite:true, warp:"theme-emerald", ringTilt:-0.2, action: () => openLanding("Ovitoz Web Platform", caseStudyHTML(CASE_OVITOZ), "case") },
    { name:"Mallor",  px:24, py:74, r:28, planet: PLANETS.aqua,   label:"Mall Pilot",  noSprite:true, warp:"theme-cyan",    action: () => openLanding("Mall Pilot", caseStudyHTML(CASE_MALL), "case") },
    { name:"Lioran",  px:50, py:70, r:28, planet: PLANETS.violet, label:"Life Admin",  noSprite:true, warp:"theme-violet",  action: () => openLanding("Life Admin Copilot", caseStudyHTML(CASE_LIFE), "case") },
    { name:"Sephar",  px:76, py:78, r:28, planet: PLANETS.amber,  label:"SEO",         noSprite:true, warp:"theme-magma",   action: () => openLanding("SEO Dashboard", caseStudyHTML(CASE_SEO), "case") },
    { name:"Vela", kind:"galaxy", px:50, py:50, r:34, planet: PLANETS.aqua, label:"Andromeda", action: () => setRoom(3), warp: "theme-cyan", noSprite: true },
    { name:"Aureole", kind:"galaxy", px:50, py:88, r:28, planet: PLANETS.amber, label:"← Solar System", action: () => setRoom(1), warp: "theme-magma", noSprite: true, hideOnMobile: true },
  ]},
  { targets: [
    { name:"Purion",  px:22, py:26, r:28, planet: PLANETS.coral,  label:"PurgeDeck",   noSprite:true, warp:"theme-magma",   action: () => openLanding("PurgeDeck", caseStudyHTML(CASE_PURGE), "case") },
    { name:"Poelis",  px:50, py:22, r:28, planet: PLANETS.coral,  label:"POE2",        noSprite:true, warp:"theme-magma",   action: () => openLanding("POE2 Progression Doctor", caseStudyHTML(CASE_POE), "case") },
    { name:"Soulis",  px:78, py:28, r:28, planet: PLANETS.violet, label:"Soulbound",   noSprite:true, warp:"theme-violet",  ringTilt: 0.28, action: () => openLanding("Buried Alive Studios", caseStudyHTML(CASE_SOUL), "case") },
    { name:"Studius", px:28, py:48, r:28, planet: PLANETS.aqua,   label:"UE5 Studies", noSprite:true, warp:"theme-cyan",    action: () => openLanding("UE5 Studies", caseStudyHTML(CASE_STUDIES), "case") },
    { name:"Infernus",px:58, py:46, r:28, planet: PLANETS.amber,  label:"Inferno",     noSprite:true, warp:"theme-magma",   action: () => openLanding("Inferno: Retro FPS", caseStudyHTML(CASE_INFERNO), "case") },
    { name:"Oathis",  px:82, py:52, r:28, planet: PLANETS.mint,   label:"Silent Oath", noSprite:true, warp:"theme-emerald", action: () => openLanding("Silent Oath & Blood Rift", caseStudyHTML(CASE_OATH), "case") },
    { name:"Menyra",  px:22, py:70, r:28, planet: PLANETS.amber,  label:"Main Menu",   noSprite:true, warp:"theme-magma",   action: () => openLanding("UE5 Main Menu", caseStudyHTML(CASE_MENU), "case") },
    { name:"Multi",   px:46, py:68, r:28, planet: PLANETS.aqua,   label:"Multiplayer", noSprite:true, warp:"theme-cyan",    ringTilt:-0.18, action: () => openLanding("UE5 Multiplayer Setup", caseStudyHTML(CASE_MP), "case") },
    { name:"Forexis", px:70, py:74, r:28, planet: PLANETS.coral,  label:"Forex",       noSprite:true, warp:"theme-magma",   action: () => openLanding("Forex Assist", caseStudyHTML(CASE_FOREX), "case") },
    { name: NAMES[0], px:36, py:36, r:32, planet: PLANETS.amber,  label:"Farmily", action: () => openLanding("Farmily: Mobile Foundations", caseStudyHTML(CASE_D)), warp: "theme-magma", ringTilt: 0.12 },
    { name: NAMES[6], px:64, py:34, r:32, planet: PLANETS.coral,  label:"Horror HUD", action: () => openLanding("Horror Mission HUD", caseStudyHTML(CASE_A)), warp: "theme-magma" },
    { name: NAMES[9], px:50, py:58, r:32, planet: PLANETS.violet, label:"ARPG UI", action: () => openLanding("Hack & Slash ARPG UI", caseStudyHTML(CASE_C)), warp: "theme-violet", ringTilt: 0.25 },
    { name:"Lyra", kind:"galaxy", px:50, py:86, r:28, planet: PLANETS.violet, label:"← Milky Way", action: () => setRoom(2), warp: "theme-violet", noSprite: true, hideOnMobile: true },
  ]},
];
let TARGETS = ROOMS[currentRoom].targets;

function isMobileLayout(){
  return (typeof matchMedia === "function" && (
    matchMedia("(max-width: 1099px)").matches || matchMedia("(pointer: coarse)").matches
  )) || (typeof width === "number" && width < 720);
}
function visibleTargets(){
  const mobile = isMobileLayout();
  return TARGETS.filter(t => !(mobile && t.hideOnMobile));
}
function targetPy(t){
  if (typeof t._fitR === "number") return t.py;
  return (isMobileLayout() && typeof t.mobilePy === "number") ? t.mobilePy : t.py;
}
function targetRadius(t){
  return (typeof t._fitR === "number") ? t._fitR : t.r;
}

// Organic scatter - planets drift all over the sky, not in columns.
// Seeded so a refresh keeps the same sky; collision checks keep them on-screen.
function layoutTargets(list, seed){
  const w = width, h = height;
  if (!w || !h || !list.length) return;
  const mobile = isMobileLayout();
  const items = list.filter(t => !(mobile && t.hideOnMobile));
  const n = items.length;
  if (!n) return;

  const narrow = w < 720;
  const short = h < 520;
  const top = short ? 52 : (narrow ? 92 : Math.min(150, Math.max(100, h * 0.14)));
  const bottom = short ? 12 : 20;
  const side = narrow ? 12 : 28;
  const availW = Math.max(60, w - side * 2);
  const availH = Math.max(60, h - top - bottom);

  // Budget radius from how much sky we have vs how many worlds
  const areaPer = (availW * availH) / n;
  const budget = Math.sqrt(areaPer) * 0.32;
  let labelScale = 1;
  if (budget < 58 || availW < 420) labelScale = 0.82;
  if (budget < 44 || availW < 340 || short) labelScale = 0.7;
  const labelH = 56 * labelScale;
  let rBase = Math.max(14, Math.min(narrow ? 34 : 46, budget * 0.72, (availH / Math.ceil(Math.sqrt(n * 1.2))) * 0.28));

  const rand = seededRand(seed);
  const order = items.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--){
    const j = Math.floor(rand() * (i + 1));
    const swap = order[i]; order[i] = order[j]; order[j] = swap;
  }

  // The sun is scenery, but it still takes up sky: keep worlds out of its glare
  const placed = [{
    x: w * SKY_SUN.u, y: h * SKY_SUN.v,
    r: Math.min(w, h) * (narrow ? 0.05 : 0.075),
    lw: 0, wide: 1, sun: true
  }, {
    // ...and the ship's parking spot (bottom centre), so nothing spawns under it
    x: w * 0.5, y: h * 0.86,
    r: narrow ? 26 : 40,
    lw: 0, wide: 1, sun: true
  }];
  const labelW = (t) => Math.min(
    availW * 0.42,
    Math.max((t.label || "").length, (t.name || "").length + 2) * 7.6 * labelScale + 12
  );

  // circle (planet) vs a label box hanging under another planet
  const textH = labelH * 0.86;
  const discHitsLabel = (cx, cy, cr, lx, lTop, lWidth) => {
    const dx = Math.max(Math.abs(cx - lx) - lWidth * 0.5, 0);
    const dy = Math.max(lTop - cy, cy - (lTop + textH), 0);
    return dx * dx + dy * dy < cr * cr;
  };
  const overlaps = (x, y, rr, lw, wide) => {
    const ly0 = y + rr + 3;
    const ly1 = ly0 + labelH;
    for (const p of placed){
      // rings / belts / galaxy discs reach well past the body - mostly sideways
      const dxp = (x - p.x) / Math.max(wide, p.wide), dyp = y - p.y;
      if (Math.hypot(dxp, dyp) < rr + p.r + (narrow ? 10 : 18)) return true;
      if (p.sun) {
        // the sun has no label of its own, but nobody's label should sit on it
        if (discHitsLabel(p.x, p.y, p.r, x, ly0, lw)) return true;
        continue;
      }
      const ply0 = p.y + p.r + 3, ply1 = ply0 + labelH;
      if (Math.abs(x - p.x) < (lw + p.lw) * 0.5 + 8 && ly0 < ply1 && ply0 < ly1) return true;
      // a planet must not sit on a neighbour's label (bright limbs wash out the text)
      if (discHitsLabel(x, y, rr * (1 + (wide - 1) * 0.6) + 5, p.x, ply0, p.lw)) return true;
      if (discHitsLabel(p.x, p.y, p.r * (1 + (p.wide - 1) * 0.6) + 5, x, ly0, lw)) return true;
    }
    return false;
  };

  for (const idx of order){
    const t = items[idx];
    const sizeJitter = 0.62 + rand() * 0.48;
    let rr = t.kind === "galaxy"
      ? Math.max(15, Math.min(rBase * 0.9, 38))
      : Math.max(14, rBase * sizeJitter);
    const lw = labelW(t);
    // horizontal footprint: ringed worlds, the asteroid belt and galaxies are wider than tall
    const wide = (t.kind === "galaxy" || t.asteroids || (t.planet && t.planet.ring)) ? 1.45 : 1;
    let placedOk = false;
    let cx = w * 0.5, cy = h * 0.5;

    // Try random sky spots - prefer loose scatter, tighten radius only if needed
    for (let attempt = 0; attempt < 140; attempt++){
      if (attempt === 50) rr = Math.max(14, rr * 0.88);
      if (attempt === 90) rr = Math.max(14, rr * 0.85);
      const padX = Math.max(side, lw * 0.5 + 4, rr * wide + 6);   // body + rings stay on screen too
      const minX = padX, maxX = w - padX;
      const minY = top + rr + 2;
      const maxY = h - bottom - labelH - rr - 4;   // the label hangs BELOW the planet - keep it on screen
      if (maxX <= minX || maxY <= minY) break;
      cx = minX + rand() * (maxX - minX);
      cy = minY + rand() * (maxY - minY);
      // Slight bias away from dead-center so the field feels uneven
      if (n > 4 && attempt < 40){
        const dx = (cx - w * 0.5) / w, dy = (cy - h * 0.5) / h;
        if (dx * dx + dy * dy < 0.012) continue;
      }
      if (!overlaps(cx, cy, rr, lw, wide)) { placedOk = true; break; }
    }

    if (!placedOk){
      // Last resort: push into the emptiest corner of the remaining sky
      let best = { x: w * 0.5, y: h * 0.5, d: -1 };
      for (let gy = 0; gy < 8; gy++){
        for (let gx = 0; gx < 8; gx++){
          const padX = Math.max(side, lw * 0.5 + 4, rr * wide + 6);   // body + rings stay on screen too
          const x = padX + (w - padX * 2) * ((gx + 0.5) / 8);
          const y = (top + rr) + (h - top - bottom - labelH - rr * 2) * ((gy + 0.5) / 8);
          let d = Infinity;
          for (const p of placed) d = Math.min(d, Math.hypot(x - p.x, y - p.y) - p.r - rr);
          if (d > best.d) best = { x, y, d };
        }
      }
      cx = best.x; cy = best.y;
      rr = Math.max(14, rr * 0.8);
    }

    t.px = (cx / w) * 100;
    t.py = (cy / h) * 100;
    t._fitR = rr;
    t._labelScale = labelScale;
    placed.push({ x: cx, y: cy, r: rr, lw, wide });
  }

  if (mobile){
    list.forEach(t => {
      if (!t.hideOnMobile) return;
      t.px = 50;
      t.py = 140;
      t._fitR = 16;
      t._labelScale = 1;
    });
  }
}

function parkStation(){
  const list = ROOMS[0] && ROOMS[0].targets;
  if (!list || !width || !height) return;
  let best = { x: width * 0.5, y: height * 0.55, d: -1 };
  // keep the station out of the sun's glare
  const sunX = width * SKY_SUN.u, sunY = height * SKY_SUN.v;
  const sunClear = Math.min(width, height) * 0.2;
  for (let gy = 0.22; gy <= 0.82; gy += 0.08){
    for (let gx = 0.14; gx <= 0.86; gx += 0.08){
      const x = gx * width, y = gy * height;
      let d = Math.hypot(sunX - x, sunY - y) - sunClear;
      for (const t of list){
        const px = (t.px / 100) * width, py = (t.py / 100) * height;
        d = Math.min(d, Math.hypot(px - x, py - y) - targetRadius(t));
      }
      if (d > best.d) best = { x, y, d };
    }
  }
  STATION.px = (best.x / width) * 100;
  STATION.py = (best.y / height) * 100;
}

var skyReady = false;
function layoutAllRooms(){
  if (!skyReady || !width || !height) return;
  ROOMS.forEach((room, i) => layoutTargets(room.targets, 77231 + i * 1301));
  parkStation();
}

// ---------- image filename overrides (exact case) ----------
const FILE_OVERRIDE = {
  abysium: "Abyssium", abyssium: "Abyssium",
  cindrix: "Cindrix",
  thal3: "Thal3",
  orionisix: "Orionis-IX",
  volara: "Volara",
  nyxus: "Nyxus-768",
  aurelia: "Aurelia",
  kairon: "Kairon",
  xerith: "Xerith",
  vespera: "Vespera",
  solyn: "Solyn"
};

const planetCache = new Map();

// PERF: downscale big planet PNGs (up to 1024px) ONCE to ~display size -
// rescaling the full-res image every frame was a large per-frame cost.
// 2x supersample keeps them sharp under DPR and the 1.85x camera zoom.
function prescalePlanet(img, r){
  const size = Math.max(2, Math.ceil(r * 2 * 2));
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d");
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  x.drawImage(img, 0, 0, size, size);
  return c;
}

function buildPlanetTextures(list){
  // WebGL draws every world procedurally - skip the PNG artwork (≈11 MB)
  // entirely. If WebGL ever drops out, drawUI calls this again to load it.
  if (gfxMode) { list.forEach(ensureAsteroids); return; }
  list.forEach(t => {
    const key = t.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (planetCache.has(key)) { t.tex = planetCache.get(key); ensureAsteroids(t); return; }

    // planets without artwork go straight to a generated texture (no 404 fetch)
    if (t.noSprite) {
      const tex = makePlanetTexture(t.r, t.planet, t.name.split("").reduce((a,c)=>a+c.charCodeAt(0),0));
      planetCache.set(key, tex); t.tex = tex; ensureAsteroids(t);
      return;
    }

    // Provide an immediate procedural placeholder so planets still render
    // while artwork is fetched after "Enter Orbit".
    if (!t.tex) {
      t.tex = makePlanetTexture(t.r, t.planet, t.name.split("").reduce((a,c)=>a+c.charCodeAt(0),0));
      ensureAsteroids(t);
    }

    const img = new Image();
    // PATCH: hint async decode to avoid layout jank
    try { img.decoding = "async"; } catch {}
    img.onload = () => {
      const tex = prescalePlanet(img, t.r);
      planetCache.set(key, tex); t.tex = tex; ensureAsteroids(t);
    };
    img.onerror = () => {
      const tex = makePlanetTexture(t.r, t.planet, t.name.split("").reduce((a,c)=>a+c.charCodeAt(0),0));
      planetCache.set(key, tex); t.tex = tex; ensureAsteroids(t);
    };
    const fname = FILE_OVERRIDE[key] || key;
    img.src = `assets/planets/${fname}.png`;
  });
}
function setRoom(i){
  currentRoom = Math.max(0, Math.min(i, ROOMS.length-1));
  TARGETS = ROOMS[currentRoom].targets;
  if (missionStarted) buildPlanetTextures(TARGETS);
  if (typeof buildQuickNav === "function") buildQuickNav();
  if (missionStarted && typeof shipGoHome === "function") shipGoHome();
}

// ========================== ASTEROIDS / PLANET TEXTURES ==========================
function seededRand(seed){ let x = seed|0 || 123456789; return () => (x ^= x<<13, x ^= x>>>17, x ^= x<<5, (x>>>0)/4294967295); }
function makePlanetTexture(r, palette, seed=Date.now()){
  const rand = seededRand(seed);
  const c = document.createElement("canvas"); const s = Math.ceil(r*2);
  c.width = c.height = s; const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(s*0.35, s*0.35, r*0.2, s/2, s/2, r);
  g.addColorStop(0, palette.highlight || "#ffffff"); g.addColorStop(0.02, palette.base); g.addColorStop(1, palette.shade);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s/2, s/2, r, 0, Math.PI*2); ctx.fill();
  ctx.save(); ctx.globalCompositeOperation = "overlay";
  for (let i=0;i<120;i++){
    const rr = r*(0.05 + rand()*0.25), a = 0.10 + rand()*0.25;
    ctx.globalAlpha = a; ctx.filter = `blur(${Math.max(0.6, rr*0.15)}px)`;
    const ang = rand()*Math.PI*2, dist = rand()*r*0.7, cx = s/2 + Math.cos(ang)*dist, cy = s/2 + Math.sin(ang)*dist;
    ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI*2); ctx.fillStyle = rand() < 0.5 ? "#ffffff" : "#000000"; ctx.fill();
  }
  ctx.restore(); ctx.filter = "none";
  const rim = ctx.createRadialGradient(s/2, s/2, r*0.9, s/2, s/2, r*1.08);
  rim.addColorStop(0, "rgba(255,255,255,0.0)"); rim.addColorStop(1, (palette.glow || palette.base) + "00");
  ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(s/2, s/2, r*1.08, 0, Math.PI*2); ctx.fill();
  return c;
}
function ensureAsteroids(t){
  if (!t.asteroids || t.beltPoints) return;
  const { count=120, inner=1.6, outer=2.1, tilt=-0.22 } = t.asteroids || {};
  const rand = seededRand(t.name.split("").reduce((a,c)=>a+c.charCodeAt(0),0) ^ 9137);
  const pts = [];
  for (let i=0;i<count;i++){
    const a = (i/count)*Math.PI*2 + rand()*0.5;
    const radius = t.r * (inner + rand()*(outer-inner));
    const er = radius * 0.52;
    pts.push({ a, radius, er, size: 0.6 + rand()*1.4, shade: 0.6 + rand()*0.4, speed: 0.0006 + rand()*0.0006 });
  }
  t.beltPoints = pts; t.beltTilt = tilt;
}
function drawAsteroidBelt(x, y, t){
  if (!t.beltPoints) return;
  // PERF: one path + one fill for the whole belt (was 130 separate fills/frame)
  uictx.save(); uictx.translate(x,y); uictx.rotate(t.beltTilt || 0);
  const fit = targetRadius(t) / (t.r || 1);
  if (fit !== 1) uictx.scale(fit, fit);
  uictx.globalAlpha = 0.6;
  uictx.fillStyle = "rgba(220,230,255,0.85)";
  uictx.beginPath();
  const hideR2 = t.r * t.r;
  for (const p of t.beltPoints){
    p.a += p.speed * frameK;
    const px = Math.cos(p.a) * p.radius, py = Math.sin(p.a) * p.er;
    // far half of the belt passes BEHIND the planet
    if (py < 0 && px * px + py * py < hideR2) continue;
    uictx.moveTo(px + p.size, py);
    uictx.arc(px, py, p.size, 0, Math.PI*2);
  }
  uictx.fill();
  uictx.restore(); uictx.globalAlpha = 1;
}

// ========================== DRAWING ==========================
let lastHoveredIndex = -1;
function makeGalaxyTexture(seed){
  const key = "g" + seed;
  if (galaxyTexCache.has(key)) return galaxyTexCache.get(key);
  const s = 360;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const ctx = c.getContext("2d");
  const rand = seededRand(seed);
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.rotate(-0.5);
  const disc = ctx.createRadialGradient(0, 0, 6, 0, 0, s * 0.48);
  disc.addColorStop(0, "rgba(255,246,224,0.98)");
  disc.addColorStop(0.1, "rgba(255,214,160,0.82)");
  disc.addColorStop(0.26, "rgba(176,140,255,0.42)");
  disc.addColorStop(0.5, "rgba(80,110,210,0.14)");
  disc.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.46, s * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(12,8,24,0.34)";
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.38, s * 0.04, 0.08, 0, Math.PI * 2);
  ctx.fill();
  for (let arm = 0; arm < 2; arm++){
    for (let i = 0; i < 560; i++){
      const t = i / 560;
      const ang = t * Math.PI * 3.5 + arm * Math.PI;
      const rad = 12 + t * s * 0.42;
      const x = Math.cos(ang) * rad + (rand() - 0.5) * (5 + t * 26);
      const y = Math.sin(ang) * rad * 0.32 + (rand() - 0.5) * 8;
      const a = (0.2 + rand() * 0.8) * (1 - t * 0.3);
      ctx.fillStyle = rand() < 0.14 ? `rgba(255,220,170,${a})` : `rgba(220,230,255,${a})`;
      const sz = rand() < 0.05 ? 2.4 : 1;
      ctx.fillRect(x, y, sz, sz);
    }
  }
  ctx.restore();
  const core = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, 30);
  core.addColorStop(0, "rgba(255,255,248,1)");
  core.addColorStop(0.4, "rgba(255,228,186,0.9)");
  core.addColorStop(1, "rgba(255,200,140,0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, 30, 0, Math.PI * 2);
  ctx.fill();
  galaxyTexCache.set(key, c);
  return c;
}
const galaxyTexCache = new Map();
function drawGalaxy(x, y, r, t, now){
  const tex = makeGalaxyTexture(t.name.split("").reduce((a,c)=>a+c.charCodeAt(0), 17));
  const spin = now * 0.00005;
  const size = r * 2.85;
  uictx.save();
  uictx.translate(x, y);
  uictx.rotate(spin);
  uictx.drawImage(tex, -size / 2, -size / 2, size, size);
  uictx.restore();
}

let milkyBand = null, milkyBandKey = "";
function drawMilkyBand(tone){
  const key = width + "x" + height + ":" + tone;
  if (!milkyBand || milkyBandKey !== key){
    const c = document.createElement("canvas");
    c.width = Math.max(2, width);
    c.height = Math.max(2, height);
    const x = c.getContext("2d");
    const theme = tone === "andromeda"
      ? { rot: 0.42, edge: "rgba(40,140,160,0.04)", mid: "rgba(80,200,220,0.09)", core: "rgba(210,245,255,0.15)", mid2: "rgba(90,140,255,0.08)", edge2: "rgba(40,80,160,0.03)" }
      : { rot: -0.38, edge: "rgba(80,100,190,0.03)", mid: "rgba(160,140,255,0.08)", core: "rgba(255,236,200,0.16)", mid2: "rgba(140,120,230,0.08)", edge2: "rgba(70,90,170,0.03)" };
    x.save();
    x.translate(width / 2, height * 0.5);
    x.rotate(theme.rot);
    const band = Math.max(120, height * 0.55);
    const g = x.createLinearGradient(0, -band, 0, band);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.32, theme.edge);
    g.addColorStop(0.46, theme.mid);
    g.addColorStop(0.5, theme.core);
    g.addColorStop(0.54, theme.mid2);
    g.addColorStop(0.68, theme.edge2);
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(-width, -band, width * 2, band * 2);
    const rand = seededRand(tone === "andromeda" ? 8811 : 2026);
    for (let i = 0; i < 420; i++){
      const px = (rand() - 0.5) * width * 1.5;
      const py = (rand() - 0.5) * height * 0.22;
      x.fillStyle = `rgba(255,255,255,${0.1 + rand() * 0.55})`;
      x.fillRect(px, py, rand() < 0.08 ? 2 : 1, 1);
    }
    x.restore();
    milkyBand = c;
    milkyBandKey = key;
  }
  uictx.drawImage(milkyBand, 0, 0);
}

function drawPlanetHalo(x, y, t, r, now){
  // cached radial-gradient sprite - no shadowBlur, one drawImage
  const pulse = 0.9 + Math.sin(now*0.0008 + r*0.03)*0.1;
  const sprite = getGlowSprite(t.planet.glow || t.planet.base);
  const gr = r * 2.4 * pulse;
  uictx.globalAlpha = 0.42;
  uictx.drawImage(sprite, x - gr, y - gr, gr * 2, gr * 2);
  uictx.globalAlpha = 1;
}
function drawPlanetSparkle(x,y,r,now){
  // Throttle sparkle updates (every 40ms = ~25fps for this effect)
  const sparkleFrame = Math.floor(now / 40);
  const a = (sparkleFrame * 0.024) % (Math.PI*2); // Simpler calculation
  const sx = x + Math.cos(a) * r*0.35, sy = y + Math.sin(a*1.3) * r*0.22;
  uictx.save(); 
  uictx.globalAlpha = 0.22 + Math.sin(sparkleFrame*0.4)*0.08; // Simpler calculation
  uictx.fillStyle = "#ffffff"; 
  uictx.beginPath(); 
  uictx.arc(sx, sy, Math.max(1.4, r*0.038), 0, Math.PI*2); // Slightly smaller
  uictx.fill(); 
  uictx.restore();
}
function jitterFor(t){
  const seed = t.name.split("").reduce((a,c)=>a+c.charCodeAt(0),0);
  const now = performance.now()*0.001;
  const amp = Math.max(1.2, Math.min(6, t.r*0.08));
  return { x: Math.cos(now*0.6 + seed*0.01) * amp, y: Math.sin(now*0.7 + seed*0.02) * amp };
}

// Palette object -> its key ("amber", "aqua", ...) for the WebGL look lookup
const PALETTE_KEY = new Map(Object.keys(PLANETS).map(k => [PLANETS[k], k]));
function gfxTargetInfo(t){
  return {
    name: t.name,
    palette: PALETTE_KEY.get(t.planet) || "aqua",
    ring: !!t.planet.ring,
    ringTilt: t.ringTilt,
    kind: t.kind,
    belt: !!t.asteroids
  };
}
// Looks are dealt to ALL rooms in one pass (fixed order), which is what lets
// gfx.js guarantee that no two planets anywhere on the site look the same.
let gfxLooksDealt = false;
function dealGfxLooks(){
  gfxLooksDealt = true;
  if (typeof GFX.assignLooks !== "function") return;
  const all = [], info = [];
  ROOMS.forEach((room, ri) => room.targets.forEach(t => {
    all.push(t);
    info.push(Object.assign(gfxTargetInfo(t), { room: ri }));
  }));
  const looks = GFX.assignLooks(info);
  all.forEach((t, i) => { t._gfx = looks[i] || null; });
}
function gfxSpec(t){
  if (!gfxLooksDealt) dealGfxLooks();
  if (t._gfx === undefined) t._gfx = GFX.describe(gfxTargetInfo(t)) || null;
  return t._gfx;
}

function drawPlanetLabel(px, py, r, t){
  // Planet labels - pre-rendered sprite, one drawImage per frame
  ensureLabelSprite(t);
  const ls = t._labelSprite;
  const s = t._labelScale || 1;
  uictx.drawImage(ls.canvas, px - (ls.w * s) / 2, py + r + 4, ls.w * s, ls.h * s);
}

function drawTargetPlanet(x,y,t, hovered, now){
  const r = targetRadius(t);
  const j = jitterFor(t);
  const px = x + j.x, py = y + j.y;

  // ---- WebGL path: lit sphere / spiral galaxy drawn on the layer below ----
  if (gfxFrame) {
    const hv = t._hv || 0;
    t._hv = hv + ((hovered ? 1 : 0) - hv) * gfxHoverA;
    const spec = gfxSpec(t);
    const drawn = (t.kind === "galaxy")
      ? GFX.galaxy(px, py, r, spec, t._hv)
      : GFX.planet(px, py, r, spec, t._hv);
    if (drawn) {
      if (t.beltPoints) drawAsteroidBelt(px, py, t);
      drawPlanetLabel(px, py, r, t);
      return;
    }
  }

  // ---- 2D fallback path ----
  drawPlanetHalo(x,y,t,r,now);

  if (t.kind === "galaxy") {
    drawGalaxy(px, py, r, t, now);
  } else if (t.tex) {
    uictx.drawImage(t.tex, px - r, py - r, r * 2, r * 2);
  }

  if (t.kind !== "galaxy" && t.planet.ring){
    uictx.save();
    uictx.translate(px, py);
    uictx.rotate(typeof t.ringTilt === "number" ? t.ringTilt : -0.22);

    const ringGlow = 0.8 + Math.sin(now * 0.0008 + r * 0.03) * 0.2;
    const ringColor = t.planet.ringColor || "rgba(200,220,255,.55)";
    // soft under-glow pass (wide + faint) replaces expensive shadowBlur
    uictx.strokeStyle = ringColor;
    uictx.globalAlpha = 0.25 * ringGlow;
    uictx.lineWidth = Math.max(5, r * 0.24);
    uictx.beginPath();
    uictx.ellipse(0, 0, r*1.35, r*0.55, 0, 0, Math.PI*2);
    uictx.stroke();
    // crisp main ring
    uictx.globalAlpha = ringGlow;
    uictx.lineWidth = Math.max(2, r * 0.1);
    uictx.beginPath();
    uictx.ellipse(0, 0, r*1.35, r*0.55, 0, 0, Math.PI*2);
    uictx.stroke();

    uictx.restore();
    uictx.globalAlpha = 1;
  }

  if (t.beltPoints) drawAsteroidBelt(px, py, t);
  if (t.kind !== "galaxy") drawPlanetSparkle(px,py,r,now);

  if (hovered){
    const glowPulse = 0.85 + Math.sin(now * 0.003) * 0.15;
    const sprite = getGlowSprite(t.planet.glow || t.planet.base);
    const gr = r * 2.9;
    uictx.globalAlpha = 0.55 * glowPulse;
    uictx.drawImage(sprite, px - gr, py - gr, gr * 2, gr * 2);
    uictx.globalAlpha = 1;
  }

  drawPlanetLabel(px, py, r, t);
}

// === Decorative Space Station (procedural Star Wars / Trek vibe) ============
const STATION_CFG = {
  label: SITE.station?.label || "Station",
  sprite: "", // procedural art - ignore flat PNG icon
  px: (typeof SITE.station?.px === "number") ? SITE.station.px : 22,
  py: (typeof SITE.station?.py === "number") ? SITE.station.py : 58,
  scale: SITE.station?.scale ?? 1.35
};
const STATION = {
  r: 28, rot: 0, rotSpeed: 0.0022, pulse: 0, ringRot: 0,
  ...STATION_CFG
};
skyReady = true;
layoutAllRooms();

function drawStation(){
  const x = toPx(STATION.px, width);
  const y = toPx(STATION.py, height);
  // Shrink on narrow / touch screens so it doesn't crowd Arcade & other planets
  const mobile = (typeof matchMedia === "function" && (
    matchMedia("(max-width: 720px)").matches || matchMedia("(pointer: coarse)").matches
  )) || width < 720;
  const scaleMul = mobile ? 0.55 : 1;
  const R = STATION.r * (STATION.scale || 1) * scaleMul;
  const t = performance.now();

  STATION.rot += STATION.rotSpeed * frameK;
  STATION.ringRot += STATION.rotSpeed * 0.55 * frameK;
  STATION.pulse = 0.5 + 0.5 * Math.sin(t * 0.0024);

  // The station is a real 3D model on the ship's WebGL canvas whenever
  // three.js is up (js/ship3d.js: _buildStation). That canvas is not under
  // this 2D camera transform, so hand over screen coordinates.
  const on3D = !!(window.updateStation3D && window.updateStation3D({
    x: (x - width / 2 - cam.x) * cam.scale + width / 2,
    y: (y - height / 2 - cam.y) * cam.scale + height / 2,
    scale: (R / 37.8) * cam.scale,
    visible: true
  }));

  if (!on3D) {   // ---- 2D fallback (no WebGL / three.js / reduced motion) ----
  uictx.save();
  uictx.translate(x, y);

  // ambient glow behind the station
  const glow = uictx.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 3.2);
  glow.addColorStop(0, `rgba(120,180,255,${0.16 + STATION.pulse * 0.08})`);
  glow.addColorStop(0.45, "rgba(80,130,220,0.06)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  uictx.fillStyle = glow;
  uictx.beginPath(); uictx.arc(0, 0, R * 3.2, 0, Math.PI * 2); uictx.fill();

  // outer habitat ring (DS9 / Golan vibe) - slow counter-rotate
  uictx.save();
  uictx.rotate(STATION.ringRot);
  uictx.strokeStyle = "rgba(170,195,230,0.55)";
  uictx.lineWidth = Math.max(2, R * 0.08);
  uictx.beginPath(); uictx.arc(0, 0, R * 1.72, 0, Math.PI * 2); uictx.stroke();
  uictx.strokeStyle = "rgba(90,120,170,0.85)";
  uictx.lineWidth = Math.max(1, R * 0.035);
  uictx.beginPath(); uictx.arc(0, 0, R * 1.58, 0, Math.PI * 2); uictx.stroke();
  // ring modules / docking bays
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const mx = Math.cos(a) * R * 1.65;
    const my = Math.sin(a) * R * 1.65;
    uictx.save();
    uictx.translate(mx, my);
    uictx.rotate(a + Math.PI / 2);
    uictx.fillStyle = i % 2 ? "#6a7f9e" : "#4e617c";
    uictx.fillRect(-R * 0.14, -R * 0.08, R * 0.28, R * 0.16);
    uictx.fillStyle = i % 3 === 0
      ? `rgba(255,220,120,${0.45 + STATION.pulse * 0.4})`
      : `rgba(120,210,255,${0.35 + STATION.pulse * 0.35})`;
    uictx.fillRect(-R * 0.05, -R * 0.03, R * 0.1, R * 0.06);
    uictx.restore();
  }
  // spokes to hub
  uictx.strokeStyle = "rgba(140,165,200,0.45)";
  uictx.lineWidth = Math.max(1, R * 0.03);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 8;
    uictx.beginPath();
    uictx.moveTo(Math.cos(a) * R * 0.7, Math.sin(a) * R * 0.7);
    uictx.lineTo(Math.cos(a) * R * 1.55, Math.sin(a) * R * 1.55);
    uictx.stroke();
  }
  uictx.restore();

  // tilted orbital ring (Death Star / ringworld silhouette)
  uictx.save();
  uictx.rotate(-0.42 + STATION.rot * 0.15);
  uictx.strokeStyle = `rgba(190,215,255,${0.35 + STATION.pulse * 0.2})`;
  uictx.lineWidth = Math.max(1.2, R * 0.045);
  uictx.shadowColor = "rgba(120,180,255,0.55)";
  uictx.shadowBlur = 10;
  uictx.beginPath(); uictx.ellipse(0, 0, R * 2.15, R * 0.72, 0, 0, Math.PI * 2); uictx.stroke();
  uictx.shadowBlur = 0;
  // ring traffic lights
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + t * 0.0006;
    const lx = Math.cos(a) * R * 2.15;
    const ly = Math.sin(a) * R * 0.72;
    uictx.fillStyle = i % 2
      ? `rgba(255,230,140,${0.5 + STATION.pulse * 0.5})`
      : `rgba(140,220,255,${0.45 + STATION.pulse * 0.4})`;
    uictx.beginPath(); uictx.arc(lx, ly, Math.max(1.2, R * 0.045), 0, Math.PI * 2); uictx.fill();
  }
  uictx.restore();

  // main body rotates slowly
  uictx.save();
  uictx.rotate(STATION.rot);

  // solar / radiator wings
  for (const side of [-1, 1]) {
    uictx.fillStyle = "#2a3648";
    uictx.fillRect(side * R * 0.55, -R * 0.95, side * R * 0.95, R * 0.28);
    uictx.fillStyle = "#3d5168";
    uictx.fillRect(side * R * 0.58, -R * 0.9, side * R * 0.88, R * 0.08);
    uictx.fillRect(side * R * 0.58, -R * 0.78, side * R * 0.88, R * 0.08);
    // panel grid
    uictx.strokeStyle = "rgba(100,180,255,0.25)";
    uictx.lineWidth = 0.8;
    for (let g = 0; g < 5; g++) {
      const gx = side * (R * 0.62 + g * R * 0.18);
      uictx.beginPath();
      uictx.moveTo(gx, -R * 0.95);
      uictx.lineTo(gx, -R * 0.67);
      uictx.stroke();
    }
    // blue energy shimmer on panels
    uictx.fillStyle = `rgba(100,190,255,${0.08 + STATION.pulse * 0.1})`;
    uictx.fillRect(side * R * 0.58, -R * 0.92, side * R * 0.88, R * 0.22);
  }

  // spherical hub (Death Star core)
  const hub = uictx.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.1, 0, 0, R * 0.95);
  hub.addColorStop(0, "#d8e6ff");
  hub.addColorStop(0.35, "#8aa0c0");
  hub.addColorStop(0.7, "#4a5a72");
  hub.addColorStop(1, "#1c2430");
  uictx.fillStyle = hub;
  uictx.beginPath(); uictx.arc(0, 0, R * 0.78, 0, Math.PI * 2); uictx.fill();

  // equatorial trench
  uictx.strokeStyle = "#0e141c";
  uictx.lineWidth = Math.max(2, R * 0.1);
  uictx.beginPath(); uictx.arc(0, 0, R * 0.78, -0.18, Math.PI + 0.18); uictx.stroke();
  uictx.strokeStyle = "rgba(255,210,120,0.35)";
  uictx.lineWidth = Math.max(1, R * 0.035);
  uictx.beginPath(); uictx.arc(0, 0, R * 0.78, 0.15, Math.PI - 0.15); uictx.stroke();

  // surface panel lines
  uictx.strokeStyle = "rgba(20,28,40,0.55)";
  uictx.lineWidth = 1;
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    uictx.beginPath();
    uictx.ellipse(0, 0, R * 0.78, R * 0.78 * Math.abs(Math.cos(i * 0.35)), 0, 0, Math.PI * 2);
    uictx.stroke();
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    uictx.beginPath();
    uictx.moveTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2);
    uictx.lineTo(Math.cos(a) * R * 0.76, Math.sin(a) * R * 0.76);
    uictx.stroke();
  }

  // superlaser / sensor dish (Death Star homage - small)
  uictx.fillStyle = "#2a3548";
  uictx.beginPath(); uictx.arc(-R * 0.28, -R * 0.28, R * 0.22, 0, Math.PI * 2); uictx.fill();
  uictx.strokeStyle = "#6a7f9e";
  uictx.lineWidth = 1.2;
  uictx.stroke();
  const dish = uictx.createRadialGradient(-R * 0.28, -R * 0.28, 0, -R * 0.28, -R * 0.28, R * 0.16);
  dish.addColorStop(0, `rgba(180,230,255,${0.55 + STATION.pulse * 0.35})`);
  dish.addColorStop(0.6, "rgba(60,120,180,0.35)");
  dish.addColorStop(1, "rgba(20,40,60,0.1)");
  uictx.fillStyle = dish;
  uictx.beginPath(); uictx.arc(-R * 0.28, -R * 0.28, R * 0.16, 0, Math.PI * 2); uictx.fill();

  // command tower / spire
  uictx.fillStyle = "#5a6e88";
  uictx.fillRect(-R * 0.08, -R * 1.15, R * 0.16, R * 0.4);
  uictx.fillStyle = "#8aa0c0";
  uictx.fillRect(-R * 0.12, -R * 1.2, R * 0.24, R * 0.1);
  uictx.fillStyle = `rgba(255,220,120,${0.55 + STATION.pulse * 0.45})`;
  uictx.beginPath(); uictx.arc(0, -R * 1.22, Math.max(1.5, R * 0.05), 0, Math.PI * 2); uictx.fill();

  // docking arm
  uictx.strokeStyle = "#7a90b0";
  uictx.lineWidth = Math.max(1.5, R * 0.05);
  uictx.beginPath();
  uictx.moveTo(R * 0.55, R * 0.2);
  uictx.lineTo(R * 1.15, R * 0.55);
  uictx.stroke();
  uictx.fillStyle = "#9bb0cc";
  uictx.beginPath(); uictx.arc(R * 1.15, R * 0.55, R * 0.1, 0, Math.PI * 2); uictx.fill();
  uictx.fillStyle = `rgba(120,220,255,${0.4 + STATION.pulse * 0.4})`;
  uictx.beginPath(); uictx.arc(R * 1.15, R * 0.55, R * 0.045, 0, Math.PI * 2); uictx.fill();

  // hull window lights
  const windows = [
    [0.35, 0.15], [0.45, -0.1], [0.2, 0.4], [-0.15, 0.35],
    [0.55, 0.35], [-0.45, 0.15], [0.1, -0.5], [-0.5, -0.15]
  ];
  for (let i = 0; i < windows.length; i++) {
    const [wx, wy] = windows[i];
    const blink = 0.45 + 0.55 * Math.sin(t * 0.003 + i * 1.7);
    uictx.fillStyle = i % 3 === 0
      ? `rgba(255,220,120,${blink})`
      : `rgba(160,220,255,${blink})`;
    uictx.fillRect(wx * R, wy * R, Math.max(1.5, R * 0.06), Math.max(1.2, R * 0.045));
  }

  // engine glow at the "rear"
  uictx.fillStyle = `rgba(100,190,255,${0.25 + STATION.pulse * 0.35})`;
  uictx.beginPath(); uictx.ellipse(0, R * 0.72, R * 0.22, R * 0.1, 0, 0, Math.PI * 2); uictx.fill();
  uictx.fillStyle = `rgba(220,245,255,${0.35 + STATION.pulse * 0.4})`;
  uictx.beginPath(); uictx.ellipse(0, R * 0.72, R * 0.1, R * 0.045, 0, 0, Math.PI * 2); uictx.fill();

  uictx.restore(); // end body rotate

  // nav beacon (world-space, doesn't spin with hull)
  uictx.fillStyle = `rgba(255,255,255,${0.7 + STATION.pulse * 0.3})`;
  uictx.shadowColor = "rgba(180,220,255,0.9)";
  uictx.shadowBlur = 8;
  uictx.beginPath();
  uictx.arc(R * 1.55, -R * 0.15, 1.8 + STATION.pulse * 1.2, 0, Math.PI * 2);
  uictx.fill();
  uictx.shadowBlur = 0;

  uictx.restore();
  }   // ---- end of the 2D fallback body ----

  // label plate
  uictx.font = "700 12px 'Space Grotesk', 'Segoe UI', sans-serif";
  const label = STATION.label || "Station";
  if (STATION._lw == null) STATION._lw = uictx.measureText(label).width;
  const lw = STATION._lw;
  const ly = y + R * 1.85;
  const padX = 10, padY = 5;
  const bx = x - lw / 2 - padX;
  const by = ly - 11;
  const bw = lw + padX * 2;
  const bh = 18;
  uictx.fillStyle = "rgba(8,14,26,0.6)";
  uictx.beginPath();
  uictx.moveTo(bx + 9, by);
  uictx.arcTo(bx + bw, by, bx + bw, by + bh, 9);
  uictx.arcTo(bx + bw, by + bh, bx, by + bh, 9);
  uictx.arcTo(bx, by + bh, bx, by, 9);
  uictx.arcTo(bx, by, bx + bw, by, 9);
  uictx.closePath();
  uictx.fill();
  uictx.strokeStyle = "rgba(140,180,230,0.4)";
  uictx.lineWidth = 1;
  uictx.stroke();
  // Centre the text in the plate ourselves: drawTargets leaves the baseline at
  // "top", which used to push the name down over the bottom edge.
  uictx.fillStyle = "#d5e6ff";
  uictx.textAlign = "center";
  uictx.textBaseline = "middle";
  uictx.fillText(label, x, by + bh / 2 + 0.5);
  uictx.textAlign = "start";
  uictx.textBaseline = "top";
}

function drawTargets(){
  const warping = cam.active || Math.abs(cam.scale - 1) > 0.02;
  uictx.textBaseline = "top";
  const now = performance.now();
  let hoveredIdx = -1;

  TARGETS.forEach((t, i) => {
    if (isMobileLayout() && t.hideOnMobile) return;
    const x = toPx(t.px, width);
    const y = toPx(targetPy(t), height);
    const r = targetRadius(t);
    let hovered = false;
    if (!warping && !ship.moving){
      const w = screenToWorld(mouseX, mouseY);
      const dist = Math.hypot(w.x - x, w.y - y);
      hovered = dist <= ((t.kind === "galaxy") ? r * 1.25 : r) + 14;
      if (hovered) hoveredIdx = i;
    }
    drawTargetPlanet(x, y, t, hovered, now);
  });

  // Decorative station - home room only (hidden on Solar System / room 1)
  if (currentRoom === 0) drawStation();
  else if (window.updateStation3D) window.updateStation3D({ visible: false });

  // pointer cursor over clickable planets (cheap: only touch DOM on change)
  if (hoveredIdx !== lastHoveredIndex) ui.style.cursor = hoveredIdx >= 0 ? "pointer" : "";
  lastHoveredIndex = hoveredIdx;
}
// Start the WebGL frame (sun first, planets are queued by drawTargetPlanet).
// Also handles the hand-over if WebGL disappears mid-session.
let _uiLastTs = 0;
function beginGfxFrame(now){
  const live = !!(window.GFX && GFX.ok);
  if (gfxMode && !live) {
    // context lost / shader failure → 2D renderer takes over, needs artwork
    gfxMode = false;
    try { GFX.clear(); } catch {}
    buildPlanetTextures(TARGETS);
  } else if (!gfxMode && live) {
    gfxMode = true;       // context restored
  }
  if (!gfxMode) return false;

  const dt = Math.min(100, Math.max(0, now - (_uiLastTs || now)));
  _uiLastTs = now;
  gfxHoverA = Math.min(1, 1 - Math.pow(0.84, (dt || 16.7) / 16.7));

  updateSunPos();
  const ok = GFX.begin({
    w: width, h: height,
    camX: cam.x, camY: cam.y, camScale: cam.scale,
    time: reduceMotion ? 12 : now / 1000,   // frozen worlds for reduced motion
    sunX: SUN.x, sunY: SUN.y
  });
  if (ok) GFX.sun(SUN.x, SUN.y, 30 * SUN.scale);
  return ok;
}

function drawUI(){
  uictx.clearRect(0,0,width,height);
  if (currentRoom === 2) drawMilkyBand("milky");
  else if (currentRoom === 3) drawMilkyBand("andromeda");
  gfxFrame = beginGfxFrame(performance.now());
  uictx.save();
  uictx.translate(width/2, height/2);
  uictx.scale(cam.scale, cam.scale);
  uictx.translate(-width/2 - cam.x, -height/2 - cam.y);
  drawTargets();
  uictx.restore();
}

// ========================== CAMERA ==========================
const cam = { x:0, y:0, scale:1, tx:0, ty:0, ts:1, active:false, arriving:false, onArrive:null };
function updateCam(dt = 16.7){
  // time-based smoothing (equivalent to 0.12/frame at 60fps) so slow devices
  // converge in the same wall-clock time instead of taking forever
  const a = Math.min(1, 1 - Math.pow(0.88, dt / 16.7));
  cam.x += (cam.tx - cam.x) * a;
  cam.y += (cam.ty - cam.y) * a;
  cam.scale += (cam.ts - cam.scale) * a;
  if (cam.active && ship.phase !== "landing" &&
      Math.abs(cam.x-cam.tx)<0.6 && Math.abs(cam.y-cam.ty)<0.6 && Math.abs(cam.scale-cam.ts)<0.01){
    cam.active = false;
    if (!cam.arriving) {
      cam.arriving = true;
      setTimeout(() => {
        cam.arriving = false;
        cam.tx = 0; cam.ty = 0; cam.ts = 1;
        if (typeof cam.onArrive === "function") cam.onArrive();
        cam.onArrive = null;
        warpTarget = CONFIG.STARS.CRUISE_SPEED;
      }, ship.site ? CONFIG.CAMERA.LAND_HOLD : CONFIG.CAMERA.RETURN_DELAY);   // a moment to watch the dust settle
    }
  }
}

// ========================== HELPERS ==========================
function toPx(p, size){ return (p/100) * size; }

// ========================== SHIP (3D only) ==========================
function ensureShip(){
  if (!ship.x && !ship.y){
    ship.x = width / 2;
    ship.y = height * 0.86;
    placeShipAt(ship.x, ship.y, ship.angle);
  }
}
function ensureShip3D(){
  const cvs = document.getElementById("ship3d");
  if (!cvs) return;
  if (window.initShip3D && !reduceMotion) {
    try {
      window.initShip3D("ship3d");
      window.updateShip3D?.({ engineOn: true });
      placeShipAt(ship.x, ship.y, ship.angle);
    }
    catch (e){ console.warn("Ship3D init failed:", e); }
  }
}
function placeShipAt(x, y, deg, scale){
  ship.x = x; ship.y = y; ship.angle = deg;
  if (typeof scale === "number") ship.scale = scale;
  if (window.updateShip3D){
    try {
      window.updateShip3D({
        x: x/width,
        y: y/height,
        angleDeg: deg + CONFIG.SHIP.ANGLE_OFFSET,
        scale: (typeof scale === "number") ? scale : undefined
      });
    } catch {}
  }
}
function aimShipTowards(tx, ty){
  const dx = tx - ship.x, dy = ty - ship.y;
  const deg = Math.atan2(dy, dx) * 180 / Math.PI;
  placeShipAt(ship.x, ship.y, deg);
}

// Bezier helpers
function cubic(p0,p1,p2,p3,t){ const it=1-t; return { x: it*it*it*p0.x + 3*it*it*t*p1.x + 3*it*t*t*p2.x + t*t*t*p3.x,
                                                      y: it*it*it*p0.y + 3*it*it*t*p1.y + 3*it*t*t*p2.y + t*t*t*p3.y }; }
function cubicTangent(p0,p1,p2,p3,t){ const it=1-t; return { x: 3*it*it*(p1.x-p0.x) + 6*it*t*(p2.x-p1.x) + 3*t*t*(p3.x-p2.x),
                                                             y: 3*it*it*(p1.y-p0.y) + 6*it*t*(p2.y-p1.y) + 3*t*t*(p3.y-p2.y) }; }
const easeInOutCubic = t => t<0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2,3)/2;
const smooth01 = t => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t*t*(3 - 2*t); };
function lerpDeg(a, b, k){ const d = ((b - a + 540) % 360) - 180; return a + d * k; }   // the short way round

// ---- landing on planets ----
// The ship flies to a planet, comes down on it with its gear out and stays
// there until the next trip. js/ship3d.js does the gear, thrusters, shadow and
// dust from the single "land" number this file feeds it.
const SHIP_LEN = 90;                                          // ship length on screen at scale 1, in px
const _shipArgs = { view: cam, land: 0, dust: undefined };    // reused every frame, no garbage

function shipBusy(){ return ship.moving && !ship.quiet; }     // a flight back to the parking spot can be interrupted
function shipCanLand(t){
  // needs the WebGL planets (the 2D ones are drawn over the ship) and the 3D ship itself
  return !!t && t.kind !== "galaxy" && gfxMode && !reduceMotion &&
         !!(window.ship3DReady && window.ship3DReady());
}
// Where it sets down: a little toward the sun from the middle of the disc, so
// it lands on the lit side and well clear of the label underneath.
function landingSite(t){
  const cx = toPx(t.px, width), cy = toPx(targetPy(t), height), r = targetRadius(t);
  const sx = width * SKY_SUN.u - cx, sy = height * SKY_SUN.v - cy;
  const d = Math.hypot(sx, sy) || 1;
  return { x: cx + (sx / d) * r * 0.24, y: cy + (sy / d) * r * 0.24 };
}
// small enough to look like it is standing on the planet, big enough to still read as the ship
function landedScale(t){
  return Math.max(0.17, Math.min(0.34, (targetRadius(t) * 0.62) / SHIP_LEN));
}
// planets move when the window is resized, so a parked ship moves with its planet
function reseatShip(){
  if (!ship.site || ship.moving) return;
  const s = landingSite(ship.site);
  placeShipAt(s.x, s.y, ship.angle, landedScale(ship.site));
}
function zoomOnShip(onArrive){
  cam.tx = ship.x - width/2; cam.ty = ship.y - height/2; cam.ts = CONFIG.CAMERA.ZOOM; cam.active = true;
  cam.onArrive = () => { if (typeof onArrive === "function") onArrive(); };
}

// opts.target: the planet or galaxy being visited. opts.quiet: reposition only
// (no sound, no warp tint, no zoom at the end).
function flyShipTo(targetX, targetY, onArrive, theme, opts){
  ensureShip();
  const tgt = (opts && opts.target) || null;
  const quiet = !!(opts && opts.quiet);

  // already standing on that planet: nothing to fly, just close in on it
  if (tgt && ship.site === tgt && !ship.moving) { zoomOnShip(onArrive); return; }

  const land = shipCanLand(tgt);
  const p0 = { x: ship.x, y: ship.y }, p3 = { x: targetX, y: targetY };
  const dx = p3.x - p0.x, dy = p3.y - p0.y, dist = Math.hypot(dx, dy);
  const arc = dist * CONFIG.SHIP.ARC_HEIGHT;
  const midx = (p0.x + p3.x)/2, midy = (p0.y + p3.y)/2;
  const nx = -dy/(dist||1), ny = dx/(dist||1);
  const p1 = { x: midx + nx*arc, y: midy + ny*arc };
  const p2 = { x: midx + nx*arc, y: midy + ny*arc };

  ship.path = { p0,p1,p2,p3 }; ship.t0 = performance.now(); ship.dur = CONFIG.SHIP.FLIGHT_MS;
  ship.moving = true; ship.onArrive = onArrive || null;
  ship.phase = "cruise"; ship.quiet = quiet;
  ship.next = land ? tgt : null;            // the planet it will set down on
  ship.site = null;
  ship.a0 = ship.angle;                     // heading and size it sets off with
  ship.s0 = ship.scale;
  ship.land0 = ship.land;                   // above 0 when it is taking off from a planet
  ship.s1 = quiet ? 1
          : land ? CONFIG.SHIP.APPROACH_SCALE
          : (tgt && tgt.kind === "galaxy") ? 0.3      // dives into the galaxy
          : CONFIG.SHIP.LAND_SCALE;

  if (!quiet) {
    // play() returns a promise that rejects when the browser refuses (tab in the background, no gesture yet)
    try { shootSfx.currentTime = 0; const pr = shootSfx.play(); if (pr && pr.catch) pr.catch(() => {}); } catch {}
    if (!reduceMotion) warpTarget = Math.max(warpTarget, 0.08);

    const ttheme = theme || pickWarpTheme(true);
    warpOverlay.classList.remove("theme-cyan","theme-violet","theme-magma","theme-emerald","pulse");
    warpOverlay.classList.add(ttheme);
    setStarTintFromTheme(ttheme);
    if (CONFIG.WARP.USE_PULSE) warpOverlay.classList.add("pulse");
  }

  window.updateShip3D?.({ engineOn: true });
}

function shipCruise(now){
  const t = Math.min(1, (now - ship.t0) / ship.dur);
  const et = easeInOutCubic(t);

  const p = cubic(ship.path.p0, ship.path.p1, ship.path.p2, ship.path.p3, et);
  const tg = cubicTangent(ship.path.p0, ship.path.p1, ship.path.p2, ship.path.p3, et);
  let angle = Math.atan2(tg.y, tg.x) * 180 / Math.PI;

  // leaving a planet: lift off and swing round onto the flight path instead of snapping to it
  if (ship.land0 > 0) {
    const k = smooth01(t / 0.32);
    ship.land = ship.land0 * (1 - k);
    angle = lerpDeg(ship.a0, angle, k);
  }

  // climb toward the camera mid-flight, then sink again for the approach
  const lift = Math.max(0, 0.98 - (ship.s0 + ship.s1) / 2);
  const scale = ship.s0 + (ship.s1 - ship.s0) * et + Math.sin(Math.PI * et) * lift;
  placeShipAt(p.x, p.y, angle, scale);

  if (t < 1) return;
  ship.land0 = 0; ship.land = 0;
  if (ship.next) { shipBeginDescent(now); return; }

  ship.moving = false; ship.phase = "idle"; ship.path = null;
  window.updateShip3D?.({ engineOn: false });
  if (ship.quiet) return;                   // back at the parking spot: no zoom, nothing to open
  if (!reduceMotion) warpTarget = 0.22;
  const arrive = ship.onArrive; ship.onArrive = null;
  zoomOnShip(arrive);
}

function shipBeginDescent(now){
  const t = ship.next;
  ship.phase = "landing"; ship.t0 = now; ship.dur = CONFIG.SHIP.LAND_MS;
  ship.a0 = ship.angle; ship.s0 = ship.scale; ship.s1 = landedScale(t);
  ship.spin = (Math.random() < 0.5 ? -1 : 1) * (30 + Math.random() * 30);   // settles with a part turn
  _shipArgs.dust = (t.planet && (t.planet.glow || t.planet.base)) || "#cfd8ea";
  window.updateShip3D?.({ engineOn: false });
  if (!reduceMotion) warpTarget = 0.22;
  // the camera closes in while the ship comes down
  const arrive = ship.onArrive; ship.onArrive = null;
  zoomOnShip(arrive);
}

function shipDescend(now){
  const t = Math.min(1, (now - ship.t0) / ship.dur);
  const e = 1 - Math.pow(1 - t, 3);         // quick at first, feathering in at the end
  ship.land = t;
  placeShipAt(ship.x, ship.y, ship.a0 + ship.spin * e, ship.s0 + (ship.s1 - ship.s0) * e);
  if (t < 1) return;
  ship.land = 1; ship.moving = false; ship.phase = "idle"; ship.path = null;
  ship.site = ship.next; ship.next = null;
}

// A new room has different planets, so the ship lifts off and heads back to
// its parking spot at the bottom of the screen.
function shipGoHome(){
  const hx = width / 2, hy = height * 0.86;
  if (!ship.site && !ship.moving && ship.scale > 0.95 && Math.hypot(ship.x - hx, ship.y - hy) < 6) return;
  if (reduceMotion || !(window.ship3DReady && window.ship3DReady())) {
    ship.moving = false; ship.phase = "idle"; ship.path = null;
    ship.site = null; ship.next = null; ship.land = 0;
    placeShipAt(hx, hy, -90, 1);
    return;
  }
  flyShipTo(hx, hy, null, null, { quiet: true });
}

function updateShip(){
  const now = performance.now();
  if (ship.moving && ship.phase === "landing") shipDescend(now);
  else if (ship.moving && ship.path) shipCruise(now);

  // every frame: keep the 3D ship under the same camera as the planets
  _shipArgs.land = ship.land;
  if (window.updateShip3D) window.updateShip3D(_shipArgs);
}

// ========================== LANDING OVERLAY ==========================
let landing;
function ensureLanding(){
  if (landing) return;
  landing = document.createElement("div");
  landing.id = "landing"; landing.hidden = true;
  landing.innerHTML = `
    <div class="landing__bg"></div>
    <div class="landing__panel">
      <header class="landing__head">
        <button class="landing__close btn-lcars" aria-label="Close">Back<span class="landing__close-more"> to orbit</span></button>
        <h2 id="landing-title" class="holographic"></h2>
      </header>
      <div id="landing-body"></div>
    </div>`;
  document.body.appendChild(landing);
  landing.querySelector(".landing__close").addEventListener("click", closeLanding);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (lightbox && !lightbox.hidden) return; // lightbox owns Escape
    if (landing && !landing.hidden) closeLanding();
  });
}
function closeLanding(){
  if (!landing) return;
  closeLightbox();
  landing.hidden = true;
  if (window.destroyArcade) window.destroyArcade(); // stop the game loop if running
}
function setLandingBackgroundByPlanet(t){
  ensureLanding();
  const bgEl = landing.querySelector(".landing__bg");
  const glow = t?.planet?.glow || "#9fc7ff";
  const base = t?.planet?.base || "#0c1220";
  // keep the backdrop dark - just a soft planet-coloured aura, not a colour flood
  bgEl.style.background = `
    radial-gradient(1100px 700px at 22% 18%, ${glow}2b 0%, transparent 55%),
    radial-gradient(1300px 900px at 82% 88%, ${base}1a 0%, transparent 60%),
    #04050b`;
}

function refreshSkillBars(){
  const bars = landing?.querySelectorAll?.(".skill__fill");
  if (!bars || !bars.length) return;
  bars.forEach(b => {
    b.style.animation = "none";
    void b.offsetHeight;
    b.style.animation = "";
  });
}

function openLanding(title, html, kind){
  ensureLanding();
  if (window.destroyArcade) window.destroyArcade();
  const panel = landing.querySelector(".landing__panel");
  const inferred = kind || (
    /Inferno|Arcade/i.test(title) ? "arcade"
    : /About/i.test(title) ? "about"
    : /Work With Me|Contact/i.test(title) ? "hire"
    : /Certif/i.test(title) ? "certs"
    : /case|HUD|Tool|Pilot|Canteen|dinner|Quote|Forge|Stor|Farm|ARPG|Will/i.test(title) ? "case"
    : "default"
  );
  panel.className = "landing__panel landing__panel--" + inferred;
  landing.querySelector("#landing-title").textContent = title;
  landing.querySelector("#landing-body").innerHTML = html;
  landing.hidden = false;
  panel.scrollTop = 0;                      // every panel opens at its top
  if (landing.querySelector("#contact-form")) bindContactForm();
  if (landing.querySelector(".skills")) refreshSkillBars();
  bindCaseGalleries(landing);
  landing.querySelectorAll("[data-case]").forEach(btn => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-case");
      const cs = CASE_BY_KEY[key];
      if (!cs) return;
      openLanding(cs.title, caseStudyHTML(cs), "case");
    });
  });
  landing.querySelectorAll("[data-open-arcade]").forEach(btn => {
    btn.addEventListener("click", () => openArcadePanel());
  });
  landing.querySelectorAll("[data-back-projects]").forEach(btn => {
    btn.addEventListener("click", () => openProjects());
  });
  // last, so the project cards (drawn here) are handled by the browser's own listener only
  bindProjectsBrowser(landing);
}

function maybeShowCompass(){
  if (reduceMotion) return;
  try { if (localStorage.getItem("rvdw-seen-compass") === "1") return; } catch (e) {}
  if (document.getElementById("orbit-compass")) return;
  const el = document.createElement("div");
  el.id = "orbit-compass";
  el.className = "orbit-compass";
  el.setAttribute("role", "status");
  el.innerHTML = `
    <p class="orbit-compass__text">Click a planet or open <strong>Menu</strong> to explore</p>
    <button type="button" class="orbit-compass__dismiss" aria-label="Dismiss">Got it</button>`;
  document.body.appendChild(el);
  const dismiss = () => {
    el.classList.add("is-leaving");
    try { localStorage.setItem("rvdw-seen-compass", "1"); } catch (e) {}
    setTimeout(() => el.remove(), 280);
  };
  el.querySelector(".orbit-compass__dismiss").addEventListener("click", dismiss);
  setTimeout(dismiss, 7000);
}

// ========================== INPUT ==========================
// Mouse move → coalesced into RAF via setting targets only
// Coords are CSS pixels relative to the UI canvas (not raw clientX/Y).
let _pendingMouse = null;
function noteInput(){ lastInputAt = performance.now(); autopilotLock = false; }
function canvasPointFromClient(clientX, clientY){
  const r = ui.getBoundingClientRect();
  const sx = (r.width > 0) ? (width / r.width) : 1;
  const sy = (r.height > 0) ? (height / r.height) : 1;
  return {
    x: (clientX - r.left) * sx,
    y: (clientY - r.top) * sy
  };
}
/** Inverse of drawUI camera transform so hit-tests match drawn planets. */
function screenToWorld(sx, sy){
  const inv = 1 / (cam.scale || 1);
  return {
    x: (sx - width / 2) * inv + width / 2 + cam.x,
    y: (sy - height / 2) * inv + height / 2 + cam.y
  };
}
document.addEventListener("mousemove", (e) => {
  _pendingMouse = canvasPointFromClient(e.clientX, e.clientY);
  noteInput();
}, { passive: true });

// Shared "fly to planet and open it" behaviour (canvas click, keyboard, quick nav)
function engageTarget(t){
  if (cam.active || cam.arriving || shipBusy()) return;
  if (typeof setNavOpen === "function") setNavOpen(false);
  if (landing && !landing.hidden) closeLanding();
  const tx = toPx(t.px, width), ty = toPx(targetPy(t), height);
  const ring = document.createElement("div");
  ring.className = "flash"; ring.style.left = tx + "px"; ring.style.top = ty + "px";
  stage.appendChild(ring); ring.addEventListener("animationend", () => ring.remove(), { once: true });
  const theme = t.warp || pickWarpTheme(true);
  const site = shipCanLand(t) ? landingSite(t) : { x: tx, y: ty };
  flyShipTo(site.x, site.y, () => { setLandingBackgroundByPlanet(t); t.action(); }, theme, { target: t });
}

ui.addEventListener("click", (e) => {
  if (cam.active || cam.arriving || shipBusy()) return;
  const p = canvasPointFromClient(e.clientX, e.clientY);
  const w = screenToWorld(p.x, p.y);
  for (const t of visibleTargets()) {
    const tx = toPx(t.px, width), ty = toPx(targetPy(t), height);
    const rr = ((t.kind === "galaxy") ? targetRadius(t) * 1.25 : targetRadius(t)) + 14;
    if (Math.hypot(w.x - tx, w.y - ty) <= rr) { engageTarget(t); return; }
  }
  noteInput();
}, { passive: true });

document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || cam.active || cam.arriving || shipBusy()) return;
  if (landing && !landing.hidden) return; // don't hijack keys while a panel is open
  if (lastHoveredIndex < 0) return;
  engageTarget(TARGETS[lastHoveredIndex]);
  noteInput();
});

// ========================== QUICK NAV ==========================
// Accessible nav mirroring the current room's planets. Responsive:
// a single-row pill bar on wide screens, a compact menu button that
// opens a vertical dropdown on phones/tablets (CSS decides which).
const quickNav = document.getElementById("quick-nav");
function setNavOpen(open){
  if (!quickNav) return;
  quickNav.classList.toggle("quick-nav--open", !!open);
  const t = quickNav.querySelector(".quick-nav__toggle");
  if (t){
    t.setAttribute("aria-expanded", open ? "true" : "false");
    t.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  }
}
function buildQuickNav(){
  if (!quickNav) return;
  const wasOpen = quickNav.classList.contains("quick-nav--open");
  quickNav.innerHTML = "";

  const bar = document.createElement("div");
  bar.className = "quick-nav__bar";

  const makeBack = (extraClass) => {
    const back = document.createElement("button");
    back.type = "button";
    back.className = "quick-nav__back " + extraClass;
    back.setAttribute("aria-label", currentRoom === 1 ? "Back to home" : currentRoom === 2 ? "Back to the solar system" : "Back to the Milky Way");
    back.title = currentRoom === 1 ? "Home" : currentRoom === 2 ? "Solar System" : "Milky Way";
    back.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.7 5.3a1 1 0 0 1 0 1.4L9.4 12l5.3 5.3a1 1 0 1 1-1.4 1.4l-6-6a1 1 0 0 1 0-1.4l6-6a1 1 0 0 1 1.4 0z"/></svg>`;
    back.addEventListener("click", () => { noteInput(); setNavOpen(false); setRoom(currentRoom - 1); });
    return back;
  };

  // Mobile: chevron beside Menu. Desktop: chevron first inside the pill (CSS swaps which shows).
  if (currentRoom > 0) bar.appendChild(makeBack("quick-nav__back--bar"));

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "quick-nav__toggle";
  toggle.setAttribute("aria-expanded", wasOpen ? "true" : "false");
  toggle.setAttribute("aria-label", "Open navigation");
  toggle.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v2H3V6zm0 5h18v2H3v-2zm0 5h18v2H3v-2z"/></svg><span>Menu</span>`;
  toggle.addEventListener("click", () => setNavOpen(!quickNav.classList.contains("quick-nav--open")));
  bar.appendChild(toggle);

  const list = document.createElement("div");
  list.className = "quick-nav__list";
  if (currentRoom > 0) list.appendChild(makeBack("quick-nav__back--inline"));
  visibleTargets().forEach(t => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "quick-nav__btn";
    b.textContent = t.label;
    b.addEventListener("click", () => { noteInput(); setNavOpen(false); engageTarget(t); });
    list.appendChild(b);
  });

  quickNav.appendChild(bar);
  quickNav.appendChild(list);
  quickNav.hidden = false;
}

// ========================== AUTOPILOT ==========================
function maybeAutopilot(){
  if (ship.moving || cam.active || cam.arriving || autopilotLock) return;
  if (performance.now() - lastInputAt < CONFIG.AUTOPILOT_IDLE_MS) return;
  const pool = visibleTargets();
  if (!pool.length) return;
  const t = pool[Math.floor(Math.random()*pool.length)];
  const tx = toPx(t.px, width), ty = toPx(targetPy(t), height);
  const ang = Math.random()*Math.PI*2, offset = t.r * (1.3 + Math.random()*0.6);
  const px = tx + Math.cos(ang)*offset, py = ty + Math.sin(ang)*offset;
  autopilotLock = true;
  const lands = shipCanLand(t);
  const site = lands ? landingSite(t) : { x: px, y: py };
  flyShipTo(site.x, site.y, () => { setLandingBackgroundByPlanet(t); if (typeof t.action === "function") t.action(); },
            t.warp || pickWarpTheme(true), { target: lands ? t : null });
}

// ========================== LOOP ==========================
// ADD: ultra-light jank detector -> toggles LOW_END & lowers star density
let _jankCount = 0, _frames = 0;
let _slowCount = 0, _gfxLowered = false, _gfxBadWindows = 0, _gfxGoodWindows = 0, _gfxRestores = 0;
function adaptQuality(dt){
  _frames++;
  if (dt > 32) _jankCount++;                 // ~ <30fps frame
  if (dt > 45) _slowCount++;                 // ~ <22fps frame: genuinely struggling
  if (_frames >= 120){                       // check every ~2s
    const ratio = _jankCount / _frames;
    if (!LOW_END && ratio > 0.2){            // many slow frames → lower quality
      LOW_END = true;
      document.documentElement.classList.add("low-end");
      STAR_STEP = 2;                         // draw every 2nd star
    } else if (LOW_END && ratio < 0.06){     // recover
      LOW_END = false;
      document.documentElement.classList.remove("low-end");
      STAR_STEP = 1;
    }

    // WebGL resolution has its own, stricter trigger. A steady 30 fps cap
    // (battery saver, iOS Low Power Mode) trips the check above on every
    // frame but is NOT a GPU problem - blurring the planets wouldn't help.
    // Only drop resolution for genuinely slow frames, with hysteresis so it
    // can't flip-flop: 2 bad windows to lower, 4 clean ones to restore, and
    // after two restores that didn't stick it stays low.
    if (window.GFX && GFX.setQuality){
      const slow = _slowCount / _frames;
      if (!_gfxLowered){
        _gfxBadWindows = slow > 0.25 ? _gfxBadWindows + 1 : 0;
        if (_gfxBadWindows >= 2){ _gfxLowered = true; _gfxGoodWindows = 0; GFX.setQuality(0.6); }
      } else if (_gfxRestores < 2){
        _gfxGoodWindows = slow < 0.03 ? _gfxGoodWindows + 1 : 0;
        if (_gfxGoodWindows >= 4){ _gfxLowered = false; _gfxBadWindows = 0; _gfxRestores++; GFX.setQuality(1); }
      }
    }
    _slowCount = 0;
    _jankCount = 0; _frames = 0;
  }
}

// ========================== FRAME PROFILER ==========================
// Pinpoints stutter: whenever a frame stalls (>50ms) the console gets a
// per-section breakdown naming the culprit. Add ?debug to the URL (or set
// localStorage rvdw-debug=1) for rolling 5s averages as well.
const PERF_DEBUG = /[?&]debug/.test(location.search) ||
  (() => { try { return localStorage.getItem("rvdw-debug") === "1"; } catch { return false; } })();
const perf = { frame: {}, sums: {}, frames: 0, lastSummary: performance.now(), lastWarn: 0 };
function perfTime(name, fn, arg){
  const t0 = performance.now();
  fn(arg);
  perf.frame[name] = performance.now() - t0;
}

let _lastTs = performance.now();
function loop(){
  const now = performance.now();
  const dt = now - _lastTs; _lastTs = now;
  frameK = Math.min(6, Math.max(0, dt) / 16.667);

  // apply coalesced mouse update here (1x per frame)
  if (_pendingMouse){
    mouseX = _pendingMouse.x; mouseY = _pendingMouse.y;
    _pendingMouse = null;
    if (!ship.moving && !ship.site) aimShipTowards(mouseX, mouseY);
  }

  // PERF: skip painting entirely while a landing panel covers the canvases
  const covered = landing && !landing.hidden;

  perf.frame = {};
  if (!covered) perfTime("stars+bg", renderStars, dt);
  perfTime("camera", updateCam, dt);
  perfTime("ship", updateShip);
  if (missionStarted && !covered) perfTime("planets+ui", drawUI);
  maybeAutopilot();

  adaptQuality(dt); // PATCH: adaptive perf

  // jank report: name the slow section instead of guessing
  // (only when the tab is focused - background/occluded tabs are throttled
  // by the browser itself, which is not jank)
  if (dt > 50 && dt < 5000 && document.hasFocus() && now - perf.lastWarn > 2000){
    perf.lastWarn = now;
    const parts = Object.entries(perf.frame).map(([k,v]) => `${k} ${v.toFixed(1)}ms`).join(" · ");
    console.warn(`[perf] long frame ${dt.toFixed(0)}ms → ${parts} (rest = ship3d/GC/browser)`);
  }
  if (PERF_DEBUG){
    for (const k in perf.frame) perf.sums[k] = (perf.sums[k] || 0) + perf.frame[k];
    perf.frames++;
    if (now - perf.lastSummary > 5000){
      const avg = Object.entries(perf.sums).map(([k,v]) => `${k} ${(v/perf.frames).toFixed(2)}ms`).join(" · ");
      console.info(`[perf] avg over ${perf.frames} frames → ${avg}`);
      perf.sums = {}; perf.frames = 0; perf.lastSummary = now;
    }
  }

  requestAnimationFrame(loop);
}
ensureLanding();
buildQuickNav();
applySoundState();
loop();

// re-render cached planet labels once the web fonts are ready
if (document.fonts?.ready) {
  document.fonts.ready.then(() => {
    ROOMS.forEach(room => room.targets.forEach(t => { t._labelSprite = null; }));
    STATION._lw = null;   // the station's name plate is sized from the text width too
  });
}

// tiny debug hook (harmless in production, useful in devtools)
window.__portfolioState = () => ({
  shipMoving: ship.moving,
  camActive: cam.active,
  camArriving: cam.arriving,
  cam: { x: cam.x, y: cam.y, scale: cam.scale, tx: cam.tx, ty: cam.ty, ts: cam.ts },
  ship: { x: ship.x, y: ship.y, scale: ship.scale, phase: ship.phase, land: ship.land,
          site: ship.site ? ship.site.name : null, next: ship.next ? ship.next.name : null },
  room: currentRoom
});

async function enterMission({ playSfx = true } = {}){
  if (missionStarted) return;
  buildPlanetTextures(TARGETS);
  if (playSfx && shootSfx) {
    try {
      await shootSfx.play();
      shootSfx.pause();
      shootSfx.currentTime = 0;
    } catch {}
  }
  startBgMusic();
  startWarp(pickWarpTheme(true));
}

startBtn?.addEventListener("click", () => enterMission({ playSfx: true }));

// Clear older auto-skip preference so revisit no longer jumps past the crawl
try { localStorage.removeItem("rvdw-entered-mission"); } catch {}

// ADD: pause heavy work when tab hidden (lower warp target & star density)
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden"){
    warpTarget = CONFIG.STARS.IDLE_SPEED;
    STAR_STEP = 3;
  } else {
    STAR_STEP = LOW_END ? 2 : 1;
  }
}, { passive: true });
