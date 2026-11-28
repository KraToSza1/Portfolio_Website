/* js/gfx.js - WebGL "worlds" layer for the orbit scene
   ----------------------------------------------------------------------------
   Draws the things a 2D canvas can't do cheaply:
     - planets as lit, rotating spheres (procedural surfaces, atmosphere,
       ring systems with planet<->ring shadows)
     - spiral-galaxy portals
     - the animated sun
     - a one-time nebula bake for the starfield background

   Contract with main.js (all optional - main.js keeps its 2D renderer and
   falls back to it whenever GFX.ok is false):
     GFX.ok                       true while this layer can draw
     GFX.resize(w, h, dpr)        match the stage size (CSS px + DPR)
     GFX.setQuality(q)            0.5..1 internal resolution scale
     GFX.bakeSky(w, h, dpr, pad)  -> <canvas> nebula + static stars (device px)
     GFX.describe(target)         -> cached look for a planet/galaxy target
     GFX.begin(frame) / GFX.sun() / GFX.planet() / GFX.galaxy()

   PERF notes
     - noise comes from ONE 256x256 texture (1 fetch per octave), so shaders
       compile fast and stay cheap on integrated/mobile GPUs
     - per-type shader variants: a planet only pays for its own surface
     - programs compile in the background (KHR_parallel_shader_compile /
       idle callbacks) while the visitor is still reading the intro
     - premultiplied alpha output - glows composite correctly over the page
   -------------------------------------------------------------------------- */
