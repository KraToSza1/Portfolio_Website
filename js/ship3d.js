// js/ship3d.js
// Globals: window.initShip3D, window.updateShip3D, window.ship3DReady,
//          window.updateStation3D, window.destroyShip3D
// The player's ship: a small survey ship built entirely from code (no model
// files). Rounded hull, two engine pods, solar wings and fold-out landing
// legs, in gold + cyan on starlight-grey to match the site palette.
//
// Coordinates: main.js talks in SCREEN pixels (origin top-left, +y down,
// heading in degrees clockwise). The scene itself is a normal right-handed
// pixel space (+y UP) - set() converts. Keeping the projection un-flipped
// means triangle winding, normals, lighting and reflections all behave.

(function () {
  "use strict";

  // ---- tiny helpers ---------------------------------------------------------
  // soft radial glow - engine bloom, nav-light halos and the trail puffs
  function radialGlowTexture(size = 128) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(size/2, size/2, size*0.04, size/2, size/2, size/2);
    grd.addColorStop(0,    "rgba(255,255,255,1)");
    grd.addColorStop(0.22, "rgba(255,255,255,0.55)");
    grd.addColorStop(0.55, "rgba(255,255,255,0.14)");
    grd.addColorStop(1,    "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // exhaust plume: opaque-hot at the nozzle, fading to nothing at the tip.
  // Mapped along a cone's length (v = 0 at the base, 1 at the tip).
  function plumeTexture() {
    const c = document.createElement("canvas");
    c.width = 4; c.height = 128;
    const g = c.getContext("2d");
    const grd = g.createLinearGradient(0, 128, 0, 0);   // canvas bottom = cone base
    grd.addColorStop(0,    "rgba(255,255,255,1)");
    grd.addColorStop(0.18, "rgba(255,255,255,0.85)");
    grd.addColorStop(0.55, "rgba(255,255,255,0.32)");
    grd.addColorStop(1,    "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 4, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // A tiny painted "sky" for the hull to reflect: deep navy, a soft blue
  // dome overhead, a warm sun, cyan and violet nebula light. Equirectangular;
  // the camera looks straight down, so "overhead" (+Z) sits at u = 0.75.
  function environmentCanvas() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#060a16";
    g.fillRect(0, 0, 256, 128);
    const blob = (x, y, r, stops) => {
      for (const dx of [-256, 0, 256]) {          // wrap horizontally
        const grd = g.createRadialGradient(x + dx, y, 0, x + dx, y, r);
        stops.forEach(s => grd.addColorStop(s[0], s[1]));
        g.fillStyle = grd;
        g.fillRect(x + dx - r, y - r, r * 2, r * 2);
      }
    };
    blob(192, 64, 104, [[0, "rgba(150,176,232,0.95)"], [0.45, "rgba(62,84,150,0.55)"], [1, "rgba(10,16,36,0)"]]);
    blob(170, 44, 22,  [[0, "rgba(255,250,232,1)"], [0.3, "rgba(255,220,150,0.95)"], [1, "rgba(255,170,80,0)"]]);
    blob(228, 86, 36,  [[0, "rgba(130,230,255,0.9)"], [1, "rgba(60,150,255,0)"]]);
    blob(150, 102, 32, [[0, "rgba(176,120,255,0.7)"], [1, "rgba(110,70,220,0)"]]);
    blob(64, 64, 60,   [[0, "rgba(40,54,104,0.6)"], [1, "rgba(10,16,36,0)"]]);   // faint glow from below
    return c;
  }

  // the ship's shadow on a planet: an even dark patch with a soft edge
  function shadowTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0,    "rgba(255,255,255,0.92)");
    grd.addColorStop(0.5,  "rgba(255,255,255,0.8)");
    grd.addColorStop(0.78, "rgba(255,255,255,0.28)");
    grd.addColorStop(1,    "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // small deterministic RNG so the station's lit windows are the same every visit
  function seeded(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // solar array skin: rows of deep-blue cells with thin bus lines
  function solarTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 96;
    const g = c.getContext("2d");
    g.fillStyle = "#060d20";
    g.fillRect(0, 0, 256, 96);
    const cols = 8, rows = 3, gap = 3;
    const cw = (256 - gap * (cols + 1)) / cols, ch = (96 - gap * (rows + 1)) / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const px = gap + x * (cw + gap), py = gap + y * (ch + gap);
        const grd = g.createLinearGradient(px, py, px + cw, py + ch);
        grd.addColorStop(0, "#1d4f9e");
        grd.addColorStop(0.5, "#123a7c");
        grd.addColorStop(1, "#0b2658");
        g.fillStyle = grd;
        g.fillRect(px, py, cw, ch);
        g.fillStyle = "rgba(150,200,255,0.22)";
        g.fillRect(px, py + ch / 2 - 0.5, cw, 1);
        g.fillRect(px + cw / 2 - 0.5, py, 1, ch);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  class Ship3D {
    constructor(canvasOrId) {
      const el = typeof canvasOrId === "string" ? document.getElementById(canvasOrId) : canvasOrId;
      if (!el) throw new Error("Ship3D: canvas not found");

      this.hostCanvas = el;
      this.canvas = el;
      this.enabled = false;

      // state
      this.w = 0; this.h = 0;
      this._raf = null;
      this._time = 0;
      this._lastTs = performance.now();
      this._prev = { x: null, y: null };
      this._lastHeading = null;
      this._turnVel = 0;
      this._bank = 0;
      this._thrust = 0.35;
      this._spawnTimer = 0;
      this._puffSide = 1;
      this.engineOn = true;
      this._engineManual = undefined;
      this._paused = false;

      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

      // Wait for Three.js to load if not available yet
      if (!window.THREE) {
        // Check every 100ms for up to 10 seconds (100 attempts)
        let attempts = 0;
        const maxAttempts = 100;
        const checkThree = setInterval(() => {
          attempts++;
          if (window.THREE) {
            clearInterval(checkThree);
            try {
              this._initializeRenderer();
            } catch (e) {
              console.warn("[Ship3D] Init failed after Three.js load:", e);
            }
            return;
          }
          if (attempts >= maxAttempts) {
            clearInterval(checkThree);
            console.error("[Ship3D] Three.js not loaded after 10 seconds. Ship will not render.");
            return;
          }
        }, 100);
        return;
      }

      if (reduce) return;

      this._initializeRenderer();
    }

    _initializeRenderer() {
      if (!window.THREE) {
        console.warn("[Ship3D] Three.js not available");
        return;
      }

      // ---- renderer (robust if canvas already has a 2D ctx) -----------------
      const makeRendererOn = (canvas) => {
        // Prefer WebGL2; fall back to WebGL1 for older devices.
        const opts = {
          alpha: true,
          antialias: true,
          premultipliedAlpha: false,
          preserveDrawingBuffer: false,
          powerPreference: "high-performance",
          failIfMajorPerformanceCaveat: false
        };

        const ctx2 = canvas.getContext("webgl2", opts);
        if (ctx2) {
          return new THREE.WebGLRenderer({
            canvas, context: ctx2, antialias: true, alpha: true, premultipliedAlpha: false
          });
        }

        const ctx1 = canvas.getContext("webgl", opts)
          || canvas.getContext("experimental-webgl", opts)
          || canvas.getContext("webgl")
          || canvas.getContext("experimental-webgl");

        if (!ctx1) throw new Error("Ship3D: WebGL not available");
        return new THREE.WebGLRenderer({
          canvas, context: ctx1, antialias: true, alpha: true, premultipliedAlpha: false
        });
      };

      let renderer = null;
      try {
        renderer = makeRendererOn(this.canvas);
        if (renderer) renderer.getContext();
      } catch (e) {
        // try a sibling overlay canvas if the provided one is "busy"
        try {
          const alt = document.createElement("canvas");
          alt.className = this.hostCanvas.className || "ship3d-canvas";
          Object.assign(alt.style, {
            position: "absolute", inset: "0", width: "100%", height: "100%",
            display: "block", pointerEvents: "none", background: "transparent",
            zIndex: (this.hostCanvas.style.zIndex || "1")
          });
          this.hostCanvas.parentNode.insertBefore(alt, this.hostCanvas);
          this.canvas = alt;
          renderer = makeRendererOn(this.canvas);
        } catch (e2) {
          console.warn("[Ship3D] WebGL init failed:", e2);
          this.enabled = false;
          return; // give up gracefully
        }
      }

      if (!renderer) {
        this.enabled = false;
        return;
      }

      this.renderer = renderer;

      // filmic tone mapping: bright reflections roll off instead of clipping
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.15;
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setClearAlpha(0);
      this.renderer.autoClear = false;   // station scene first, then the ship on top

      // DPI / device pixel ratio helpers
      this._setPixelRatio = () => {
        const pr = Math.max(1, Math.min(2, window.devicePixelRatio || 1)); // clamp DPR for perf
        this.renderer.setPixelRatio(pr);
      };
      this._setPixelRatio();

      // ---- scene / camera (pixel ortho, +y up) ------------------------------
      this.scene = new THREE.Scene();
      this.camera = new THREE.OrthographicCamera();      // screen space (the station)
      this.worldCam = new THREE.OrthographicCamera();    // follows main.js's view (the ship)
      this._view = { x: 0, y: 0, s: 1 };

      // Use visualViewport (iOS address bar aware)
      this._sizeFromVV = () => {
        const vv = window.visualViewport;
        return {
          w: Math.floor(vv?.width || window.innerWidth),
          h: Math.floor(vv?.height || window.innerHeight)
        };
      };

      this._onResize = () => this.resize();
      addEventListener("resize", this._onResize, { passive: true });
      if (window.visualViewport) {
        this._onVV = () => this.resize();
        window.visualViewport.addEventListener("resize", this._onVV, { passive: true });
      }
      this.resize();

      // listen for DPI changes even without a resize
      try {
        this._onDppx = () => this._setPixelRatio();
        this._dppxMQ = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
        this._dppxMQ.addEventListener?.("change", this._onDppx);
      } catch {}

      // ---- something for the metal to reflect -------------------------------
      this._buildEnvironment();

      // ---- build the ship ---------------------------------------------------
      this._buildShip();

      // ---- the RVDW station (own scene, drawn underneath the ship) ----------
      this._q = new THREE.Quaternion();
      this._v = new THREE.Vector3();
      try { this._buildStation(); } catch (e) { console.warn("[Ship3D] station build failed:", e); this.station = null; this._st = null; }

      // ---- trail puffs w/ material pool -------------------------------------
      this.trailGroup = new THREE.Group();
      this.scene.add(this.trailGroup);
      this.trails = [];
      this._trailCap = 72;

      // pool of glow planes w/ individual materials so opacity can vary independently
      this._trailPool = [];
      const baseTrailMat = new THREE.MeshBasicMaterial({
        map: this._glowTex, color: 0x8ad8ff,
        transparent: true, opacity: 0.5, depthWrite: false,
        side: THREE.DoubleSide, toneMapped: false
      });
      this._baseTrailMat = baseTrailMat;
      for (let i = 0; i < this._trailCap; i++) {
        const s = new THREE.Mesh(this._glowPlaneGeo, baseTrailMat.clone());
        s.renderOrder = 2;
        this._trailPool.push(s);
      }

      // ---- lights -----------------------------------------------------------
      // key = the sun (re-aimed every frame from the ship toward the sun's
      // spot on screen), cyan fill from the nebula side, violet kicker behind
      this.scene.add(new THREE.AmbientLight(0xbfcbee, 0.35));
      this.keyLight = new THREE.DirectionalLight(0xfff0d8, 2.6);
      this.keyLight.position.set(240, 180, 300);
      this.scene.add(this.keyLight);
      const fill = new THREE.DirectionalLight(0x8ad8ff, 0.8);
      fill.position.set(-220, -140, 160);
      this.scene.add(fill);
      const kicker = new THREE.DirectionalLight(0xb694ff, 0.55);
      kicker.position.set(-60, 220, 60);
      this.scene.add(kicker);

      // context loss / restore
      this.canvas.addEventListener("webglcontextlost", (e) => e.preventDefault(), false);
      this.canvas.addEventListener("webglcontextrestored", () => {
        this._setPixelRatio();
        this.resize();
        this._buildEnvironment();
        try { this.renderer.compile(this.scene, this.camera); } catch {}
      }, false);

      // pause on hidden tab (saves battery)
      this._onVis = () => {
        this._paused = document.visibilityState === "hidden";
        if (!this._paused && !this._raf) this.loop();
      };
      document.addEventListener("visibilitychange", this._onVis, { passive: true });

      // small warm-up compile to avoid first-flight hitch
      try { this.renderer.compile(this.scene, this.worldCam); } catch {}
      try { if (this.stationScene) this.renderer.compile(this.stationScene, this.camera); } catch {}

      this.enabled = true;
      this.loop();
    }

    _buildEnvironment() {
      try {
        const tex = new THREE.CanvasTexture(environmentCanvas());
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        const rt = pmrem.fromEquirectangular(tex);
        if (this._envRT) this._envRT.dispose();
        this._envRT = rt;
        this.scene.environment = rt.texture;
        if (this.stationScene) this.stationScene.environment = rt.texture;
        tex.dispose();
        pmrem.dispose();
      } catch (e) {
        // no reflections on this device - the lights still carry the model
        this.scene.environment = null;
      }
    }

    _buildShip() {
      const PALETTE = {
        hull:   0xe3e9f6,  // starlight grey
        panel:  0x1a2340,  // deep navy
        accent: 0xffd35a,  // gold
        glow:   0x8ad8ff,  // signal cyan
      };

      const hullMat = new THREE.MeshStandardMaterial({
        color: PALETTE.hull, metalness: 0.82, roughness: 0.30, envMapIntensity: 1.15
      });
      const panelMat = new THREE.MeshStandardMaterial({
        color: PALETTE.panel, metalness: 0.65, roughness: 0.42, envMapIntensity: 0.9
      });
      const darkMat = new THREE.MeshStandardMaterial({
        color: 0x0b0e17, metalness: 0.85, roughness: 0.38, envMapIntensity: 0.8
      });
      const accentMat = new THREE.MeshStandardMaterial({
        color: PALETTE.accent, metalness: 1.0, roughness: 0.24, envMapIntensity: 1.3,
        emissive: PALETTE.accent, emissiveIntensity: 0.12
      });
      const canopyMat = new THREE.MeshPhysicalMaterial({
        color: 0x07121f, metalness: 0.1, roughness: 0.05,
        clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 2.2,
        emissive: 0x2f8fc4, emissiveIntensity: 0.34
      });
      const solarMat = new THREE.MeshStandardMaterial({
        map: solarTexture(), metalness: 0.55, roughness: 0.3, envMapIntensity: 1.2,
        emissive: 0x0b2c6a, emissiveIntensity: 0.35
      });
      const lightMat = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
      const cyanLight = lightMat(0xa8ecff);

      this._glowTex = radialGlowTexture();
      this._plumeTex = plumeTexture();
      this._glowPlaneGeo = new THREE.PlaneGeometry(1, 1);
      const glowMat = (color, opacity) => new THREE.MeshBasicMaterial({
        map: this._glowTex, color, transparent: true, opacity,
        depthWrite: false, side: THREE.DoubleSide, toneMapped: false
      });
      // shared with the station so both read as the same fleet
      this.M = { hullMat, panelMat, darkMat, accentMat, cyanLight, lightMat, glowMat };

      // outer group: position / heading / scale (driven by main.js)
      // inner group: roll + idle wobble around the ship's OWN axes
      this.ship = new THREE.Group();
      this.hull = new THREE.Group();
      this.hull.scale.setScalar(0.88);
      this.ship.add(this.hull);

      const V2 = (x, y) => new THREE.Vector2(x, y);
      const alongX = (mesh) => { mesh.rotation.z = -Math.PI / 2; return mesh; };    // local +Y -> +X (nose)
      const faceUp = (mesh) => { mesh.rotation.x = Math.PI / 2; return mesh; };     // cylinder axis -> +Z (toward the camera)
      // a hoop around something that runs nose to tail, squashed to match its section
      const hoop = (r, tube, x, y, flat, mat) => {
        const g = new THREE.Group();
        const t = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 32), mat);
        t.rotation.y = Math.PI / 2;
        g.add(t);
        g.scale.set(1, 1, flat);
        g.position.set(x, y, 0);
        return g;
      };
      const roundedRect = (x0, y0, x1, y1, r) => {
        const s = new THREE.Shape();
        s.moveTo(x0 + r, y0);
        s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
        s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
        s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r);
        s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
        return s;
      };

      // ---------- main hull: a rounded lifting body with a blunt nose at +X ---
      const HULL_FLAT = 0.52;               // much wider than it is tall
      const prof = new THREE.SplineCurve([
        V2(12.5, -46), V2(16.4, -41), V2(19.2, -28), V2(20.0, -10), V2(19.4, 8),
        V2(17.2, 24), V2(13.4, 36), V2(8.6, 44.5), V2(4.2, 49), V2(1.2, 51)
      ]).getPoints(40).map(p => V2(Math.max(0.02, p.x), p.y));
      prof.unshift(V2(0.02, -46));
      prof.push(V2(0.02, 51.4));
      const body = alongX(new THREE.Mesh(new THREE.LatheGeometry(prof, 40), hullMat));
      body.scale.set(1, 1, HULL_FLAT);

      // gold hull bands
      const bandFore = hoop(17.75, 0.55, 22, 0, HULL_FLAT, accentMat);
      const bandAft = hoop(17.7, 0.6, -37, 0, HULL_FLAT, accentMat);

      // raised deck house down the spine
      const deck = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRect(-34, -8.5, 17, 8.5, 6.5), {
        depth: 2.0, bevelEnabled: true, bevelThickness: 0.9, bevelSize: 0.9, bevelSegments: 2, curveSegments: 10
      }), panelMat);
      deck.position.z = 8.1;

      // reactor hatch: gold ring, glowing core, and a sensor bar that sweeps round
      const hatchRing = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.85, 8, 36), accentMat);
      hatchRing.position.set(-13, 0, 11.2);
      const hatch = faceUp(new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 0.7, 28), darkMat));
      hatch.position.set(-13, 0, 11.1);
      const core = new THREE.Mesh(new THREE.SphereGeometry(2.7, 16, 10), cyanLight);
      core.scale.z = 0.55;
      core.position.set(-13, 0, 11.6);
      this.coreGlow = new THREE.Mesh(this._glowPlaneGeo, glowMat(PALETTE.glow, 0.7));
      this.coreGlow.scale.set(18, 18, 1);
      this.coreGlow.position.set(-13, 0, 13.6);
      this.coreGlow.renderOrder = 3;
      this.radar = new THREE.Group();
      this.radar.position.set(-13, 0, 12.4);
      this.radar.add(new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.0, 0.5), accentMat));

      // running lights ahead of the hatch, comms dish behind it
      const deckLights = new THREE.Group();
      [0, 6, 12].forEach(x => {
        const l = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.8, 0.5), cyanLight);
        l.position.set(x, 0, 11.25);
        deckLights.add(l);
      });
      const dish = faceUp(new THREE.Mesh(new THREE.CylinderGeometry(3.7, 2.5, 1.3, 20), hullMat));
      dish.position.set(-27, 0, 11.6);
      const dishPin = new THREE.Mesh(new THREE.SphereGeometry(1.0, 10, 8), accentMat);
      dishPin.position.set(-27, 0, 12.6);

      // bridge: a wide wraparound window across the nose, not a fighter bubble
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(6, 32, 20), canopyMat);
      canopy.scale.set(1.3, 2.05, 0.72);
      canopy.position.set(31, 0, 5.6);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(6, 0.46, 8, 48), darkMat);
      frame.scale.set(1.22, 1.92, 1);
      frame.position.set(31, 0, 7.0);
      const mullion = (y) => {
        const a = new THREE.Mesh(new THREE.TorusGeometry(7.35, 0.34, 6, 22, Math.PI), darkMat);
        a.rotation.x = Math.PI / 2;           // an arch running fore and aft over the glass
        a.scale.set(1, 0.555, 1);
        a.position.set(31, y, 5.6);
        return a;
      };

      // stern: engine block and the main drive
      const sternBlock = new THREE.Mesh(new THREE.BoxGeometry(7, 22, 8.5), darkMat);
      sternBlock.position.set(-47.5, 0, 0);
      const mainNozzle = alongX(new THREE.Mesh(new THREE.CylinderGeometry(6.4, 4.9, 7, 24), darkMat));
      mainNozzle.scale.set(1, 1, 0.85);
      mainNozzle.position.set(-53, 0, 0);
      const mainRing = hoop(6.3, 0.5, -50.5, 0, 0.85, accentMat);

      // ---------- one side (+Y), mirrored for the other ----------------------
      const side = new THREE.Group();
      const POD_Y = 30, POD_FLAT = 0.9;

      // pylon out to the engine pod
      const pylonShape = new THREE.Shape();
      pylonShape.moveTo(-13, 14);
      pylonShape.lineTo(-19, 27);
      pylonShape.lineTo(-38, 27);
      pylonShape.lineTo(-41, 14);
      pylonShape.closePath();
      const pylon = new THREE.Mesh(new THREE.ExtrudeGeometry(pylonShape, {
        depth: 2.6, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.5, bevelSegments: 1
      }), panelMat);
      pylon.position.z = -1.3;
      const pylonStrip = new THREE.Mesh(new THREE.BoxGeometry(15, 1.2, 0.6), accentMat);
      pylonStrip.position.set(-28.5, 21.7, 2.0);

      // engine pod
      const pod = alongX(new THREE.Mesh(new THREE.CylinderGeometry(6.3, 6.9, 28, 26), hullMat));
      pod.scale.set(1, 1, POD_FLAT);
      pod.position.set(-28, POD_Y, 0);
      const podNose = new THREE.Mesh(new THREE.SphereGeometry(6.3, 20, 14), hullMat);
      podNose.scale.set(1.3, 1, POD_FLAT);
      podNose.position.set(-14, POD_Y, 0);
      const podBand = hoop(6.5, 0.6, -15.5, POD_Y, POD_FLAT, accentMat);
      const podNozzle = alongX(new THREE.Mesh(new THREE.CylinderGeometry(7.2, 5.5, 6.5, 26), darkMat));
      podNozzle.scale.set(1, 1, POD_FLAT);
      podNozzle.position.set(-45, POD_Y, 0);
      const podGlowRing = hoop(5.3, 0.75, -48.4, POD_Y, POD_FLAT, cyanLight);
      const podStrip = new THREE.Mesh(new THREE.BoxGeometry(12, 0.9, 0.5), cyanLight);
      podStrip.position.set(-29, POD_Y, 6.2);
      const podVents = new THREE.Group();
      [-20.5, -37.5].forEach(x => {
        const v = new THREE.Mesh(new THREE.BoxGeometry(3, 5.2, 0.5), panelMat);
        v.position.set(x, POD_Y, 5.85);
        podVents.add(v);
      });

      // solar wing: tilts up out of the way when the ship comes in to land
      const fin = new THREE.Group();
      fin.name = "fin";
      fin.position.set(10, 17.5, 2.2);
      const finStrut = new THREE.Mesh(new THREE.BoxGeometry(5, 6, 1.6), darkMat);
      finStrut.position.set(0, 2.5, 0);
      const finPanel = new THREE.Mesh(new THREE.BoxGeometry(22, 14.5, 0.9), solarMat);
      finPanel.position.set(0, 12, 0);
      const finOuter = new THREE.Mesh(new THREE.BoxGeometry(22.8, 0.9, 1.3), accentMat);
      finOuter.position.set(0, 19.5, 0);
      const finInner = new THREE.Mesh(new THREE.BoxGeometry(22.8, 0.9, 1.3), accentMat);
      finInner.position.set(0, 4.6, 0);
      const finEndA = new THREE.Mesh(new THREE.BoxGeometry(0.9, 15.8, 1.3), accentMat);
      finEndA.position.set(11.4, 12, 0);
      const finEndB = new THREE.Mesh(new THREE.BoxGeometry(0.9, 15.8, 1.3), accentMat);
      finEndB.position.set(-11.4, 12, 0);
      fin.add(finStrut, finPanel, finOuter, finInner, finEndA, finEndB);
      fin.rotation.z = -0.1;                  // swept back a touch

      // landing leg: built pointing along +X, then swung out to its angle.
      // Hidden and drawn in until the ship starts its descent.
      const mkLeg = (x, y, deg, len) => {
        const leg = new THREE.Group();
        leg.name = "leg";
        const strut = new THREE.Mesh(new THREE.BoxGeometry(len, 1.8, 1.8), darkMat);
        strut.position.set(len / 2, 0, 0);
        const brace = new THREE.Mesh(new THREE.BoxGeometry(len * 0.55, 1.1, 1.1), hullMat);
        brace.position.set(len * 0.36, 0, 1.3);
        const pad = faceUp(new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.9, 1.2, 16), accentMat));
        pad.position.set(len, 0, -0.6);
        const padCap = faceUp(new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 1.5, 12), darkMat));
        padCap.position.set(len, 0, -0.5);
        leg.add(strut, brace, pad, padCap);
        leg.position.set(x, y, -3.2);
        leg.rotation.z = THREE.MathUtils.degToRad(deg);
        leg.visible = false;
        return leg;
      };
      const legFore = mkLeg(24, 11, 38, 17);
      const legAft = mkLeg(-33, POD_Y, 128, 16);

      // landing light under the nose
      this._landLightMat = glowMat(0xffffff, 0);
      const landLight = new THREE.Group();
      landLight.add(new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), lightMat(0xffffff)));
      const landHalo = new THREE.Mesh(this._glowPlaneGeo, this._landLightMat);
      landHalo.scale.set(15, 15, 1);
      landHalo.position.z = 1.6;
      landHalo.renderOrder = 3;
      landLight.add(landHalo);
      landLight.position.set(41, 8.4, 3.7);

      side.add(pylon, pylonStrip, pod, podNose, podBand, podNozzle, podGlowRing, podStrip, podVents,
               fin, legFore, legAft, landLight);
      const sideL = side.clone(true);
      sideL.scale.y = -1;

      this._fins = [];
      this._legs = [];
      [side, sideL].forEach(g => g.traverse(o => {
        if (o.name === "fin") this._fins.push(o);
        else if (o.name === "leg") this._legs.push(o);
      }));

      // ---------- navigation lights (blink in loop) --------------------------
      // port (left, +Y in the scene) red · starboard green · white tail strobe
      const mkNav = (color, x, y, z, glowSize) => {
        const g = new THREE.Group();
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.25, 10, 8), lightMat(color));
        const halo = new THREE.Mesh(this._glowPlaneGeo, glowMat(color, 0.9));
        halo.scale.set(glowSize, glowSize, 1);
        halo.position.z = 1.6;
        halo.renderOrder = 3;
        g.add(bulb, halo);
        g.position.set(x, y, z);
        g.userData.halo = halo;
        return g;
      };
      this.navPort = mkNav(0xff5a4d, -27, 37.4, 1.6, 15);
      this.navStar = mkNav(0x55ff9a, -27, -37.4, 1.6, 15);
      this.navTail = mkNav(0xffffff, -44, 0, 7.4, 18);

      // ---------- engines: plumes + bloom ------------------------------------
      // NOTE: normal blending - additive doesn't composite reliably on a
      // transparent canvas (alpha stays ~0 and the flame disappears)
      this._flameMats = [];
      const plumeMat = (color, opacity) => {
        const m = new THREE.MeshBasicMaterial({
          map: this._plumeTex, color, transparent: true, opacity,
          depthWrite: false, side: THREE.DoubleSide, toneMapped: false
        });
        m.userData.baseOpacity = opacity;
        this._flameMats.push(m);
        return m;
      };
      const outerMat = plumeMat(0x7fd0ff, 0.62);
      const innerMat = plumeMat(0xf2fdff, 0.95);
      const bloomMat = glowMat(PALETTE.glow, 0.85);
      bloomMat.userData.baseOpacity = 0.85;
      this._flameMats.push(bloomMat);

      // each plume scales from its own nozzle, so they can sit at different stations
      this._plumes = [];
      this.flame = new THREE.Group();
      const mkPlume = (x, y, k) => {
        const g = new THREE.Group();
        const outer = new THREE.Mesh(new THREE.ConeGeometry(4.4 * k, 30 * k, 16, 1, true), outerMat);
        outer.rotation.z = Math.PI / 2;            // cone tip trails behind (-X)
        outer.position.x = -15 * k;
        const inner = new THREE.Mesh(new THREE.ConeGeometry(2.1 * k, 17 * k, 12, 1, true), innerMat);
        inner.rotation.z = Math.PI / 2;
        inner.position.x = -8.5 * k;
        const bloom = new THREE.Mesh(this._glowPlaneGeo, bloomMat);
        bloom.scale.set(30 * k, 30 * k, 1);
        bloom.position.set(-3 * k, 0, 4.5);
        bloom.renderOrder = 3;
        g.add(outer, inner, bloom);
        g.position.set(x, y, 0);
        this._plumes.push(g);
        return g;
      };
      this.flame.add(mkPlume(-48.6, POD_Y, 0.92), mkPlume(-48.6, -POD_Y, 0.92), mkPlume(-56.6, 0, 1.15));

      this.hull.add(
        body, bandFore, bandAft, deck, hatchRing, hatch, core, this.coreGlow, this.radar,
        deckLights, dish, dishPin, canopy, frame, mullion(4.2), mullion(-4.2),
        sternBlock, mainNozzle, mainRing,
        side, sideL, this.navPort, this.navStar, this.navTail, this.flame
      );

      // ---------- landing: thruster wash under the hull, shadow on the ground -
      // Seen from above, downward thrust shows as light spilling out round the ship.
      this._vtolMat = glowMat(0xc8f2ff, 0);
      this.vtolGlow = new THREE.Mesh(this._glowPlaneGeo, this._vtolMat);
      this.vtolGlow.scale.set(230, 180, 1);
      this.vtolGlow.position.set(-2, 0, -16);
      this.vtolGlow.renderOrder = 1;
      this.ship.add(this.vtolGlow);

      this.shadow = new THREE.Mesh(this._glowPlaneGeo, new THREE.MeshBasicMaterial({
        map: shadowTexture(), color: 0x000000, transparent: true, opacity: 0,
        depthWrite: false, side: THREE.DoubleSide, toneMapped: false
      }));
      this.shadow.position.z = -60;
      this.shadow.renderOrder = 0;
      this.shadow.visible = false;
      this.scene.add(this.shadow);

      this._land = 0;                 // 0 flying .. 1 on the ground (set by main.js)
      this._landPrev = 0;
      this._vtol = 0;
      this._dustTimer = 0;
      this._dustColor = new THREE.Color(0xcfd8ea);

      this.scene.add(this.ship);
    }

    // ---- RVDW Station ------------------------------------------------------
    // A spinning ring habitat, built from code like the ship. Hierarchy:
    //   station (position + scale from main.js)
    //     roll  -> tilt -> spin        spin's local Z is the station's axis
    // The ring turns inside `spin`; the mast and solar wings sit in `tilt`
    // (they are "de-spun" so the panels keep facing the light). Glows and the
    // orbiting shuttles hang off the root and are placed by hand each frame so
    // they always face the camera.
    _buildStation() {
      const { hullMat, panelMat, darkMat, accentMat, cyanLight, lightMat, glowMat } = this.M;
      const TILT = 1.0;      // how far the ring leans back from facing the camera (rad)
      const ROLL = -0.32;    // then rolled on screen so nothing sits axis-aligned
      const RR = 58;         // habitat ring radius, px at scale 1

      this.stationScene = new THREE.Scene();
      this.stationScene.environment = this.scene.environment;

      this.station = new THREE.Group();
      this.station.visible = false;
      const roll = new THREE.Group(); roll.rotation.z = ROLL;
      const tilt = new THREE.Group(); tilt.rotation.x = -TILT;
      const spin = new THREE.Group();
      roll.add(tilt); tilt.add(spin); this.station.add(roll);
      const st = this._st = { roll, tilt, spin, TILT, ROLL };

      // --- habitat ring with gold outer trim and a dark inner seam
      spin.add(new THREE.Mesh(new THREE.TorusGeometry(RR, 5.2, 14, 96), hullMat));
      spin.add(new THREE.Mesh(new THREE.TorusGeometry(RR + 5.25, 0.75, 6, 96), accentMat));
      spin.add(new THREE.Mesh(new THREE.TorusGeometry(RR - 5.25, 0.9, 6, 96), darkMat));

      // --- eight habitat modules straddling the ring
      const rnd = seeded(4177);
      const windows = { warm: [], cool: [] };
      const pick = () => (rnd() < 0.72 ? windows.warm : windows.cool);
      const moduleMat = new THREE.MeshStandardMaterial({
        color: 0x56688f, metalness: 0.7, roughness: 0.38, envMapIntensity: 1.0
      });
      const modGeo = new THREE.BoxGeometry(17, 12.4, 12.4);
      const collarGeo = new THREE.BoxGeometry(1.2, 13.2, 13.2);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const cx = Math.cos(a) * RR, cy = Math.sin(a) * RR;
        const m = new THREE.Mesh(modGeo, i % 2 ? panelMat : moduleMat);
        m.position.set(cx, cy, 0);
        m.rotation.z = a + Math.PI / 2;                 // long side runs along the ring
        for (const e of [-8.2, 8.2]) {
          const c = new THREE.Mesh(collarGeo, accentMat);
          c.position.x = e;
          m.add(c);
        }
        spin.add(m);
        for (const o of [-5, 0, 5]) {                   // lit windows on the module roof
          if (rnd() < 0.2) continue;
          pick().push({ x: cx - Math.sin(a) * o, y: cy + Math.cos(a) * o, z: 6.45, a: a + Math.PI / 2, rim: false });
        }
      }
      // cabin windows along the ring roof, and a second row on the outer rim
      for (let i = 0; i < 80; i++) {
        const a = (i / 80) * Math.PI * 2;
        if (rnd() > 0.7) continue;                      // some cabins are dark
        pick().push({ x: Math.cos(a) * RR, y: Math.sin(a) * RR, z: 5.3, a: a + Math.PI / 2, rim: false });
      }
      for (let i = 0; i < 80; i++) {
        const a = (i / 80) * Math.PI * 2 + 0.02;
        if (rnd() > 0.6) continue;
        pick().push({ x: Math.cos(a) * (RR + 5.3), y: Math.sin(a) * (RR + 5.3), z: 1.8, a: a, rim: true });
      }
      // all windows of one colour are a single instanced draw call
      const winGeo = new THREE.BoxGeometry(2.3, 1.0, 0.5);
      const dummy = new THREE.Object3D();
      const zAxis = new THREE.Vector3(0, 0, 1);
      const qz = new THREE.Quaternion();
      const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      const mkWindows = (list, color) => {
        const mesh = new THREE.InstancedMesh(winGeo, lightMat(color), Math.max(1, list.length));
        list.forEach((w, i) => {
          dummy.position.set(w.x, w.y, w.z);
          if (w.rim) { qz.setFromAxisAngle(zAxis, w.a + Math.PI / 2); dummy.quaternion.copy(qz).multiply(qx); }
          else dummy.quaternion.setFromAxisAngle(zAxis, w.a);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        });
        mesh.count = list.length;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
        return mesh;
      };
      st.warm = mkWindows(windows.warm, 0xffdc94);
      st.cool = mkWindows(windows.cool, 0xa8ecff);
      spin.add(st.warm, st.cool);

      // --- spokes and bracing
      const spokeGeo = new THREE.CylinderGeometry(1.7, 1.7, 40, 10);
      const strutGeo = new THREE.CylinderGeometry(0.55, 0.55, 40, 6);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        const sp = new THREE.Mesh(spokeGeo, hullMat);
        sp.position.set(Math.cos(a) * 33, Math.sin(a) * 33, 0);
        sp.rotation.z = a - Math.PI / 2;
        const b = a + Math.PI / 4;
        const br = new THREE.Mesh(strutGeo, darkMat);
        br.position.set(Math.cos(b) * 33, Math.sin(b) * 33, 0);
        br.rotation.z = b - Math.PI / 2;
        spin.add(sp, br);
      }

      // --- inner service ring with running lights that circle the other way
      spin.add(new THREE.Mesh(new THREE.TorusGeometry(31, 2.1, 10, 72), darkMat));
      st.lightRing = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(31, 0.8, 6, 10, 0.36), cyanLight);
        arc.rotation.z = (i / 6) * Math.PI * 2;
        arc.position.z = 2.1;
        st.lightRing.add(arc);
      }
      spin.add(st.lightRing);

      // --- hub: reactor band, command deck with a glowing docking eye, keel
      const alongZ = (mesh) => { mesh.rotation.x = Math.PI / 2; return mesh; };   // cylinder +Y -> +Z
      const hub = alongZ(new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 20, 32), hullMat));
      const hubBand = new THREE.Mesh(new THREE.TorusGeometry(13.25, 1.0, 8, 48), cyanLight);
      const collarA = new THREE.Mesh(new THREE.TorusGeometry(13.1, 0.85, 8, 48), accentMat);
      collarA.position.z = 10;
      const collarB = collarA.clone();
      collarB.position.z = -10;
      const cap = alongZ(new THREE.Mesh(new THREE.CylinderGeometry(8.5, 13, 5.5, 32), panelMat));
      cap.position.z = 12.75;
      const deck = alongZ(new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 1.0, 32), darkMat));
      deck.position.z = 16;
      const eye = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.85, 8, 36), cyanLight);
      eye.position.z = 16.7;
      const keel = alongZ(new THREE.Mesh(new THREE.CylinderGeometry(13, 7.5, 7, 32), darkMat));
      keel.position.z = -13.5;
      spin.add(hub, hubBand, collarA, collarB, cap, deck, eye, keel);
      // three docking fins break the symmetry so the spin reads
      const finGeo = new THREE.BoxGeometry(8, 2.4, 10);
      const finLightGeo = new THREE.BoxGeometry(3, 0.9, 0.5);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        const f = new THREE.Mesh(finGeo, panelMat);
        f.position.set(Math.cos(a) * 16.5, Math.sin(a) * 16.5, 0);
        f.rotation.z = a;
        const l = new THREE.Mesh(finLightGeo, i === 0 ? lightMat(0xffb24d) : cyanLight);
        l.position.set(1.5, 0, 5.25);
        f.add(l);
        spin.add(f);
      }

      // --- beacons on the rim
      st.beacons = [];
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4;
        const b = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), lightMat(i % 2 ? 0xff5a4d : 0xffffff));
        b.position.set(Math.cos(a) * (RR + 4), Math.sin(a) * (RR + 4), 4.4);
        spin.add(b);
        st.beacons.push(b);
      }

      // --- de-spun mast with two solar wings
      const mast = alongZ(new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 41, 8), hullMat));
      mast.position.z = 36.5;
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 98, 6), darkMat);
      boom.rotation.z = Math.PI / 2;
      boom.position.z = 41;
      tilt.add(mast, boom);
      this._solarTex = solarTexture();
      const solarMat = new THREE.MeshStandardMaterial({
        map: this._solarTex, metalness: 0.75, roughness: 0.28, envMapIntensity: 1.5,
        emissive: 0x16408a, emissiveIntensity: 0.4
      });
      const wingGeo = new THREE.BoxGeometry(40, 15, 0.5);
      const frameGeo = new THREE.BoxGeometry(41.4, 16.4, 0.3);
      for (const side of [-1, 1]) {
        const wing = new THREE.Group();
        wing.add(new THREE.Mesh(wingGeo, solarMat));
        const fr = new THREE.Mesh(frameGeo, accentMat);
        fr.position.z = -0.25;
        wing.add(fr);
        wing.position.set(side * 29.5, 0, 41);
        wing.rotation.x = TILT - 0.2;                   // turned back toward the camera and the sun
        tilt.add(wing);
      }

      // --- camera-facing glows + traffic (children of the root, placed in loop)
      const mkGlow = (color, size, opacity) => {
        const m = new THREE.Mesh(this._glowPlaneGeo, glowMat(color, opacity));
        m.scale.set(size, size, 1);
        m.renderOrder = 3;
        this.station.add(m);
        return m;
      };
      st.haze = mkGlow(0x5a8cff, 330, 0.13);
      st.haze.position.z = -140;
      st.haze.renderOrder = -1;
      st.eyeGlow = mkGlow(0x8ad8ff, 40, 0.85);
      st.tipGlow = mkGlow(0xff5a4d, 18, 0.9);
      st.tip = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8), lightMat(0xff5a4d));
      this.station.add(st.tip);
      st.shuttles = [
        { r: 80, a: 0.4, sp: 0.42, col: 0xffdc94 },
        { r: 93, a: 2.6, sp: -0.30, col: 0xa8ecff },
        { r: 71, a: 4.4, sp: 0.55, col: 0xffffff }
      ].map(o => {
        o.dot = new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 6), lightMat(o.col));
        this.station.add(o.dot);
        o.glow = mkGlow(o.col, 11, 0.8);
        return o;
      });

      // --- lights: the key is the sun (aimed in setStation), plus nebula fill
      this.stationScene.add(new THREE.AmbientLight(0xbfcbee, 0.4));
      st.key = new THREE.DirectionalLight(0xfff0d8, 2.7);
      st.key.position.set(240, 180, 300);
      const fill = new THREE.DirectionalLight(0x8ad8ff, 0.9);
      fill.position.set(-220, -140, 160);
      const kicker = new THREE.DirectionalLight(0xb694ff, 0.6);
      kicker.position.set(-60, 220, 60);
      this.stationScene.add(st.key, fill, kicker, this.station);
    }

    // a: { x, y (screen px, camera already applied), scale, visible }
    // Returns true when the 3D station is handling the drawing.
    setStation(a) {
      if (!this.enabled || !this.station || !this._st) return false;
      if (!a || a.visible === false) { this.station.visible = false; return true; }
      const W = this.w || window.innerWidth, H = this.h || window.innerHeight;
      this.station.visible = true;
      this.station.position.set(a.x, H - a.y, 0);          // screen y-down -> scene y-up
      this.station.scale.setScalar(a.scale || 1);
      const sx = W * 0.85 - a.x, sy = H * 0.85 - (H - a.y);   // toward the sun (15% from the top)
      const sl = Math.hypot(sx, sy) || 1;
      this._st.key.position.set((sx / sl) * 300, (sy / sl) * 300, 250);
      return true;
    }

    _updateStation(dt, T) {
      const st = this._st;
      st.spin.rotation.z += dt * 0.11;                     // the habitat turns
      st.lightRing.rotation.z -= dt * 0.5;                 // running lights chase the other way
      st.tilt.rotation.x = -st.TILT + Math.sin(T * 0.23) * 0.05;   // slow precession
      st.roll.rotation.z = st.ROLL + Math.sin(T * 0.17) * 0.035;

      // place the camera-facing pieces along the (tilted) axis and orbit plane
      const q = st.tilt.getWorldQuaternion(this._q);
      const v = this._v;
      v.set(0, 0, 18).applyQuaternion(q);
      st.eyeGlow.position.copy(v);
      v.set(0, 0, 58.5).applyQuaternion(q);
      st.tipGlow.position.copy(v);
      st.tip.position.copy(v);
      for (const o of st.shuttles) {
        o.a += dt * o.sp;
        v.set(Math.cos(o.a) * o.r, Math.sin(o.a) * o.r, Math.sin(o.a * 2 + o.r) * 5).applyQuaternion(q);
        o.dot.position.copy(v);
        o.glow.position.copy(v);
      }

      st.eyeGlow.material.opacity = 0.6 + 0.3 * Math.sin(T * 1.7);
      const blink = (T % 1.2) < 0.12 ? 1 : 0.08;
      st.tipGlow.material.opacity = blink;
      st.tip.visible = blink > 0.5;
      for (let i = 0; i < st.beacons.length; i++) {
        const on = ((T * 0.9 + i * 0.25) % 1) < 0.18;
        st.beacons[i].scale.setScalar(on ? 1.5 : 0.7);
      }
    }

    resize() {
      if (!this.renderer) return;
      const { w, h } = this._sizeFromVV();
      this.w = w; this.h = h;
      this._setPixelRatio();
      this.renderer.setSize(w, h, false);

      // Ortho pixel space, bottom-left origin, +y up (set() converts from screen px)
      this.camera.left = 0; this.camera.right = w;
      this.camera.top = h;  this.camera.bottom = 0;
      this.camera.near = -1000; this.camera.far = 1000;
      this.camera.position.set(0, 0, 10);
      this.camera.updateProjectionMatrix();
      this._applyView();
    }

    // The ship lives in the same world space as the planets, so it is drawn
    // through main.js's camera: when the view zooms onto a planet, the ship
    // sitting on it zooms with it. (The station is handed screen pixels instead.)
    setView(cx, cy, s) {
      const v = this._view;
      if (!v || typeof cx !== "number" || typeof cy !== "number" || !(s > 0)) return;
      if (v.x === cx && v.y === cy && v.s === s) return;
      v.x = cx; v.y = cy; v.s = s;
      this._applyView();
    }
    _applyView() {
      const c = this.worldCam, v = this._view;
      if (!c || !v) return;
      const W = this.w || window.innerWidth, H = this.h || window.innerHeight;
      const hw = W / (2 * v.s), hh = H / (2 * v.s);
      const mx = W / 2 + v.x, my = H / 2 - v.y;          // screen y-down -> scene y-up
      c.left = mx - hw; c.right = mx + hw;
      c.top = my + hh;  c.bottom = my - hh;
      c.near = -1000;   c.far = 1000;
      c.position.set(0, 0, 10);
      c.updateProjectionMatrix();
    }

    // x, y can be normalized (0..1) or screen pixels. Every argument is optional.
    set(x, y, angleDeg, scale) {
      if (!this.enabled) return;

      if (typeof x === "number" && typeof y === "number" && isFinite(x) && isFinite(y)) {
        const norm = x >= 0 && x <= 1 && y >= 0 && y <= 1;
        const px = norm ? (x * (this.w || window.innerWidth)) : x;
        const py = norm ? (y * (this.h || window.innerHeight)) : y;

        if (this._prev.x != null) {
          const moving = Math.hypot(px - this._prev.x, py - this._prev.y) > 0.6;
          if (this._engineManual === undefined) this.engineOn = moving;
        }
        this._prev.x = px; this._prev.y = py;

        this.ship.position.set(px, (this.h || window.innerHeight) - py, 0);   // screen y-down -> scene y-up
      }

      if (typeof angleDeg === "number" && isFinite(angleDeg)) {
        const rad = THREE.MathUtils.degToRad(angleDeg);
        if (this._lastHeading != null) {
          let d = rad - this._lastHeading;
          while (d >  Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          this._turnVel = THREE.MathUtils.lerp(this._turnVel, d, 0.5);
        }
        this._lastHeading = rad;
        this.ship.rotation.z = -rad;                 // clockwise on screen = negative in a y-up scene
      }

      if (typeof scale === "number" && scale > 0) this.ship.scale.setScalar(scale);
    }

    setEngine(on) { this.engineOn = !!on; this._engineManual = true; }

    // v: 0 = flying, 1 = sitting on a planet. main.js runs the timing; everything
    // that follows from it (gear, wings, thruster wash, shadow, dust) happens here.
    setLanding(v, dustColor) {
      this._land = Math.min(1, Math.max(0, v));
      if (dustColor && dustColor !== this._dustKey) {
        this._dustKey = dustColor;
        try { this._dustColor.set(dustColor); } catch (e) {}
      }
    }

    // a glow sprite from the pool (recycles the oldest one when the pool is dry)
    _takePuff() {
      let s = this._trailPool.pop();
      if (!s) {
        const oldest = this.trails.shift();
        if (oldest) {
          this.trailGroup.remove(oldest.s);
          s = oldest.s;
        } else {
          s = new THREE.Mesh(this._glowPlaneGeo, this._baseTrailMat.clone());
        }
      }
      if (this.trails.length >= this._trailCap && this.trails[0]) {
        const oldest = this.trails.shift();
        this.trailGroup.remove(oldest.s);
        this._trailPool.push(oldest.s);
      }
      return s;
    }

    _spawnPuff() {
      const s = this._takePuff();

      // alternate between the two engine pods so the wake reads as twin contrails
      const rot = this.ship.rotation.z;
      const dx = Math.cos(rot), dy = Math.sin(rot);
      const sc = this.ship.scale.x * this.hull.scale.x;
      const back = 54 * sc, lateral = 30 * sc * this._puffSide;
      this._puffSide = -this._puffSide;
      s.position.set(
        this.ship.position.x - dx * back - dy * lateral,
        this.ship.position.y - dy * back + dx * lateral,
        0
      );
      const base = (8 + Math.random() * 6) * Math.max(0.3, this.ship.scale.x);
      s.scale.set(base, base, 1);
      s.material.color.setHex(0x8ad8ff);
      s.material.opacity = 0.5;
      s.renderOrder = 2;
      this.trailGroup.add(s);
      this.trails.push({
        s, life: 0,
        max: 0.45 + Math.random() * 0.45,
        vx: -dx * (80 + Math.random() * 60) * Math.max(0.35, this.ship.scale.x),
        vy: -dy * (80 + Math.random() * 60) * Math.max(0.35, this.ship.scale.x),
        o: 0.42, grow: 1.6
      });
    }

    // dust blown outward along the ground, in the colour of whatever we are landing on
    _dust(n, speed, opacity) {
      const sc = this.ship.scale.x * this.hull.scale.x;
      for (let i = 0; i < n; i++) {
        const s = this._takePuff();
        const a = Math.random() * Math.PI * 2;
        const r0 = (24 + Math.random() * 18) * sc;
        s.position.set(
          this.ship.position.x + Math.cos(a) * r0,
          this.ship.position.y + Math.sin(a) * r0 * 0.9,
          -30                                     // under the ship, over its shadow
        );
        const base = (20 + Math.random() * 18) * sc;
        s.scale.set(base, base, 1);
        s.material.color.copy(this._dustColor);
        s.material.opacity = opacity;
        s.renderOrder = 1;
        this.trailGroup.add(s);
        const v = speed * sc * (0.55 + Math.random() * 0.9);
        this.trails.push({
          s, life: 0,
          max: 0.5 + Math.random() * 0.55,
          vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.9,
          o: opacity, grow: 2.4
        });
      }
    }

    _updateTrail(dt) {
      for (let i = this.trails.length - 1; i >= 0; i--) {
        const p = this.trails[i];
        p.life += dt;
        const t = p.life / p.max;
        if (t >= 1) {
          this.trailGroup.remove(p.s);
          // return to pool instead of disposing
          this._trailPool.push(p.s);
          this.trails.splice(i, 1);
          continue;
        }
        p.s.position.x += p.vx * dt;
        p.s.position.y += p.vy * dt;
        const sc = p.s.scale.x * (1 + dt * p.grow);
        p.s.scale.set(sc, sc, 1);
        p.s.material.opacity = p.o * (1 - t) * (1 - t);
      }
    }

    loop() {
      if (!this.enabled) return;
      if (this._paused) { this._raf = null; return; } // stop scheduling while hidden

      this._raf = requestAnimationFrame(() => this.loop());

      const now = performance.now();
      const dt = Math.min(0.05, (now - this._lastTs) / 1000);
      this._lastTs = now; this._time += dt;
      const f = dt * 60;                              // frame-rate independent easing
      const T = this._time;
      const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

      // ---- landing: gear out, wings up, thrusters on, shadow closing in -----
      const L = this._land, wasL = this._landPrev;
      const gear = smooth(0.05, 0.5, L);
      const fold = smooth(0.0, 0.45, L);
      const hovering = L > 0.02 && L < 0.999;         // main.js only leaves it mid-way while it is moving
      this._vtol += ((hovering ? 1 : 0) - this._vtol) * Math.min(1, 0.22 * f);
      for (const leg of this._legs) { leg.visible = gear > 0.02; leg.scale.x = 0.25 + 0.75 * gear; }
      for (const fin of this._fins) fin.rotation.x = fold * 1.22;
      this._vtolMat.opacity = Math.min(1, this._vtol * (0.82 + 0.14 * Math.sin(T * 37)));
      this._landLightMat.opacity = 0.9 * smooth(0.05, 0.3, L);

      if (L > 0.01) {
        const alt = Math.pow(1 - L, 1.5);             // height above the ground, 1 = start of the descent
        const sc = this.ship.scale.x * this.hull.scale.x;
        const ax = this.ship.position.x - this.w * 0.85;
        const ay = this.ship.position.y - this.h * 0.85;   // the shadow falls away from the sun
        const al = Math.hypot(ax, ay) || 1;
        const off = alt * 80 * sc;
        const grow = 1 + alt * 0.3;
        this.shadow.visible = true;
        this.shadow.position.set(this.ship.position.x + (ax / al) * off, this.ship.position.y + (ay / al) * off, -60);
        this.shadow.rotation.z = this.ship.rotation.z;
        this.shadow.scale.set(196 * sc * grow, 150 * sc * grow, 1);
        this.shadow.material.opacity = 0.66 * smooth(0, 0.3, L) * (1 - 0.4 * alt);
      } else {
        this.shadow.visible = false;
      }

      if (L > wasL && L > 0.5 && L < 1) {             // thrusters start kicking up the ground
        this._dustTimer += dt;
        if (this._dustTimer > 0.05) { this._dustTimer = 0; this._dust(2, 48, 0.3); }
      }
      if (wasL < 1 && L >= 1) this._dust(18, 80, 0.5);     // touchdown
      if (wasL >= 1 && L < 1) this._dust(10, 62, 0.4);     // lift-off
      this._landPrev = L;

      // idle wobble + a gentle roll into turns, around the ship's own axes
      // (none of it once the gear is down)
      const loose = 1 - gear;
      this._turnVel *= Math.pow(0.92, f);
      const bankTarget = THREE.MathUtils.clamp(this._turnVel * 2.2, -0.34, 0.34) * loose;
      this._bank += (bankTarget - this._bank) * Math.min(1, 0.15 * f);
      this.hull.rotation.x = this._bank + Math.sin(T * 1.3) * 0.035 * loose;
      this.hull.rotation.y = Math.cos(T * 1.1) * 0.03 * loose;

      // the key light IS the sun: aim it from the ship toward the sun's spot on screen
      if (this.keyLight) {
        const sx = this.w * 0.85 - this.ship.position.x;
        const sy = this.h * 0.85 - this.ship.position.y;   // sun sits 15% from the top
        const sl = Math.hypot(sx, sy) || 1;
        this.keyLight.position.set((sx / sl) * 300, (sy / sl) * 300, 260);
      }

      // engines: eased throttle, flicker, plume stretch. The main drive idles
      // down to nothing for the descent and stays off on the ground.
      const idle = 0.32 * (1 - smooth(0, 0.3, L));
      this._thrust += ((this.engineOn ? 1 : idle) - this._thrust) * Math.min(1, 0.12 * f);
      const th = this._thrust;
      const flick = 1 + Math.sin(T * 41) * 0.06 + Math.sin(T * 13.7) * 0.05;
      const px = (0.42 + 0.72 * th) * flick, pw = 0.74 + 0.26 * th;
      for (const p of this._plumes) p.scale.set(px, pw, pw);
      const k = Math.min(1, (0.38 + 0.62 * th) * flick) * smooth(0, 0.2, th);
      for (const m of this._flameMats) m.opacity = m.userData.baseOpacity * k;

      // reactor core and its sweeping sensor bar
      this.radar.rotation.z += dt * 1.8;
      this.coreGlow.material.opacity = 0.55 + 0.25 * Math.sin(T * 2.1);

      // navigation lights
      const beat = 0.6 + 0.4 * Math.sin(T * 2.6);
      this.navPort.userData.halo.material.opacity = 0.9 * beat;
      this.navStar.userData.halo.material.opacity = 0.9 * beat;
      const ph = T % 1.6;                              // double-flash strobe
      const strobe = (ph < 0.07 || (ph > 0.2 && ph < 0.27)) ? 1 : 0.06;
      this.navTail.userData.halo.material.opacity = strobe;
      this.navTail.children[0].visible = strobe > 0.5;

      if (this.engineOn) {
        this._spawnTimer += dt;
        if (this._spawnTimer >= 0.024) { this._spawnPuff(); this._spawnTimer = 0; }
      }
      this._updateTrail(dt);

      // station first (screen space), then wipe depth so the ship always flies over it
      const stationOn = !!(this._st && this.station && this.station.visible);
      if (stationOn) this._updateStation(dt, T);
      this.renderer.clear();
      if (stationOn) {
        this.renderer.render(this.stationScene, this.camera);
        this.renderer.clearDepth();
      }
      this.renderer.render(this.scene, this.worldCam);
    }

    destroy() {
      if (this._raf) cancelAnimationFrame(this._raf);

      // remove listeners
      removeEventListener("resize", this._onResize);
      this._dppxMQ?.removeEventListener?.("change", this._onDppx);
      if (this._onVV) window.visualViewport?.removeEventListener("resize", this._onVV);
      document.removeEventListener("visibilitychange", this._onVis);

      // cleanup trails in scene
      if (this.trails) {
        for (let i = this.trails.length - 1; i >= 0; i--) {
          this.trailGroup.remove(this.trails[i].s);
        }
        this.trails.length = 0;
      }

      // dispose scene graph (avoid double-dispose with sets)
      const disposedMaterials = new Set();
      const disposedGeoms = new Set();
      const disposedMaps = new Set();

      const disposeObj = (obj) => {
        const mats = obj.isMesh || obj.isSprite
          ? (Array.isArray(obj.material) ? obj.material : [obj.material])
          : [];
        mats.forEach(m => {
          if (!m) return;
          if (m.map && !disposedMaps.has(m.map)) { m.map.dispose?.(); disposedMaps.add(m.map); }
          if (m.emissiveMap && !disposedMaps.has(m.emissiveMap)) { m.emissiveMap.dispose?.(); disposedMaps.add(m.emissiveMap); }
          if (!disposedMaterials.has(m)) { m.dispose?.(); disposedMaterials.add(m); }
        });
        if (obj.geometry && !disposedGeoms.has(obj.geometry)) { obj.geometry.dispose?.(); disposedGeoms.add(obj.geometry); }
      };
      this.scene?.traverse(disposeObj);
      this.stationScene?.traverse(disposeObj);

      // also dispose pooled trail materials/textures
      for (const s of (this._trailPool || [])) {
        try {
          if (s.material?.map && !disposedMaps.has(s.material.map)) { s.material.map.dispose?.(); disposedMaps.add(s.material.map); }
          s.material?.dispose?.();
        } catch {}
      }
      if (this._trailPool) this._trailPool.length = 0;

      try { this._envRT?.dispose(); } catch {}
      try { this.renderer?.dispose(); } catch {}

      this.enabled = false;
    }
  }

  // ---- singleton API --------------------------------------------------------
  let instance = null;

  window.initShip3D = function (canvasOrId) {
    try {
      if (instance) { instance.destroy(); instance = null; }
      instance = new Ship3D(canvasOrId);
    }
    catch (e) { console.warn("[Ship3D] init failed:", e); instance = null; }
  };

  // args: { x, y, angleDeg, scale, engineOn, view, land, dust } - all optional.
  //   x/y    position, normalized (0..1) or pixels
  //   view   main.js's camera { x, y, scale }
  //   land   0 flying .. 1 sitting on a planet
  //   dust   colour of the ground it is landing on
  window.updateShip3D = function (args) {
    if (!instance || !instance.enabled || !args) return;
    instance.set(args.x, args.y, args.angleDeg, args.scale);
    if (typeof args.engineOn === "boolean") instance.setEngine(args.engineOn);
    if (args.view) instance.setView(args.view.x, args.view.y, args.view.scale);
    if (typeof args.land === "number") instance.setLanding(args.land, args.dust);
  };

  // true once the 3D ship is actually on screen (main.js skips the landing
  // sequence when it is not, so nobody waits on an animation they cannot see)
  window.ship3DReady = function () { return !!(instance && instance.enabled); };

  // args: { x, y, scale, visible } in screen px with the camera already applied.
  // Returns true when the 3D station is active (main.js then skips its 2D one).
  window.updateStation3D = function (args) {
    if (!instance || !instance.enabled) return false;
    return instance.setStation(args);
  };

  window.destroyShip3D = function () {
    if (!instance) return;
    instance.destroy();
    instance = null;
  };
})();
