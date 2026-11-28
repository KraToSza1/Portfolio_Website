// js/ship3d.js
// Globals: window.initShip3D, window.updateShip3D, window.destroyShip3D
// The player's ship: a twin-engine interceptor built entirely from code
// (no model files). Gold + cyan on starlight-grey, matching the site palette.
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
      this.camera = new THREE.OrthographicCamera();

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
      try { this.renderer.compile(this.scene, this.camera); } catch {}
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
        emissive: 0x2f8fc4, emissiveIntensity: 0.28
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

      const FLAT = 0.72;                    // fuselage is wider than it is tall
      const alongX = (mesh) => { mesh.rotation.z = -Math.PI / 2; return mesh; };  // local +Y -> +X (nose)

      // ---------- fuselage: lathed spline profile, nose at +X ----------------
      const prof = new THREE.SplineCurve([
        new THREE.Vector2(4.6, -50),
        new THREE.Vector2(7.0, -45),
        new THREE.Vector2(9.2, -31),
        new THREE.Vector2(10.0, -13),
        new THREE.Vector2(9.7,   5),
        new THREE.Vector2(8.2,  21),
        new THREE.Vector2(5.9,  35),
        new THREE.Vector2(3.6,  47),
        new THREE.Vector2(1.7,  56),
        new THREE.Vector2(0.9,  60)
      ]).getPoints(34).map(p => new THREE.Vector2(Math.max(0.02, p.x), p.y));
      prof.unshift(new THREE.Vector2(0.02, -50));
      prof.push(new THREE.Vector2(0.02, 60.5));
      const fuselage = alongX(new THREE.Mesh(new THREE.LatheGeometry(prof, 36), hullMat));
      fuselage.scale.set(1, 1, FLAT);

      // gold nose cap + sensor spike
      const nose = alongX(new THREE.Mesh(new THREE.ConeGeometry(1.5, 8.5, 14), accentMat));
      nose.scale.set(1, 1, FLAT);
      nose.position.set(62.4, 0, 0);
      const spike = alongX(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 10, 6), darkMat));
      spike.position.set(70, 0, 0);

      // gold hull bands (flattened to hug the fuselage)
      const bands = new THREE.Group();
      bands.scale.set(1, 1, FLAT);
      [[42.5, 4.55, 0.5], [-11, 10.1, 0.6]].forEach(([x, r, tube]) => {
        const b = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 36), accentMat);
        b.rotation.y = Math.PI / 2;
        b.position.x = x;
        bands.add(b);
      });

      // glass canopy + frame
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(6, 30, 20), canopyMat);
      canopy.scale.set(2.5, 0.8, 0.74);
      canopy.position.set(20, 0, 4.5);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(6, 0.42, 8, 44), darkMat);
      frame.scale.set(2.52, 0.83, 1);
      frame.position.set(20, 0, 5.1);
      const brace = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.32, 6, 20, Math.PI), darkMat);
      brace.rotation.set(Math.PI / 2, Math.PI / 2, 0);     // an arch over the glass
      brace.scale.set(1.05, 0.98, 1);
      brace.position.set(13, 0, 4.5);

      // dorsal spine plate with three running lights
      const spine = new THREE.Mesh(new THREE.CapsuleGeometry(3.3, 33, 6, 14), panelMat);
      spine.rotation.z = Math.PI / 2;
      spine.scale.set(1, 1, 0.5);
      spine.position.set(-24, 0, 5.5);
      const spineLights = new THREE.Group();
      [-13, -22, -31].forEach(x => {
        const l = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.8, 0.5), cyanLight);
        l.position.set(x, 0, 7.25);
        spineLights.add(l);
      });

      // central thruster
      const tailNozzle = alongX(new THREE.Mesh(new THREE.CylinderGeometry(4.3, 3.3, 6, 20), darkMat));
      tailNozzle.scale.set(1, 1, FLAT);
      tailNozzle.position.set(-52.5, 0, 0);

      // ---------- one side (+Y), mirrored for the other ----------------------
      const side = new THREE.Group();

      // swept wing
      const wingShape = new THREE.Shape();
      wingShape.moveTo(10, 7);
      wingShape.lineTo(-24, 43);
      wingShape.lineTo(-35, 43);
      wingShape.lineTo(-31, 24);
      wingShape.lineTo(-42, 9);
      wingShape.closePath();
      const wing = new THREE.Mesh(new THREE.ExtrudeGeometry(wingShape, {
        depth: 2.0, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.6, bevelSegments: 2
      }), hullMat);
      wing.position.z = -1.0;

      // inset navy panel on the wing's upper skin
      const insetShape = new THREE.Shape();
      insetShape.moveTo(0, 13.5);
      insetShape.lineTo(-23, 37.5);
      insetShape.lineTo(-30.5, 37.5);
      insetShape.lineTo(-27.5, 23);
      insetShape.lineTo(-33, 14.5);
      insetShape.closePath();
      const inset = new THREE.Mesh(new THREE.ExtrudeGeometry(insetShape, { depth: 0.45, bevelEnabled: false }), panelMat);
      inset.position.z = 1.45;

      // gold leading edge
      const le = new THREE.Mesh(new THREE.BoxGeometry(47, 1.5, 1.1), accentMat);
      le.position.set(-8.0, 24.0, 1.3);
      le.rotation.z = Math.atan2(36, -34);

      // cyan light strip along the inner trailing edge
      const strip = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.9, 0.5), cyanLight);
      strip.position.set(-34.9, 15.4, 1.75);
      strip.rotation.z = Math.atan2(15, 11);

      // wing-tip pod
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(2.0, 15, 6, 14), panelMat);
      pod.rotation.z = Math.PI / 2;
      pod.position.set(-28.5, 43.6, 0.4);
      const podCap = new THREE.Mesh(new THREE.SphereGeometry(2.08, 14, 10), accentMat);
      podCap.scale.set(1.9, 1, 1);
      podCap.position.set(-20.6, 43.6, 0.4);

      // canard
      const canardShape = new THREE.Shape();
      canardShape.moveTo(40, 3.4);
      canardShape.lineTo(27, 15);
      canardShape.lineTo(22, 15);
      canardShape.lineTo(25, 3.9);
      canardShape.closePath();
      const canard = new THREE.Mesh(new THREE.ExtrudeGeometry(canardShape, {
        depth: 1.1, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 1
      }), panelMat);
      canard.position.z = -0.4;
      const canardEdge = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.9, 0.7), accentMat);
      canardEdge.position.set(33.0, 9.6, 0.75);
      canardEdge.rotation.z = Math.atan2(11.6, -13);

      // engine nacelle
      const nacelle = alongX(new THREE.Mesh(new THREE.CylinderGeometry(4.7, 5.3, 30, 24), hullMat));
      nacelle.scale.set(1, 1, 0.88);
      nacelle.position.set(-33, 13.6, 0);
      const intake = new THREE.Mesh(new THREE.SphereGeometry(4.55, 18, 12), darkMat);
      intake.scale.set(0.55, 1, 0.88);
      intake.position.set(-18, 13.6, 0);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(4.75, 0.7, 8, 26), accentMat);
      lip.rotation.y = Math.PI / 2;
      lip.scale.set(1, 1, 0.88);
      lip.position.set(-18.3, 13.6, 0);
      const nozzle = alongX(new THREE.Mesh(new THREE.CylinderGeometry(5.6, 4.3, 7.5, 24), darkMat));
      nozzle.scale.set(1, 1, 0.88);
      nozzle.position.set(-51.6, 13.6, 0);
      const nozzleRing = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.45, 6, 26), accentMat);
      nozzleRing.rotation.y = Math.PI / 2;
      nozzleRing.scale.set(1, 1, 0.88);
      nozzleRing.position.set(-48, 13.6, 0);
      const vents = new THREE.Group();
      [-26, -31, -36].forEach(x => {
        const v = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.6, 0.5), panelMat);
        v.position.set(x, 13.6, 4.35);
        vents.add(v);
      });
      const ventLight = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 0.4), cyanLight);
      ventLight.position.set(-42, 13.6, 4.5);

      // canted tail fin
      const finShape = new THREE.Shape();
      finShape.moveTo(-25, 0);
      finShape.lineTo(-41, 14);
      finShape.lineTo(-47.5, 14);
      finShape.lineTo(-45.5, 0);
      finShape.closePath();
      const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, {
        depth: 1.2, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 1
      }), panelMat);
      const finTip = new THREE.Mesh(new THREE.BoxGeometry(7.4, 1.3, 1.9), accentMat);
      finTip.position.set(-44.2, 14.2, 0.6);
      fin.add(finTip);
      fin.rotation.x = THREE.MathUtils.degToRad(52);   // lean outward so it reads from above
      fin.position.set(0, 14.5, 3.6);

      side.add(wing, inset, le, strip, pod, podCap, canard, canardEdge,
               nacelle, intake, lip, nozzle, nozzleRing, vents, ventLight, fin);
      const sideL = side.clone(true);
      sideL.scale.y = -1;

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
      this.navPort = mkNav(0xff5a4d, -34, 45.2, 1.9, 15);
      this.navStar = mkNav(0x55ff9a, -34, -45.2, 1.9, 15);
      this.navTail = mkNav(0xffffff, -47, 0, 6.2, 18);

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

      this.flame = new THREE.Group();
      const mkPlume = (y, k) => {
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
        g.position.y = y;
        return g;
      };
      this.flame.add(mkPlume(13.6, 1), mkPlume(-13.6, 1), mkPlume(0, 0.62));
      this.flame.position.set(-55.4, 0, 0);

      this.hull.add(
        fuselage, nose, spike, bands, canopy, frame, brace, spine, spineLights, tailNozzle,
        side, sideL, this.navPort, this.navStar, this.navTail, this.flame
      );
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
    }

    // x, y can be normalized (0..1) or screen pixels. angleDeg optional. scale optional.
    set(x, y, angleDeg, scale) {
      if (!this.enabled) return;

      const norm = typeof x === "number" && typeof y === "number" &&
                   x >= 0 && x <= 1 && y >= 0 && y <= 1;
      const px = norm ? (x * (this.w || window.innerWidth)) : x;
      const py = norm ? (y * (this.h || window.innerHeight)) : y;

      if (this._prev.x != null) {
        const moving = Math.hypot(px - this._prev.x, py - this._prev.y) > 0.6;
        if (this._engineManual === undefined) this.engineOn = moving;
      }
      this._prev.x = px; this._prev.y = py;

      this.ship.position.set(px, (this.h || window.innerHeight) - py, 0);   // screen y-down -> scene y-up

      if (typeof angleDeg === "number") {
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

      if (typeof scale === "number") this.ship.scale.setScalar(scale);
    }

    setEngine(on) { this.engineOn = !!on; this._engineManual = true; }

    _spawnPuff() {
      // reuse from pool when possible
      let s = this._trailPool.pop();
      if (!s) {
        // recycle the oldest if we're beyond cap
        const oldest = this.trails.shift();
        if (oldest) {
          this.trailGroup.remove(oldest.s);
          s = oldest.s; // reuse sprite & material
        } else {
          s = new THREE.Mesh(this._glowPlaneGeo, this._baseTrailMat.clone());
          s.renderOrder = 2;
        }
      }

      if (this.trails.length >= this._trailCap && this.trails[0]) {
        const oldest = this.trails.shift();
        this.trailGroup.remove(oldest.s);
        this._trailPool.push(oldest.s);
      }

      // alternate between the two nacelles so the wake reads as twin contrails
      const rot = this.ship.rotation.z;
      const dx = Math.cos(rot), dy = Math.sin(rot);
      const sc = this.ship.scale.x * this.hull.scale.x;
      const back = 60 * sc, lateral = 13.6 * sc * this._puffSide;
      this._puffSide = -this._puffSide;
      s.position.set(
        this.ship.position.x - dx * back - dy * lateral,
        this.ship.position.y - dy * back + dx * lateral,
        0
      );
      const base = (8 + Math.random() * 6) * Math.max(0.6, this.ship.scale.x);
      s.scale.set(base, base, 1);
      s.material.opacity = 0.5;
      this.trailGroup.add(s);
      this.trails.push({
        s, life: 0,
        max: 0.45 + Math.random() * 0.45,
        vx: -dx * (80 + Math.random() * 60),
        vy: -dy * (80 + Math.random() * 60)
      });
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
        const sc = p.s.scale.x * (1 + dt * 1.6);
        p.s.scale.set(sc, sc, 1);
        p.s.material.opacity = 0.42 * (1 - t) * (1 - t);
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

      // idle wobble + roll into turns, around the ship's own axes
      this._turnVel *= Math.pow(0.92, f);
      const bankTarget = THREE.MathUtils.clamp(this._turnVel * 3.4, -0.62, 0.62);
      this._bank += (bankTarget - this._bank) * Math.min(1, 0.15 * f);
      this.hull.rotation.x = this._bank + Math.sin(T * 1.3) * 0.035;
      this.hull.rotation.y = Math.cos(T * 1.1) * 0.03;

      // the key light IS the sun: aim it from the ship toward the sun's spot on screen
      if (this.keyLight) {
        const sx = this.w * 0.85 - this.ship.position.x;
        const sy = this.h * 0.85 - this.ship.position.y;   // sun sits 15% from the top
        const sl = Math.hypot(sx, sy) || 1;
        this.keyLight.position.set((sx / sl) * 300, (sy / sl) * 300, 260);
      }

      // engines: eased throttle, flicker, plume stretch
      this._thrust += ((this.engineOn ? 1 : 0.32) - this._thrust) * Math.min(1, 0.12 * f);
      const th = this._thrust;
      const flick = 1 + Math.sin(T * 41) * 0.06 + Math.sin(T * 13.7) * 0.05;
      if (this.flame) {
        this.flame.scale.set((0.42 + 0.72 * th) * flick, 0.74 + 0.26 * th, 0.74 + 0.26 * th);
        const k = Math.min(1, (0.38 + 0.62 * th) * flick);
        for (const m of this._flameMats) m.opacity = m.userData.baseOpacity * k;
      }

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

      // station first, then wipe depth so the ship always flies over it
      const stationOn = !!(this._st && this.station && this.station.visible);
      if (stationOn) this._updateStation(dt, T);
      this.renderer.clear();
      if (stationOn) {
        this.renderer.render(this.stationScene, this.camera);
        this.renderer.clearDepth();
      }
      this.renderer.render(this.scene, this.camera);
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

  // args: { x, y, angleDeg, engineOn, scale } - x/y may be normalized (0..1)
  window.updateShip3D = function (args) {
    if (!instance || !instance.enabled || !args) return;
    instance.set(args.x, args.y, args.angleDeg, args.scale);
    if (typeof args.engineOn === "boolean") instance.setEngine(args.engineOn);
  };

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