(function () {
  "use strict";

  var GFX = (window.GFX = { ok: false });

  var canvas = null, gl = null;
  var isGL2 = false, lodExt = false;
  var quadBuf = null, noiseTex = null;
  var programs = {};          // name -> { prog, uniforms, ready, dead }
  var viewW = 0, viewH = 0, viewDpr = 1, quality = 1;
  var frame = { w: 1, h: 1, cx: 0, cy: 0, cs: 1, time: 0, sunX: 0, sunY: 0, live: false };

  var TYPE = { GAS: 0, TERRA: 1, LAVA: 2, ROCK: 3, ICE: 4 };

  // ==========================================================================
  // GLSL
  // ==========================================================================
  function header(isFrag) {
    var s = "";
    if (isGL2) s += "#version 300 es\n";
    else if (isFrag && lodExt) s += "#extension GL_EXT_shader_texture_lod : enable\n";
    s += "precision highp float;\n";
    if (isGL2) {
      if (isFrag) {
        s += "#define varying in\nout vec4 fragColor;\n#define gl_FragColor fragColor\n";
        s += "#define NOISE(uv) textureLod(uNoise, uv, 0.0)\n";
      } else {
        s += "#define attribute in\n#define varying out\n";
      }
    } else if (isFrag) {
      s += lodExt
        ? "#define NOISE(uv) texture2DLodEXT(uNoise, uv, 0.0)\n"
        : "#define NOISE(uv) texture2D(uNoise, uv)\n";
    }
    return s;
  }

  // Screen-space quad: uRect = centre.xy + half-size.xy in CSS px.
  // vP is the local coordinate in "body radius" units, +y pointing DOWN
  // the screen (same handedness as the 2D canvas).
  var QUAD_VS = [
    "attribute vec2 aPos;",
    "uniform vec4 uRect;",
    "uniform vec2 uView;",
    "uniform float uExtent;",
    "varying vec2 vP;",
    "void main(){",
    "  vP = aPos * uExtent;",
    "  vec2 px = uRect.xy + aPos * uRect.zw;",
    "  gl_Position = vec4(px.x / uView.x * 2.0 - 1.0, 1.0 - px.y / uView.y * 2.0, 0.0, 1.0);",
    "}"
  ].join("\n");

  var FULL_VS = [
    "attribute vec2 aPos;",
    "varying vec2 vUv;",
    "void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }"
  ].join("\n");

  var COMMON_FS = [
    "uniform sampler2D uNoise;",
    "vec2 rot2(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(c*v.x - s*v.y, s*v.x + c*v.y); }",
    // 3D value noise from a 2D texture (G channel = R shifted by (37,17))
    "float n3(vec3 x){",
    "  vec3 p = floor(x); vec3 f = fract(x);",
    "  f = f*f*(3.0 - 2.0*f);",
    "  vec2 uv = (p.xy + vec2(37.0, 17.0) * p.z) + f.xy;",
    "  vec2 rg = NOISE((uv + 0.5) / 256.0).yx;",
    "  return mix(rg.x, rg.y, f.z);",
    "}",
    "float fbm(vec3 p){",
    "  float a = 0.5, s = 0.0;",
    "  for (int i = 0; i < 5; i++){ s += a * n3(p); p = p * 2.02 + vec3(11.3, 7.1, 3.7); a *= 0.5; }",
    "  return s / 0.96875;",
    "}",
    "float fbm3(vec3 p){",
    "  float a = 0.5, s = 0.0;",
    "  for (int i = 0; i < 3; i++){ s += a * n3(p); p = p * 2.03 + vec3(5.1, 9.7, 2.3); a *= 0.5; }",
    "  return s / 0.875;",
    "}"
  ].join("\n");

  // ---- planet ---------------------------------------------------------------
  var PLANET_FS = [
    "varying vec2 vP;",
    "uniform float uTime, uSeed, uPx, uSpin, uTilt, uIncl, uHover, uBands, uEmis, uGlow, uBump;",
    "uniform vec3 uA, uB, uC, uAtmo, uL, uRingCol;",
    "uniform vec3 uVar;",                        // per-planet structure knobs, each 0..1
    "uniform vec4 uRing;",                       // inner, outer, squash, tilt (outer <= 0: none)
    "vec3 ramp(float t){ return mix(mix(uA, uB, smoothstep(0.0, 0.5, t)), uC, smoothstep(0.5, 1.0, t)); }",
    "void main(){",
    "  vec2 p = vP;",
    "  float d = length(p);",
    "  float aa = 1.5 / uPx;",
    "  vec3 col = vec3(0.0); float alpha = 0.0;",
    "  vec2 dir = p / max(d, 1e-4);",
    "  float outside = smoothstep(1.0 - aa, 1.0 + aa, d);",

    // ---------- ring pre-pass (one ellipse = a tilted disc around the planet)
    "  vec3 ringC = vec3(0.0); float ringA = 0.0; float ringFront = 0.0;",
    "  vec3 Lr = vec3(rot2(uL.xy, -uRing.w), uL.z);",
    "  float cz = sqrt(max(1.0 - uRing.z * uRing.z, 0.0));",
    "  if (uRing.y > 0.0){",
    "    vec2 rq = rot2(p, -uRing.w);",
    "    float ry = rq.y / uRing.z;",
    "    float rr = length(vec2(rq.x, ry));",
    "    if (rr > uRing.x && rr < uRing.y){",
    "      float t = (rr - uRing.x) / (uRing.y - uRing.x);",
    "      float raa = 2.0 / (uPx * uRing.z * (uRing.y - uRing.x));",
    "      float edge = smoothstep(0.0, raa + 0.04, t) * (1.0 - smoothstep(1.0 - raa - 0.06, 1.0, t));",
    "      float n1 = NOISE(vec2(t * 0.045 + uSeed * 0.017, 0.37)).b;",
    "      float n2 = NOISE(vec2(t * 0.110 + uSeed * 0.031, 0.71)).b;",
    "      float dens = clamp(0.22 + 0.62 * n1 + 0.30 * n2, 0.0, 1.0);",
    "      dens *= mix(0.10, 1.0, smoothstep(0.012, 0.040, abs(t - 0.58)));",   // Cassini-style gap
    // planet shadow falling across the ring
    "      vec3 P3 = vec3(rq.x, rq.y, ry * cz);",
    "      float b = dot(P3, Lr);",
    "      float disc = b*b - (dot(P3, P3) - 1.0);",
    "      float sh = (b < 0.0) ? smoothstep(0.0, 0.10, disc) : 0.0;",
    "      ringC = mix(uRingCol * 0.60, uRingCol * 1.16 + 0.06, n1) * (1.0 - 0.90 * sh);",
    "      ringA = edge * dens * 0.92;",
    "      ringFront = step(0.0, rq.y);",
    "    }",
    "  }",
    "  if (ringFront < 0.5){ col = ringC * ringA * outside; alpha = ringA * outside; }",

    // ---------- glow + atmosphere halo outside the limb
    "  float sunSide = dot(dir, uL.xy) / max(length(uL.xy), 1e-4);",
    "  float lim = max(d - 1.0, 0.0);",
    "  float fade = 1.0 - smoothstep(1.1, 1.95, lim);",
    "  float thin = exp(-lim * 16.0) * mix(0.10, 1.0, smoothstep(-0.55, 0.45, sunSide));",
    "  float broad = exp(-lim * 2.4) * (0.13 + 0.30 * uHover) * uGlow;",
    "  vec3 hc = uAtmo * (thin * 0.85 + broad) * fade * outside;",
    "  float ha = clamp(max(hc.r, max(hc.g, hc.b)), 0.0, 1.0);",
    "  col = hc + col * (1.0 - ha);",
    "  alpha = ha + alpha * (1.0 - ha);",

    // ---------- the sphere
    "  if (d < 1.0 + aa){",
    "    float z = sqrt(max(1.0 - d*d, 0.0));",
    "    vec3 N = (d > 1.0) ? vec3(dir, 0.0) : vec3(p, z);",
    "    vec3 q = N;",
    "    q.xy = rot2(q.xy, -uTilt);",              // axial tilt (screen plane)
    "    q.yz = rot2(q.yz, uIncl);",               // pole leaning toward the viewer
    "    float ang = uTime * uSpin + uSeed * 1.7;",
    "    q.xz = rot2(q.xz, ang);",                 // spin
    "    vec3 so = vec3(uSeed * 1.37, uSeed * 0.73, uSeed * 2.11);",
    "    vec3 albedo = vec3(0.5); vec3 emis = vec3(0.0); vec3 night = vec3(0.0);",
    "    float spec = 0.0; vec3 Nb = N;",

    "#if TYPE == 0",                               // ---- gas giant
    "    float lat = q.y;",
    "    float turb = fbm(q * vec3(1.6, 5.0, 1.6) + so);",
    "    float swirl = fbm(q * 3.2 + so.zxy + vec3(0.0, uTime * 0.004, 0.0));",
    "    float yb = lat * uBands + (turb - 0.5) * mix(0.50, 1.55, uVar.x) + (swirl - 0.5) * 0.55;",
    "    float bnd = 0.5 + 0.5 * sin(yb * 3.14159);",
    "    float fine = fbm3(vec3(q.x * 2.5, lat * 22.0, q.z * 2.5) + so.yzx);",
    "    float tg = clamp(0.10 + bnd * 0.58 + fine * 0.26 + (turb - 0.5) * 0.34, 0.0, 1.0);",
    "    albedo = ramp(tg);",
    // one great storm
    "    vec2 sp = vec2(atan(q.z, q.x) - 1.1, (lat + 0.28 + (uVar.z - 0.5) * 0.9) * 3.4);",
    "    float storm = exp(-dot(sp * vec2(2.4, 3.0), sp * vec2(2.4, 3.0))) * step(0.30, uVar.y);",
    "    albedo = mix(albedo, uC * 1.05, storm * 0.55);",
    "    emis = albedo * uEmis;",
    "    spec = 0.03;",
    "#endif",

    "#if TYPE == 1",                               // ---- living world: oceans, land, clouds
    "    float h = fbm(q * 2.1 + so);",
    "    h += (fbm3(q * 7.0 + so.yzx) - 0.5) * 0.12;",
    "    float lvl = mix(0.455, 0.545, uVar.x);",          // sea level: archipelago .. supercontinent
    "    float land = smoothstep(lvl, lvl + 0.030, h);",
    "    vec3 ocean = mix(uA * 0.30, uA, smoothstep(lvl - 0.24, lvl + 0.02, h));",
    "    vec3 ground = mix(uB, uC, smoothstep(lvl + 0.03, lvl + 0.26, h));",
    "    float cap = smoothstep(0.0, 0.14, abs(q.y) + (h - 0.5) * 0.35 - mix(0.82, 0.58, uVar.z));",
    "    albedo = mix(ocean, ground, land);",
    "    albedo = mix(albedo, vec3(0.93, 0.96, 1.0), cap);",
    "    vec3 cq = q; cq.xz = rot2(cq.xz, uTime * 0.012);",
    "    float cth = mix(0.58, 0.42, uVar.y);",              // cloud cover
    "    float cl = smoothstep(cth, cth + 0.24, fbm(cq * 3.4 + so.zxy + 9.0));",
    "    albedo = mix(albedo, vec3(1.0), cl * 0.88);",
    "    spec = (1.0 - land) * (1.0 - cl) * (1.0 - cap) * 0.9;",
    "    float city = smoothstep(0.62, 0.82, n3(q * 26.0 + so)) * land * (1.0 - cap) * (1.0 - cl);",
    "    night = vec3(1.0, 0.78, 0.42) * city * 0.95;",
    "#endif",

    "#if TYPE == 2",                               // ---- molten world: crust + glowing cracks
    "    float lf = mix(1.9, 3.5, uVar.x);",                 // plate size
    "    float n = fbm(q * lf + so);",
    "    float m = fbm(q * (lf * 2.1) + so.yzx + vec3(0.0, 0.0, uTime * 0.010));",
    "    float r1 = 1.0 - abs(2.0 * n - 1.0);",
    "    float r2 = 1.0 - abs(2.0 * m - 1.0);",
    "    float crack = clamp(pow(r1, 13.0) + 0.42 * pow(r2, 16.0), 0.0, 1.0);",
    "    float sea = (1.0 - smoothstep(0.30, 0.40, n)) * uBands;",   // uBands doubles as 'how molten'
    "    float pulse = 0.78 + 0.22 * sin(uTime * 0.9 + n * 14.0);",
    "    vec3 crust = mix(uA, uB, m);",
    "    vec3 hot = mix(uC * uC * 0.95, sqrt(uC) * 1.1 + 0.08, crack);",   // deep glow -> white-hot, any hue
    "    albedo = crust * (1.0 - 0.8 * max(crack, sea));",
    "    emis = hot * (crack + sea * (0.45 + 0.35 * m)) * pulse * 1.25;",
    "    spec = 0.10 * (1.0 - crack);",
    "#endif",

    "#if TYPE == 3",                               // ---- rocky / desert, bump-lit
    "    float rf = mix(1.9, 3.5, uVar.x);",                 // terrain scale
    "    float h = fbm(q * rf + so);",
    "    vec3 up = abs(q.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);",
    "    vec3 t1 = normalize(cross(up, q)); vec3 t2 = cross(q, t1);",
    // relief comes from a SMOOTH height field (3 octaves): differencing the
    // 5-octave colour noise would alias into pitch-black speckle shadows
    "    float e = 0.03;",
    "    float bf = rf * 0.85;",
    "    float hb = fbm3(q * bf + so);",
    "    float hx = fbm3((q + t1 * e) * bf + so);",
    "    float hy = fbm3((q + t2 * e) * bf + so);",
    "    vec3 g = (t1 * (hx - hb) + t2 * (hy - hb)) / e;",
    "    g.xz = rot2(g.xz, -ang); g.yz = rot2(g.yz, -uIncl); g.xy = rot2(g.xy, uTilt);",
    "    Nb = normalize(N - g * uBump);",
    "    float rdg = 1.0 - abs(2.0 * fbm3(q * 6.5 + so.yzx) - 1.0);",
    "    float tr = clamp(h * 1.25 - 0.12 + (rdg - 0.5) * 0.18, 0.0, 1.0);",
    "    albedo = ramp(tr) * (0.84 + 0.30 * rdg);",
    "    float md = mix(0.06, 0.40, uVar.y);",               // how dark the lowland basins are
    "    albedo *= (1.0 - md) + md * smoothstep(0.30, 0.42, h);",
    "    spec = 0.04;",
    "#endif",

    "#if TYPE == 4",                               // ---- frozen world: fractured ice
    "    float h = fbm(q * 2.4 + so);",
    "    float c1 = 1.0 - abs(2.0 * fbm(q * mix(3.3, 6.3, uVar.x) + so.yzx) - 1.0);",
    "    float cracks = pow(c1, 14.0);",
    "    albedo = mix(uA, uB, smoothstep(0.30, 0.70, h));",
    "    albedo = mix(albedo, uC, cracks * 0.85);",
    "    albedo += 0.10 * smoothstep(0.70, 0.90, n3(q * 30.0 + so));",
    "    spec = 0.75 * (1.0 - cracks);",
    "#endif",

    // ---------- lighting
    "    float ndl = mix(dot(N, uL), dot(Nb, uL), 0.7);",   // relief never fully blacks out the day side
    "    float day = smoothstep(-0.10, 0.50, ndl);",
    "    float wide = smoothstep(-0.50, 0.55, dot(N, uL));",
    "    if (uRing.y > 0.0){",                     // ring shadow on the surface
    "      vec3 S = vec3(rot2(N.xy, -uRing.w), N.z);",
    "      vec3 rn = vec3(0.0, -cz, uRing.z);",
    "      float den = dot(Lr, rn);",
    "      float tt = -dot(S, rn) / (abs(den) < 1e-4 ? 1e-4 : den);",
    "      if (tt > 0.0){",
    "        float rho = length(S + Lr * tt);",
    "        float msk = smoothstep(uRing.x, uRing.x + 0.06, rho) * (1.0 - smoothstep(uRing.y - 0.06, uRing.y, rho));",
    "        day *= 1.0 - 0.55 * msk;",
    "      }",
    "    }",
    "    vec3 lit = albedo * (vec3(0.030, 0.036, 0.055) + day * vec3(1.08, 1.02, 0.95));",
    "    vec3 Hv = normalize(uL + vec3(0.0, 0.0, 1.0));",
    "    lit += vec3(1.0, 0.96, 0.88) * spec * pow(max(dot(Nb, Hv), 0.0), 60.0) * day;",
    "    lit += emis + night * (1.0 - smoothstep(-0.25, 0.15, ndl));",
    "    lit *= 0.60 + 0.40 * pow(z, 0.5);",       // limb darkening
    "    float fres = pow(1.0 - z, 2.4);",
    "    lit += uAtmo * fres * (0.06 + 0.85 * wide);",   // atmosphere rim, sun side
    "    lit *= 1.0 + 0.10 * uHover;",
    "    float da = 1.0 - outside;",
    "    col = lit * da + col * (1.0 - da);",
    "    alpha = da + alpha * (1.0 - da);",
    "  }",

    "  if (ringFront > 0.5){ col = ringC * ringA + col * (1.0 - ringA); alpha = ringA + alpha * (1.0 - ringA); }",
    "  gl_FragColor = vec4(col, alpha);",
    "}"
  ].join("\n");

  // ---- spiral galaxy --------------------------------------------------------
  var GALAXY_FS = [
    "varying vec2 vP;",
    "uniform float uTime, uSeed, uHover, uIncl, uRot;",
    "uniform vec3 uA, uB;",                        // arm tint, core tint
    "void main(){",
    "  vec2 p = rot2(vP, -uRot);",
    "  p.y /= uIncl;",                             // de-project the tilted disc
    "  float rho = length(p) / 2.0;",
    "  float th = atan(p.y, p.x) - uTime * 0.045;",
    "  float nz = fbm3(vec3(p * 2.2, uSeed));",
    "  float sp = th * 2.0 - log(rho + 0.03) * 4.6 + (nz - 0.5) * 2.4;",
    "  float arm = pow(0.5 + 0.5 * cos(sp), 2.0);",
    "  float disc = exp(-rho * 2.5);",
    "  float bulge = exp(-rho * 8.0);",
    "  float core = exp(-rho * rho * 80.0);",
    "  float dust = smoothstep(0.40, 0.72, fbm3(vec3(p * 4.5 + 3.0, uSeed * 2.0))) * (1.0 - arm);",
    "  float I = disc * (0.26 + 2.3 * arm) * (1.0 - 0.60 * dust);",
    "  float knots = pow(n3(vec3(p * 14.0, uSeed + 4.0)), 6.0) * arm * disc * 6.0;",
    "  vec3 col = uA * (I * 1.55 + knots + 0.07 * exp(-rho * 1.3)) + uB * (bulge * 1.15 + core * 1.6);",
    "  col *= 1.0 + 0.45 * uHover;",
    "  col *= 1.0 - smoothstep(0.86, 1.10, rho);",
    "  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);",
    "  gl_FragColor = vec4(col, a);",
    "}"
  ].join("\n");

  // ---- sun ------------------------------------------------------------------
  var SUN_FS = [
    "varying vec2 vP;",
    "uniform float uTime;",
    "uniform vec3 uA;",
    "void main(){",
    "  float d = length(vP);",
    "  vec2 dv = vP / max(d, 1e-4);",
    "  float lim = max(d - 1.0, 0.0);",
    // photosphere: granulation + limb darkening
    "  float z = sqrt(max(1.0 - d*d, 0.0));",
    "  float gran = fbm(vec3(vP * 4.2, uTime * 0.07));",
    "  vec3 surf = mix(vec3(1.0, 0.66, 0.24), vec3(1.0, 0.98, 0.90), clamp(z * 0.85 + gran * 0.42 - 0.08, 0.0, 1.0));",
    "  surf *= 1.0 + 0.30 * gran;",
    "  float core = 1.0 - smoothstep(0.94, 1.03, d);",
    // corona: streamers that breathe, plus a wide soft bloom
    "  float st1 = fbm3(vec3(dv * 2.4, uTime * 0.045 + lim * 0.35));",
    "  float st2 = fbm3(vec3(dv * 6.5 + 4.0, uTime * 0.070 - lim * 0.20));",
    "  float streamers = pow(st1, 1.6) * 1.15 + pow(st2, 3.0) * 0.55;",
    "  float corona = exp(-lim * 1.9) * (0.30 + 0.95 * streamers);",
    "  float bloom = exp(-lim * 0.62) * 0.20 + exp(-lim * 5.5) * 0.55;",
    // lens streaks
    "  float streakH = exp(-abs(vP.y) * 7.0) * exp(-abs(vP.x) * 0.50) * 0.34;",
    "  float streakV = exp(-abs(vP.x) * 9.0) * exp(-abs(vP.y) * 0.85) * 0.16;",
    "  vec3 glow = uA * (corona + bloom) + vec3(1.0, 0.95, 0.86) * (streakH + streakV);",
    "  glow *= 1.0 - smoothstep(4.6, 6.9, lim);",
    "  vec3 col = mix(glow, surf, core);",
    "  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);",
    "  gl_FragColor = vec4(col, a);",
    "}"
  ].join("\n");

  // ---- nebula bake (runs once per viewport size) ----------------------------
  // Uses a 4-tap exact interpolation of the noise texture: the lowest octaves
  // are magnified hundreds of pixels wide, where hardware bilinear filtering
  // would show stair-stepping.
  var SKY_FS = [
    "varying vec2 vUv;",
    "uniform vec2 uRes;",
    "uniform vec2 uSun;",
    "uniform float uSeed;",
    "float n3p(vec3 x){",
    "  vec3 p = floor(x); vec3 f = fract(x);",
    "  f = f*f*(3.0 - 2.0*f);",
    "  vec2 b = p.xy + vec2(37.0, 17.0) * p.z;",
    "  vec2 a00 = NOISE((b + vec2(0.5, 0.5)) / 256.0).yx;",
    "  vec2 a10 = NOISE((b + vec2(1.5, 0.5)) / 256.0).yx;",
    "  vec2 a01 = NOISE((b + vec2(0.5, 1.5)) / 256.0).yx;",
    "  vec2 a11 = NOISE((b + vec2(1.5, 1.5)) / 256.0).yx;",
    "  vec2 m = mix(mix(a00, a10, f.x), mix(a01, a11, f.x), f.y);",
    "  return mix(m.x, m.y, f.z);",
    "}",
    // 5 octaves: the two widest are exact, the fine ones use hardware filtering
    "float fbmP(vec3 p){",
    "  float s = 0.5 * n3p(p); p = p * 2.03 + vec3(11.3, 7.1, 3.7);",
    "  s += 0.25 * n3p(p); p = p * 2.03 + vec3(11.3, 7.1, 3.7);",
    "  float a = 0.125;",
    "  for (int i = 0; i < 3; i++){ s += a * n3(p); p = p * 2.03 + vec3(11.3, 7.1, 3.7); a *= 0.5; }",
    "  return s / 0.96875;",
    "}",
    "float fbmLow(vec3 p){",
    "  float s = 0.5 * n3p(p); p = p * 2.03 + vec3(11.3, 7.1, 3.7);",
    "  s += 0.25 * n3p(p); p = p * 2.03 + vec3(11.3, 7.1, 3.7);",
    "  s += 0.125 * n3p(p);",
    "  return s / 0.875;",
    "}",
    "void main(){",
    "  float asp = uRes.x / uRes.y;",
    "  vec2 p = (vUv - 0.5) * vec2(asp, 1.0);",    // vUv.y = 0 is the TOP of the screen (see bake)
    "  vec3 P = vec3(p * 2.7, uSeed);",
    "  vec2 wv = vec2(fbmP(P + vec3(1.7, 9.2, 0.0)), fbmP(P + vec3(8.3, 2.8, 0.0)));",
    "  vec3 Q = vec3(p * 2.7 + (wv - 0.5) * 2.2, uSeed + 3.0);",
    "  float n1 = fbmP(Q);",
    "  float n2 = fbmP(Q * 2.2 + vec3(5.2, 1.3, 7.0));",
    "  float patchN = fbmLow(vec3(p * 1.25, uSeed + 11.0));",
    "  float cloud = smoothstep(0.42, 0.78, n1 + (patchN - 0.5) * 0.9);",   // big-scale noise opens/closes the clouds
    "  float wisps = smoothstep(0.38, 0.74, n2);",
    "  float hue = fbmLow(vec3(p * 1.1 + 4.0, uSeed + 20.0));",
    "  vec3 cA = vec3(0.30, 0.15, 0.66);",         // violet
    "  vec3 cB = vec3(0.05, 0.42, 0.76);",         // deep cyan-blue
    "  vec3 cC = vec3(0.66, 0.18, 0.40);",         // rose
    "  vec3 nc = mix(cA, cB, smoothstep(0.40, 0.58, hue));",
    "  nc = mix(nc, cC, smoothstep(0.56, 0.82, n2) * 0.55);",
    "  vec3 col = mix(vec3(0.020, 0.026, 0.058), vec3(0.006, 0.008, 0.020), smoothstep(0.0, 0.95, length(p)));",
    "  col += nc * cloud * (0.44 + 0.80 * wisps);",
    "  col += (nc + 0.22) * pow(cloud * wisps, 2.0) * 0.40;",  // bright filaments in the cloud cores
    "  col += nc * smoothstep(0.30, 0.75, patchN) * 0.06;",    // faint colour wash between the clouds
    // galactic band: a soft diagonal river of unresolved starlight + dust lanes
    "  float bd = p.y * 0.82 + p.x * 0.42 + (n1 - 0.5) * 0.16;",
    "  float band = exp(-bd * bd * 17.0);",
    "  col += vec3(0.17, 0.17, 0.30) * band * (0.22 + 0.55 * n2);",
    "  float dustn = fbm3(vec3(p * 3.1 + 2.0, uSeed + 31.0));",
    "  col *= 1.0 - band * smoothstep(0.50, 0.74, dustn) * 0.62;",
    // warm light pooling around the sun
    "  vec2 sd = (vUv - uSun) * vec2(asp, 1.0);",
    "  col += vec3(0.60, 0.36, 0.16) * exp(-dot(sd, sd) * 7.5) * 0.22;",
    // keep the centre calm (text + planets live there) and vignette the edges
    "  col *= 0.68 + 0.32 * smoothstep(0.05, 0.60, length(p * vec2(0.8, 1.1)));",
    "  col *= 1.0 - 0.30 * smoothstep(0.45, 1.05, length(p * vec2(0.85, 1.15)));",
    "  float dn = NOISE((gl_FragCoord.xy + 0.5) / 256.0).a;",
    "  col += (dn - 0.5) / 255.0 * 1.6;",          // dither - no banding in the dark gradients
    "  gl_FragColor = vec4(max(col, 0.0), 1.0);",
    "}"
  ].join("\n");

  // ==========================================================================
  // GL plumbing
  // ==========================================================================
  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);                // async where the browser supports it
    return sh;
  }

  // kick off compile + link WITHOUT querying status (keeps it non-blocking)
  function kickoff(name, vsSrc, fsSrc, defines) {
    if (programs[name] || !gl) return;
    var vs = compile(gl.VERTEX_SHADER, header(false) + vsSrc);
    var fs = compile(gl.FRAGMENT_SHADER, header(true) + (defines || "") + COMMON_FS + "\n" + fsSrc);
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, "aPos");
    gl.linkProgram(prog);
    programs[name] = { prog: prog, vs: vs, fs: fs, u: null, ready: false, dead: false };
  }

  function use(name) {
    var P = programs[name];
    if (!P || P.dead) return null;
    if (!P.ready) {
      if (!gl.getProgramParameter(P.prog, gl.LINK_STATUS)) {
        if (!gl.isContextLost()) {
          console.warn("[GFX] shader '" + name + "' failed:",
            [gl.getShaderInfoLog(P.fs), gl.getShaderInfoLog(P.vs), gl.getProgramInfoLog(P.prog)]
              .filter(Boolean).join(" | "));
        }
        P.dead = true;
        GFX.ok = false;                  // main.js drops back to the 2D renderer
        return null;
      }
      P.u = {};
      var n = gl.getProgramParameter(P.prog, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < n; i++) {
        var info = gl.getActiveUniform(P.prog, i);
        if (info) P.u[info.name] = gl.getUniformLocation(P.prog, info.name);
      }
      P.ready = true;
    }
    gl.useProgram(P.prog);
    if (P.u.uNoise) gl.uniform1i(P.u.uNoise, 0);
    return P;
  }

  function buildNoise() {
    var S = 256, data = new Uint8Array(S * S * 4), r = new Uint8Array(S * S);
    var seed = 0x9e3779b9 >>> 0;
    function rnd() {                     // deterministic: same sky every visit
      seed = (seed + 0x6d2b79f5) >>> 0;
      var t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    var i, x, y;
    for (i = 0; i < S * S; i++) r[i] = (rnd() * 256) | 0;
    for (y = 0; y < S; y++) {
      for (x = 0; x < S; x++) {
        i = (y * S + x) * 4;
        data[i] = r[y * S + x];
        data[i + 1] = r[((y - 17) & 255) * S + ((x - 37) & 255)];
        data[i + 2] = (rnd() * 256) | 0;
        data[i + 3] = (rnd() * 256) | 0;
      }
    }
    noiseTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  }

  function setupState() {
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);     // premultiplied "over"
    quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    buildNoise();
  }

  function queuePrograms() {
    programs = {};
    kickoff("sky", FULL_VS, SKY_FS);
    var later = [
      function () { kickoff("sun", QUAD_VS, SUN_FS); },
      function () { kickoff("planet0", QUAD_VS, PLANET_FS, "#define TYPE 0\n"); },
      function () { kickoff("planet1", QUAD_VS, PLANET_FS, "#define TYPE 1\n"); },
      function () { kickoff("planet2", QUAD_VS, PLANET_FS, "#define TYPE 2\n"); },
      function () { kickoff("planet3", QUAD_VS, PLANET_FS, "#define TYPE 3\n"); },
      function () { kickoff("planet4", QUAD_VS, PLANET_FS, "#define TYPE 4\n"); },
      function () { kickoff("galaxy", QUAD_VS, GALAXY_FS); }
    ];
    var step = function () {
      if (!gl || gl.isContextLost()) return;
      var fn = later.shift();
      if (!fn) return;
      try { fn(); } catch (e) { /* surfaced on first use */ }
      if (later.length) {
        if ("requestIdleCallback" in window) requestIdleCallback(step, { timeout: 400 });
        else setTimeout(step, 30);
      }
    };
    setTimeout(step, 0);
  }

  // make sure a program exists even if the idle queue hasn't reached it yet
  function ensureProgram(name) {
    if (programs[name]) return;
    if (name === "sun") kickoff("sun", QUAD_VS, SUN_FS);
    else if (name === "galaxy") kickoff("galaxy", QUAD_VS, GALAXY_FS);
    else if (name.indexOf("planet") === 0) kickoff(name, QUAD_VS, PLANET_FS, "#define TYPE " + name.slice(6) + "\n");
  }

  function init() {
    canvas = document.getElementById("gfx-canvas");
    if (!canvas || !canvas.getContext) return;
    var opts = {
      alpha: true, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: true, preserveDrawingBuffer: false,
      powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: true   // software GL → keep the 2D renderer
    };
    try {
      gl = canvas.getContext("webgl2", opts);
      isGL2 = !!gl;
      if (!gl) gl = canvas.getContext("webgl", opts) || canvas.getContext("experimental-webgl", opts);
    } catch (e) { gl = null; }
    if (!gl) return;

    var hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!hp || !hp.precision) { gl = null; return; }   // mediump-only GPUs can't address the noise lattice
    lodExt = !isGL2 && !!gl.getExtension("EXT_shader_texture_lod");
    gl.getExtension("KHR_parallel_shader_compile");

    canvas.addEventListener("webglcontextlost", function (e) {
      e.preventDefault();
      GFX.ok = false;
    }, false);
    canvas.addEventListener("webglcontextrestored", function () {
      try { setupState(); queuePrograms(); GFX.ok = true; } catch (e) { GFX.ok = false; }
    }, false);

    try {
      setupState();
      queuePrograms();
      GFX.ok = true;
    } catch (e) {
      console.warn("[GFX] init failed - using the 2D renderer.", e);
      GFX.ok = false;
    }
  }

  // ==========================================================================
  // Sizing / quality
  // ==========================================================================
  function applySize() {
    if (!canvas) return;
    var w = Math.max(1, Math.round(viewW * viewDpr * quality));
    var h = Math.max(1, Math.round(viewH * viewDpr * quality));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  }
  GFX.resize = function (w, h, dpr) {
    viewW = w; viewH = h; viewDpr = dpr || 1;
    applySize();
  };
  GFX.setQuality = function (q) {
    q = Math.max(0.5, Math.min(1, q || 1));
    if (q === quality) return;
    quality = q;
    applySize();
  };

  // ==========================================================================
  // Looks
  // ==========================================================================
  function hashName(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }

  // Every palette has enough genuinely different worlds that no two planets
  // on the site need to share a look (see GFX.assignLooks).
  //   GAS   A/B/C = band colours (dark -> light)      bands = band count
  //   TERRA A = ocean, B = lowland, C = highland
  //   LAVA  A/B = crust, C = glow colour              bands = how molten (0..1)
  //   ROCK  A/B/C = terrain ramp                      bump = relief strength
  //   ICE   A/B = ice tones, C = crevasse colour
  var RECIPES = {
    amber: [
      { type: TYPE.ROCK,  A: [0.52, 0.31, 0.11], B: [0.88, 0.62, 0.23], C: [1.00, 0.90, 0.58], atmo: [1.00, 0.80, 0.40], bump: 0.26 },
      { type: TYPE.GAS,   A: [0.50, 0.29, 0.09], B: [0.94, 0.70, 0.27], C: [1.00, 0.93, 0.70], atmo: [1.00, 0.82, 0.42], bands: 7.0 },
      { type: TYPE.LAVA,  A: [0.10, 0.06, 0.03], B: [0.30, 0.19, 0.08], C: [1.00, 0.74, 0.16], atmo: [1.00, 0.72, 0.28], bands: 0.35 },
      { type: TYPE.TERRA, A: [0.10, 0.30, 0.36], B: [0.72, 0.50, 0.19], C: [0.97, 0.85, 0.56], atmo: [1.00, 0.84, 0.52] },
      { type: TYPE.GAS,   A: [0.50, 0.38, 0.24], B: [0.88, 0.76, 0.54], C: [1.00, 0.97, 0.86], atmo: [1.00, 0.90, 0.66], bands: 10.5 }
    ],
    aqua: [
      { type: TYPE.GAS,   A: [0.04, 0.17, 0.46], B: [0.20, 0.52, 0.92], C: [0.70, 0.92, 1.00], atmo: [0.45, 0.78, 1.00], bands: 4.5 },
      { type: TYPE.ICE,   A: [0.50, 0.72, 0.92], B: [0.92, 0.98, 1.00], C: [0.08, 0.30, 0.66], atmo: [0.60, 0.86, 1.00] },
      { type: TYPE.TERRA, A: [0.05, 0.26, 0.62], B: [0.22, 0.52, 0.48], C: [0.80, 0.84, 0.74], atmo: [0.50, 0.80, 1.00] },
      { type: TYPE.GAS,   A: [0.08, 0.40, 0.50], B: [0.42, 0.82, 0.86], C: [0.88, 0.99, 0.98], atmo: [0.56, 0.96, 0.98], bands: 2.6 },
      { type: TYPE.ROCK,  A: [0.15, 0.21, 0.33], B: [0.42, 0.55, 0.73], C: [0.82, 0.91, 1.00], atmo: [0.56, 0.76, 1.00], bump: 0.30 }
    ],
    coral: [
      { type: TYPE.LAVA,  A: [0.07, 0.03, 0.03], B: [0.22, 0.09, 0.07], C: [1.00, 0.36, 0.10], atmo: [1.00, 0.42, 0.26], bands: 0.0 },
      { type: TYPE.GAS,   A: [0.42, 0.07, 0.12], B: [0.95, 0.37, 0.38], C: [1.00, 0.80, 0.72], atmo: [1.00, 0.56, 0.56], bands: 6.0 },
      { type: TYPE.ROCK,  A: [0.30, 0.10, 0.07], B: [0.78, 0.35, 0.24], C: [0.98, 0.70, 0.55], atmo: [1.00, 0.60, 0.50], bump: 0.26 },
      { type: TYPE.LAVA,  A: [0.09, 0.03, 0.08], B: [0.26, 0.09, 0.20], C: [1.00, 0.28, 0.46], atmo: [1.00, 0.40, 0.62], bands: 0.7 },
      { type: TYPE.GAS,   A: [0.60, 0.26, 0.20], B: [1.00, 0.63, 0.48], C: [1.00, 0.91, 0.82], atmo: [1.00, 0.72, 0.58], bands: 9.0 },
      { type: TYPE.ICE,   A: [0.84, 0.56, 0.62], B: [1.00, 0.92, 0.93], C: [0.56, 0.10, 0.22], atmo: [1.00, 0.70, 0.76] },
      { type: TYPE.TERRA, A: [0.28, 0.05, 0.12], B: [0.76, 0.28, 0.22], C: [0.98, 0.72, 0.55], atmo: [1.00, 0.56, 0.48] }
    ],
    mint: [
      { type: TYPE.TERRA, A: [0.03, 0.30, 0.42], B: [0.15, 0.55, 0.30], C: [0.74, 0.78, 0.52], atmo: [0.50, 1.00, 0.80] },
      { type: TYPE.GAS,   A: [0.04, 0.36, 0.29], B: [0.34, 0.85, 0.62], C: [0.85, 1.00, 0.92], atmo: [0.55, 1.00, 0.82], bands: 5.5 },
      { type: TYPE.ICE,   A: [0.52, 0.88, 0.78], B: [0.94, 1.00, 0.97], C: [0.04, 0.40, 0.36], atmo: [0.62, 1.00, 0.90] },
      { type: TYPE.ROCK,  A: [0.05, 0.24, 0.17], B: [0.22, 0.62, 0.42], C: [0.72, 0.96, 0.80], atmo: [0.48, 1.00, 0.74], bump: 0.30 },
      { type: TYPE.LAVA,  A: [0.04, 0.07, 0.06], B: [0.12, 0.21, 0.17], C: [0.46, 1.00, 0.36], atmo: [0.50, 1.00, 0.56], bands: 0.25 }
    ],
    violet: [
      { type: TYPE.GAS,   A: [0.22, 0.12, 0.52], B: [0.60, 0.45, 0.95], C: [0.93, 0.86, 1.00], atmo: [0.76, 0.62, 1.00], bands: 6.5 },
      { type: TYPE.ICE,   A: [0.58, 0.52, 0.90], B: [0.94, 0.91, 1.00], C: [0.24, 0.14, 0.60], atmo: [0.80, 0.70, 1.00] },
      { type: TYPE.ROCK,  A: [0.18, 0.12, 0.34], B: [0.52, 0.42, 0.76], C: [0.86, 0.79, 0.98], atmo: [0.76, 0.64, 1.00], bump: 0.24 },
      { type: TYPE.TERRA, A: [0.13, 0.10, 0.46], B: [0.52, 0.25, 0.63], C: [0.93, 0.76, 0.96], atmo: [0.88, 0.62, 1.00] },
      { type: TYPE.GAS,   A: [0.36, 0.07, 0.42], B: [0.86, 0.38, 0.86], C: [1.00, 0.83, 0.98], atmo: [1.00, 0.60, 0.96], bands: 3.4 },
      { type: TYPE.LAVA,  A: [0.05, 0.03, 0.09], B: [0.17, 0.10, 0.27], C: [0.72, 0.42, 1.00], atmo: [0.74, 0.52, 1.00], bands: 0.3 }
    ]
  };

  // Hero planets get a hand-picked look (first planet of that name only);
  // everything else is dealt a recipe by assignLooks.
  var HEROES = {
    volara:    { pal: "amber",  pick: 0 },                                   // About Me - golden desert
    abyssium:  { pal: "aqua",   pick: 0 },                                   // Projects - ringed ice giant
    solyn:     { pal: "violet", pick: 0 },                                   // Certifications - ringed lavender giant
    "thal-3":  { pal: "mint",   pick: 0 },                                   // Solar System → living world
    verdis:    { pal: "mint",   pick: 0, ring: true, seaLevel: 0.72, clouds: 0.3,  // Whts4dinner - ringed garden world
                 A: [0.02, 0.34, 0.52], B: [0.30, 0.62, 0.22], C: [0.86, 0.84, 0.50], atmo: [0.56, 1.00, 0.86] },
    xerith:    { pal: "mint",   pick: 1 },                                   // Elize's Canteen - jade giant
    kairon:    { pal: "coral",  pick: 2 },                                   // QuotePilot - red desert
    helion:    { pal: "coral",  pick: 1 },                                   // Media.co.uk - crimson giant
    aurum:     { pal: "amber",  pick: 1, emis: 0.50, glow: 2.1, bands: 5.0,  // Work With Me - radiant gold
                 A: [0.84, 0.50, 0.07], B: [1.00, 0.76, 0.20], C: [1.00, 0.96, 0.72], atmo: [1.00, 0.84, 0.34] },
    inferno:   { pal: "coral",  pick: 0, bands: 1.0, glow: 1.5 },            // Arcade - molten seas
    "orionis-ix": { pal: "coral", pick: 0, bands: 0.0, noRing: true, solo: true,   // Skills - dark crust, live cyan circuitry
                 A: [0.06, 0.07, 0.10], B: [0.20, 0.23, 0.30], C: [0.26, 0.82, 1.00], atmo: [0.45, 0.82, 1.00] }
  };

  var RING_COL = { aqua: [0.62, 0.82, 1.00], violet: [0.76, 0.63, 1.00], amber: [1.00, 0.86, 0.56], mint: [0.66, 1.00, 0.86], coral: [1.00, 0.72, 0.66] };
  var GALAXY_COL = {
    violet: { A: [0.62, 0.54, 1.00], B: [1.00, 0.90, 0.72] },
    aqua:   { A: [0.42, 0.74, 1.00], B: [0.94, 0.97, 1.00] },
    amber:  { A: [1.00, 0.70, 0.38], B: [1.00, 0.95, 0.80] },
    mint:   { A: [0.42, 1.00, 0.78], B: [0.96, 1.00, 0.90] },
    coral:  { A: [1.00, 0.52, 0.50], B: [1.00, 0.92, 0.80] }
  };

  // which way a palette's repeat looks drift on the colour wheel (+ = toward blue-ward hues)
  var PAL_PUSH = { amber: 1, aqua: 1, coral: -1, mint: -1, violet: 1 };

  // rotate a colour's hue (degrees) and scale its lightness, in HSL
  function shiftColor(c, deg, lightMul) {
    var r = c[0], g = c[1], b = c[2];
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d > 1e-5) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (mx === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    h = (((h + deg / 360) % 1) + 1) % 1;
    l = Math.max(0, Math.min(1, l * (lightMul || 1)));
    if (s < 1e-5) return [l, l, l];
    var q2 = l < 0.5 ? l * (1 + s) : l + s - l * s, p2 = 2 * l - q2;
    var ch = function (t) {
      t = ((t % 1) + 1) % 1;
      if (t < 1 / 6) return p2 + (q2 - p2) * 6 * t;
      if (t < 1 / 2) return q2;
      if (t < 2 / 3) return p2 + (q2 - p2) * (2 / 3 - t) * 6;
      return p2;
    };
    return [ch(h + 1 / 3), ch(h), ch(h - 1 / 3)];
  }

  /* Build one look.
     t:     { name, palette, ring, ringTilt, kind, belt, room }
     pick:  recipe index inside the palette (undefined = choose by name hash)
     cycle: how many planets already wear this recipe (0 = first) - later ones
            are pushed apart in hue/brightness so they can't be mistaken
     occ:   0 for the first planet with this name, 1 for the second, ...      */
  function buildLook(t, pick, cycle, occ) {
    var name = String(t.name || "").toLowerCase();
    var key = occ ? name + "#" + occ : name;
    var h = hashName(key);
    var f1 = (h % 1000) / 1000, f2 = ((h >>> 10) % 1000) / 1000, f3 = ((h >>> 20) % 1000) / 1000;
    var h2 = hashName(key + "~");
    var g1 = (h2 % 1000) / 1000, g2 = ((h2 >>> 10) % 1000) / 1000, g3 = ((h2 >>> 20) % 1000) / 1000;
    var pal = RECIPES[t.palette] ? t.palette : "aqua";
    var seed = 1 + f1 * 61;

    if (t.kind === "galaxy") {
      var gc = GALAXY_COL[pal] || GALAXY_COL.violet;
      return { galaxy: true, seed: seed, A: gc.A, B: gc.B, incl: 0.40 + f2 * 0.16, rot: -0.5 + (f3 - 0.5) * 0.5 };
    }

    var hero = occ ? null : HEROES[name];
    var list = RECIPES[hero ? hero.pal : pal];
    var idx = hero ? hero.pick : (pick != null ? pick : (h >>> 5) % list.length);
    var base = list[idx];
    var A = (hero && hero.A) || base.A, B = (hero && hero.B) || base.B, C = (hero && hero.C) || base.C;
    var atmo = (hero && hero.atmo) || base.atmo;

    if (!hero) {
      // small personal tint for everyone; a firm push for repeats of a recipe
      // (each palette is pushed AWAY from its neighbour on the colour wheel:
      //  amber toward yellow rather than coral, coral toward crimson, ...)
      var cyc = cycle || 0;
      var push = PAL_PUSH[pal] || 1;
      var deg = (g1 - 0.5) * 12 + (cyc ? push * (cyc % 2 ? 22 : -15) * Math.ceil(cyc / 2) : 0);
      var lm = 1 + (g2 - 0.5) * 0.10 + (cyc ? (cyc % 2 ? 0.12 : -0.10) : 0);
      A = shiftColor(A, deg, lm); B = shiftColor(B, deg, lm); C = shiftColor(C, deg, lm);
      atmo = shiftColor(atmo, deg, 1);
    }

    var s = {
      type: base.type, recipe: (hero ? hero.pal : pal) + ":" + idx,
      A: A, B: B, C: C, atmo: atmo,
      bands: (hero && hero.bands != null) ? hero.bands
           : (base.bands == null ? 0
           : (base.type === TYPE.GAS ? Math.max(2, base.bands + (f2 - 0.5) * 1.6)
                                     : Math.max(0, Math.min(1, base.bands + (f2 - 0.5) * 0.3)))),
      bump: base.bump || 0,
      emis: (hero && hero.emis) || 0,
      glow: (hero && hero.glow) || 1,
      seed: seed,
      // structure knobs (see the shaders): heroes sit at the tuned middle
      v: hero ? [hero.seaLevel != null ? hero.seaLevel : 0.5, hero.clouds != null ? hero.clouds : 0.5, 0.5]
              : [g1, g2, g3],
      spin: (base.type === TYPE.GAS ? 0.085 : 0.055) * (0.75 + f3 * 0.6) * (f2 > 0.5 ? 1 : -1),
      tilt: (f2 - 0.5) * 0.7,
      incl: 0.12 + f3 * 0.30,
      ring: null, ringCol: shiftColor(RING_COL[pal] || RING_COL.aqua, hero ? 0 : (g3 - 0.5) * 30, 1)
    };
    var wantsRing = (t.ring || (hero && hero.ring)) && !t.belt && !(hero && hero.noRing);
    if (wantsRing) {
      var squash = 0.31 + f2 * 0.10;
      var tilt = (typeof t.ringTilt === "number") ? t.ringTilt : -0.22;
      s.ring = [1.26 + f3 * 0.12, 1.82 + f1 * 0.16, squash, tilt];
      s.tilt = tilt;                      // bands run parallel to the rings
      s.incl = Math.asin(squash);         // and the pole leans exactly as the rings imply
    }
    return s;
  }

  /* Look for a single target, chosen by name hash (used when a target was
     not part of assignLooks). */
  GFX.describe = function (t) { return buildLook(t, undefined, 0, 0); };

  /* Deal a look to EVERY target at once so that no two planets match:
     heroes claim their recipe first, then each remaining planet takes the
     least-used recipe of its palette; if a recipe has to be reused, the
     repeat is shifted in hue and brightness. Deterministic for a given list
     order, so the sky is identical on every visit.
     Returns an array of looks in the same order as `targets`. */
  GFX.assignLooks = function (targets) {
    var uses = {}, inRoom = {}, typeIn = {}, seen = {}, occOf = [], out = [], i, t, name, pal, hero;
    for (pal in RECIPES) uses[pal] = RECIPES[pal].map(function () { return 0; });
    var roomKey = function (tt, p, j) { return (tt.room == null ? "?" : tt.room) + "|" + p + ":" + j; };
    var typeKey = function (tt, p, j) { return (tt.room == null ? "?" : tt.room) + "|t" + RECIPES[p][j].type; };

    for (i = 0; i < targets.length; i++) {
      t = targets[i];
      name = String(t.name || "").toLowerCase();
      occOf[i] = seen[name] || 0;
      seen[name] = occOf[i] + 1;
      hero = occOf[i] ? null : HEROES[name];
      if (hero && t.kind !== "galaxy") {
        if (!hero.solo) uses[hero.pal][hero.pick]++;
        inRoom[roomKey(t, hero.pal, hero.pick)] = true;
        typeIn[typeKey(t, hero.pal, hero.pick)] = (typeIn[typeKey(t, hero.pal, hero.pick)] || 0) + 1;
      }
    }
    for (i = 0; i < targets.length; i++) {
      t = targets[i];
      name = String(t.name || "").toLowerCase();
      hero = occOf[i] ? null : HEROES[name];
      if (t.kind === "galaxy" || hero) { out[i] = buildLook(t, undefined, 0, occOf[i]); continue; }
      pal = RECIPES[t.palette] ? t.palette : "aqua";
      // least-used recipe wins; sharing a recipe - or even just a KIND of
      // world - with a neighbour in the same room costs extra, so each room
      // ends up as mixed as its palette allows
      var u = uses[pal], n = u.length, start = hashName(name + "#" + occOf[i]) % n;
      var best = -1, bestCost = 1e9;
      for (var k = 0; k < n; k++) {
        var j = (start + k) % n;
        var cost = u[j] + (inRoom[roomKey(t, pal, j)] ? 1.5 : 0) + 0.6 * (typeIn[typeKey(t, pal, j)] || 0);
        if (cost < bestCost) { bestCost = cost; best = j; }
      }
      out[i] = buildLook(t, best, u[best], occOf[i]);
      u[best]++;
      inRoom[roomKey(t, pal, best)] = true;
      typeIn[typeKey(t, pal, best)] = (typeIn[typeKey(t, pal, best)] || 0) + 1;
    }
    return out;
  };

  // ==========================================================================
  // Frame
  // ==========================================================================
  /* f: { w, h, camX, camY, camScale, time (s), sunX, sunY } - CSS px */
  GFX.begin = function (f) {
    frame.live = false;
    if (!GFX.ok || !gl || gl.isContextLost()) return false;
    if (f.w !== viewW || f.h !== viewH) { viewW = f.w; viewH = f.h; applySize(); }
    frame.w = f.w; frame.h = f.h;
    frame.cx = f.camX || 0; frame.cy = f.camY || 0; frame.cs = f.camScale || 1;
    frame.time = f.time || 0;
    frame.sunX = f.sunX; frame.sunY = f.sunY;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    frame.live = true;
    return true;
  };

  function toScreen(x, y, out) {
    out.x = (x - frame.w / 2 - frame.cx) * frame.cs + frame.w / 2;
    out.y = (y - frame.h / 2 - frame.cy) * frame.cs + frame.h / 2;
  }
  var _pt = { x: 0, y: 0 };

  function drawQuad(P, sx, sy, half, extent) {
    gl.uniform4f(P.u.uRect, sx, sy, half, half);
    gl.uniform2f(P.u.uView, frame.w, frame.h);
    gl.uniform1f(P.u.uExtent, extent);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /* The sun lives in SCREEN space (it is infinitely far away - the camera
     zoom must not move it). */
  GFX.sun = function (x, y, r) {
    if (!frame.live) return false;
    ensureProgram("sun");
    var P = use("sun");
    if (!P) return false;
    var ext = 8.0;
    gl.uniform1f(P.u.uTime, frame.time);
    gl.uniform3f(P.u.uA, 1.0, 0.74, 0.40);
    drawQuad(P, x, y, r * ext, ext);
    return true;
  };

  /* x, y, r in WORLD px (pre-camera) - the same numbers main.js hit-tests with. */
  GFX.planet = function (x, y, r, s, hover) {
    if (!frame.live || !s) return false;
    toScreen(x, y, _pt);
    var sr = r * frame.cs, ext = 3.0, half = sr * ext;
    if (_pt.x + half < 0 || _pt.y + half < 0 || _pt.x - half > frame.w || _pt.y - half > frame.h) return true;
    var name = "planet" + s.type;
    ensureProgram(name);
    var P = use(name);
    if (!P) return false;
    var u = P.u;

    // light: from this planet toward the sun on screen, tipped toward the viewer
    var lx = frame.sunX - _pt.x, ly = frame.sunY - _pt.y;
    var ll = Math.sqrt(lx * lx + ly * ly) || 1;
    var lz = 0.42, k = Math.sqrt(1 - lz * lz);
    gl.uniform3f(u.uL, (lx / ll) * k, (ly / ll) * k, lz);

    gl.uniform1f(u.uTime, frame.time);
    gl.uniform1f(u.uSeed, s.seed);
    gl.uniform1f(u.uPx, Math.max(2, sr * viewDpr * quality));
    gl.uniform1f(u.uSpin, s.spin);
    gl.uniform1f(u.uTilt, s.tilt);
    gl.uniform1f(u.uIncl, s.incl);
    gl.uniform1f(u.uHover, hover || 0);
    gl.uniform1f(u.uGlow, s.glow);
    if (u.uBands) gl.uniform1f(u.uBands, s.bands);
    if (u.uEmis) gl.uniform1f(u.uEmis, s.emis);
    if (u.uBump) gl.uniform1f(u.uBump, s.bump);
    if (u.uVar) gl.uniform3f(u.uVar, s.v[0], s.v[1], s.v[2]);
    gl.uniform3f(u.uA, s.A[0], s.A[1], s.A[2]);
    gl.uniform3f(u.uB, s.B[0], s.B[1], s.B[2]);
    gl.uniform3f(u.uC, s.C[0], s.C[1], s.C[2]);
    gl.uniform3f(u.uAtmo, s.atmo[0], s.atmo[1], s.atmo[2]);
    if (s.ring) {
      gl.uniform4f(u.uRing, s.ring[0], s.ring[1], s.ring[2], s.ring[3]);
      gl.uniform3f(u.uRingCol, s.ringCol[0], s.ringCol[1], s.ringCol[2]);
    } else {
      gl.uniform4f(u.uRing, 0, 0, 0.5, 0);
    }
    drawQuad(P, _pt.x, _pt.y, half, ext);
    return true;
  };

  GFX.galaxy = function (x, y, r, s, hover) {
    if (!frame.live || !s) return false;
    toScreen(x, y, _pt);
    var sr = r * frame.cs, ext = 2.2, half = sr * ext;
    if (_pt.x + half < 0 || _pt.y + half < 0 || _pt.x - half > frame.w || _pt.y - half > frame.h) return true;
    ensureProgram("galaxy");
    var P = use("galaxy");
    if (!P) return false;
    var u = P.u;
    gl.uniform1f(u.uTime, frame.time);
    gl.uniform1f(u.uSeed, s.seed);
    gl.uniform1f(u.uHover, hover || 0);
    gl.uniform1f(u.uIncl, s.incl);
    gl.uniform1f(u.uRot, s.rot);
    gl.uniform3f(u.uA, s.A[0], s.A[1], s.A[2]);
    gl.uniform3f(u.uB, s.B[0], s.B[1], s.B[2]);
    drawQuad(P, _pt.x, _pt.y, half, ext);
    return true;
  };

  /* Wipe the layer (e.g. when main.js switches back to its 2D renderer). */
  GFX.clear = function () {
    if (!gl || gl.isContextLost()) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };

  // ==========================================================================
  // Sky bake - nebula (GL) + static star field (2D), device resolution
  // ==========================================================================
  function renderNebula(nw, nh, sunU, sunV) {
    if (!GFX.ok || !gl || gl.isContextLost()) return null;
    var P = use("sky");
    if (!P) return null;
    var tex = null, fb = null, out = null;
    try {
      gl.activeTexture(gl.TEXTURE1);
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, nw, nh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, noiseTex);
        gl.viewport(0, 0, nw, nh);
        gl.disable(gl.BLEND);
        gl.uniform2f(P.u.uRes, nw, nh);
        gl.uniform2f(P.u.uSun, sunU, sunV);
        gl.uniform1f(P.u.uSeed, 7.31);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        var buf = new Uint8Array(nw * nh * 4);
        gl.readPixels(0, 0, nw, nh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        // GL row 0 is the bottom of the framebuffer; the shader treats
        // vUv.y = 0 as the top of the screen, so rows are already top-down.
        var c = document.createElement("canvas");
        c.width = nw; c.height = nh;
        c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(buf.buffer), nw, nh), 0, 0);
        out = c;
      }
    } catch (e) {
      out = null;
    }
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (fb) gl.deleteFramebuffer(fb);
      if (tex) gl.deleteTexture(tex);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      gl.enable(gl.BLEND);
    } catch (e) { /* context went away mid-bake */ }
    return out;
  }

  function mulberry(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function starSprite(rgb) {
    var S = 64, c = document.createElement("canvas");
    c.width = c.height = S;
    var x = c.getContext("2d");
    var g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0.00, "rgba(255,255,255,1)");
    g.addColorStop(0.10, "rgba(" + rgb + ",0.85)");
    g.addColorStop(0.30, "rgba(" + rgb + ",0.22)");
    g.addColorStop(0.60, "rgba(" + rgb + ",0.06)");
    g.addColorStop(1.00, "rgba(" + rgb + ",0)");
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
    return c;
  }

  function fallbackNebula(x, W, H) {
    var g = x.createRadialGradient(W * 0.2, H * 0.15, 0, W * 0.5, H * 0.5, Math.max(W, H));
    g.addColorStop(0, "#0a0c16"); g.addColorStop(0.6, "#05060d"); g.addColorStop(1, "#010103");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    var blobs = [
      [0.18, 0.24, 0.55, "92,58,190", 0.16], [0.80, 0.70, 0.60, "30,110,190", 0.14],
      [0.62, 0.30, 0.40, "170,60,110", 0.08], [0.85, 0.15, 0.35, "200,130,60", 0.10]
    ];
    blobs.forEach(function (b) {
      var r = Math.max(W, H) * b[2];
      var n = x.createRadialGradient(W * b[0], H * b[1], 0, W * b[0], H * b[1], r);
      n.addColorStop(0, "rgba(" + b[3] + "," + b[4] + ")");
      n.addColorStop(1, "rgba(" + b[3] + ",0)");
      x.fillStyle = n; x.fillRect(0, 0, W, H);
    });
  }

  /* Returns a canvas of ((w + 2*pad) x (h + 2*pad)) * dpr device pixels.
     The padding lets main.js slide the sky a few pixels for parallax while
     still doing a 1:1 unfiltered blit. Works without WebGL too (the nebula
     then falls back to soft 2D gradients; the star field is identical). */
  GFX.bakeSky = function (w, h, dpr, pad, sunU, sunV) {
    pad = pad || 0;
    var cssW = w + pad * 2, cssH = h + pad * 2;
    var W = Math.max(2, Math.round(cssW * dpr)), H = Math.max(2, Math.round(cssH * dpr));
    var out = document.createElement("canvas");
    out.width = W; out.height = H;
    var x = out.getContext("2d", { alpha: false });

    // 1) nebula - rendered small (it is all low-frequency), upscaled smoothly
    var k = Math.min(1, 1024 / Math.max(W, H));
    var nw = Math.max(64, Math.round(W * k)), nh = Math.max(64, Math.round(H * k));
    var neb = null;
    try { neb = renderNebula(nw, nh, sunU == null ? 0.85 : sunU, sunV == null ? 0.15 : sunV); } catch (e) { neb = null; }
    if (neb) {
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = "high";
      x.drawImage(neb, 0, 0, W, H);
    } else {
      fallbackNebula(x, W, H);
    }

    // 2) stars - crisp, at device resolution
    var rand = mulberry(20260708);
    var asp = cssW / cssH;
    var area = cssW * cssH;
    var bandAt = function (u, v) {            // mirrors the shader's galactic band
      var bd = (v - 0.5) * 0.82 + (u - 0.5) * asp * 0.42;
      return Math.exp(-bd * bd * 17);
    };
    var place = function () {
      var u = 0, v = 0;
      for (var tries = 0; tries < 6; tries++) {
        u = rand(); v = rand();
        if (rand() < 0.34 + 0.66 * bandAt(u, v)) break;
      }
      return [u * W, v * H];
    };
    var TINTS = ["255,255,255", "214,228,255", "190,214,255", "255,236,208", "255,214,176", "196,240,255"];

    // dust: thousands of faint points
    var nDust = Math.min(3400, Math.round(area / 620));
    for (var i = 0; i < nDust; i++) {
      var pt = place();
      var m = rand() * rand();                      // most stars are faint
      var sz = (0.55 + m * 1.25) * dpr;
      x.globalAlpha = 0.16 + m * 0.74;
      x.fillStyle = "rgb(" + TINTS[(rand() * TINTS.length) | 0] + ")";
      x.fillRect(pt[0] - sz / 2, pt[1] - sz / 2, sz, sz);
    }

    // glowing stars
    x.globalCompositeOperation = "lighter";
    var sprites = TINTS.map(starSprite);
    var nGlow = Math.min(260, Math.round(area / 9000));
    for (i = 0; i < nGlow; i++) {
      pt = place();
      m = rand();
      sz = (3.5 + m * m * 9) * dpr;
      x.globalAlpha = 0.45 + rand() * 0.5;
      x.drawImage(sprites[(rand() * sprites.length) | 0], pt[0] - sz / 2, pt[1] - sz / 2, sz, sz);
    }

    // a few bright ones with diffraction spikes
    var nBright = Math.max(4, Math.min(16, Math.round(area / 150000)));
    for (i = 0; i < nBright; i++) {
      var u = rand(), v = rand();
      // keep them out of the middle (copy + planets) and away from the sun
      if (Math.abs(u - 0.5) < 0.22 && Math.abs(v - 0.5) < 0.26) { u = u < 0.5 ? u * 0.5 : 1 - (1 - u) * 0.5; }
      if (u > 0.72 && v < 0.30) v += 0.4;
      var px = u * W, py = v * H;
      var ti = (rand() * sprites.length) | 0;
      sz = (16 + rand() * 20) * dpr;
      x.globalAlpha = 0.9;
      x.drawImage(sprites[ti], px - sz / 2, py - sz / 2, sz, sz);
      var len = sz * (0.9 + rand() * 0.9);
      var rot = 0.18 + rand() * 0.25;
      x.save();
      x.translate(px, py);
      x.rotate(rot);
      for (var a = 0; a < 2; a++) {
        var lg = x.createLinearGradient(-len, 0, len, 0);
        lg.addColorStop(0, "rgba(" + TINTS[ti] + ",0)");
        lg.addColorStop(0.5, "rgba(" + TINTS[ti] + ",0.55)");
        lg.addColorStop(1, "rgba(" + TINTS[ti] + ",0)");
        x.fillStyle = lg;
        x.globalAlpha = 0.8;
        x.fillRect(-len, -0.5 * dpr, len * 2, 1 * dpr);
        x.rotate(Math.PI / 2);
      }
      x.restore();
    }
    x.globalCompositeOperation = "source-over";
    x.globalAlpha = 1;
    return out;
  };

  init();
})();
