// Checks every Inferno level in js/arcade.js: shape, legend, key order,
// reachability, and whether there is enough ammunition on the map to kill
// what lives there. Run it after editing any map:
//   node scripts/check-inferno-levels.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, "..", "js", "arcade.js"), "utf8").replace(/\r\n/g, "\n");
const from = source.indexOf("const LEVELS = ["), to = source.indexOf("const WALLS = {", from);
if (from < 0 || to < 0) { console.error("LEVELS table not found in js/arcade.js"); process.exit(1); }
// the table is JSON apart from its comment lines
const table = source.slice(from + "const LEVELS = ".length, to).trim().replace(/;\s*$/, "")
  .split("\n").filter(line => !line.trim().startsWith("//")).join("\n");
const LEVELS = JSON.parse(table);

const WALL = "#TSM";
const ENEMY = { E: "imp", C: "caster", U: "brute", Z: "boss", F: "wraith", R: "gunner", L: "lurker", N: "nightmare",
                H: "hound", O: "ogre", J: "jelly", A: "arachnid", I: "cultist", V: "vulture", K: "knight", g: "egg",
                "1": "swampLord", "2": "boneWarden", "3": "slagTitan" };
const HP = { imp: 30, caster: 24, brute: 90, wraith: 16, gunner: 40, lurker: 22, nightmare: 110, hound: 18, ogre: 140,
             jelly: 36, arachnid: 20, cultist: 48, vulture: 28, knight: 160, boss: 480, egg: 12 + 60,
             swampLord: 160, boneWarden: 200 * 1.6, slagTitan: 250 };
const ITEMS = "hasckbyWQYvnmoepxlz";
const PROPS = "trifu";
const FLOORISH = ".~@$!^<> P";
const LEGAL = WALL + "XDG*%=+" + FLOORISH + Object.keys(ENEMY).join("") + ITEMS + PROPS + "B";

let failed = false;
const fail = (lv, msg) => { failed = true; console.log("  FAIL " + lv.name + ": " + msg); };

LEVELS.forEach((lv, li) => {
  const rows = lv.rows, H = rows.length, W = rows[0].length;
  console.log("\n" + lv.name + "  (" + W + " x " + H + ", theme " + lv.theme + ", par " + lv.par + "s)");

  rows.forEach((r, y) => { if (r.length !== W) fail(lv, "row " + y + " is " + r.length + " wide, expected " + W + ": " + r); });
  if (W > 64 || H > 64) fail(lv, "larger than the 64 x 64 hazard mask");
  if (rows.some(r => r.length !== W)) return;

  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? "#" : rows[y][x];
  const solidBorder = c => WALL.includes(c) || c === "X";
  for (let x = 0; x < W; x++) if (!solidBorder(at(x, 0)) || !solidBorder(at(x, H - 1))) fail(lv, "open border at column " + x);
  for (let y = 0; y < H; y++) if (!solidBorder(at(0, y)) || !solidBorder(at(W - 1, y))) fail(lv, "open border at row " + y);

  const find = ch => { const out = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (rows[y][x] === ch) out.push([x, y]); return out; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!LEGAL.includes(rows[y][x])) fail(lv, "unknown character '" + rows[y][x] + "' at " + x + "," + y);

  const starts = find("P");
  if (starts.length !== 1) { fail(lv, "needs exactly one P, found " + starts.length); return; }
  const exits = find("X"), boss = find("Z");
  if (!exits.length && !boss.length) fail(lv, "no exit and no boss: the level cannot end");
  const tp = [find("@"), find("$")], lf = [find("<"), find(">")];
  if (tp[0].length !== tp[1].length) fail(lv, "teleporters @ and $ are not paired");
  if (lf[0].length !== lf[1].length) fail(lv, "lift pads < and > are not paired");
  const link = {};
  const pair = (a, b) => a.forEach((p, i) => { if (b[i]) { link[p] = b[i]; link[b[i]] = p; } });
  pair(tp[0], tp[1]); pair(lf[0], lf[1]);

  // doors must sit in a wall line: solid on two opposite sides, open on the other two
  "DG=+*".split("").forEach(ch => find(ch).forEach(([x, y]) => {
    const s = c => WALL.includes(c) || "XDG*%=+".includes(c);
    const ns = s(at(x, y - 1)) && s(at(x, y + 1)), ew = s(at(x - 1, y)) && s(at(x + 1, y));
    const openNS = !s(at(x, y - 1)) && !s(at(x, y + 1)), openEW = !s(at(x - 1, y)) && !s(at(x + 1, y));
    if (!((ns && openEW) || (ew && openNS))) fail(lv, "door '" + ch + "' at " + x + "," + y + " is not set in a wall line");
  }));

  // flood fill with keys: walk, collect keys, open what they open, repeat
  const keys = { k: false, b: false, y: false };
  const need = { G: "k", "=": "b", "+": "y" };
  let seen, secretOnly;
  const flood = (useSecrets) => {
    const s = new Set(), q = [starts[0]];
    s.add(starts[0].join());
    while (q.length) {
      const [x, y] = q.pop();
      const nb = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
      const l = link[[x, y]]; if (l) nb.push(l);
      for (const [nx, ny] of nb) {
        const c = at(nx, ny), id = nx + "," + ny;
        if (s.has(id)) continue;
        if (WALL.includes(c) || c === "X") continue;
        if (need[c] && !keys[need[c]]) continue;
        if ((c === "*" || c === "%") && !useSecrets) continue;
        s.add(id); q.push([nx, ny]);
      }
    }
    return s;
  };
  const order = [];
  for (let pass = 0; pass < 6; pass++) {
    seen = flood(true);
    let got = false;
    for (const k of Object.keys(keys)) {
      if (!keys[k] && find(k).some(p => seen.has(p.join()))) { keys[k] = true; got = true; order.push({ k: "red", b: "blue", y: "yellow" }[k]); }
    }
    if (!got) break;
  }
  seen = flood(true);
  secretOnly = flood(false);
  const reach = p => seen.has(p.join());

  "kby".split("").forEach(k => { if (find(k).length > 1) fail(lv, "more than one '" + k + "' key"); });
  Object.keys(need).forEach(d => { if (find(d).length && !find(need[d]).length) fail(lv, "door '" + d + "' has no key on the map"); });
  if (exits.length) {
    if (!keys.k) fail(lv, "the red key cannot be reached, so the exit never opens");
    const ok = exits.some(([x, y]) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some(p => !WALL.includes(at(p[0], p[1])) && reach(p)));
    if (!ok) fail(lv, "the exit cannot be reached");
  }
  if (boss.length && !boss.every(reach)) fail(lv, "the boss cannot be reached");

  // everything placed must be reachable (secrets count)
  let stranded = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = rows[y][x];
    if ((ENEMY[c] || ITEMS.includes(c) || c === "B" || "@$<>!".includes(c)) && !reach([x, y])) { stranded++; fail(lv, "'" + c + "' at " + x + "," + y + " cannot be reached"); }
  }
  // the main route must not depend on a secret or a breakable wall
  const main = (() => {
    const k2 = { k: false, b: false, y: false };
    let s;
    for (let pass = 0; pass < 6; pass++) {
      const sset = new Set(), q = [starts[0]]; sset.add(starts[0].join());
      while (q.length) {
        const [x, y] = q.pop();
        const nb = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
        const l = link[[x, y]]; if (l) nb.push(l);
        for (const [nx, ny] of nb) {
          const c = at(nx, ny), id = nx + "," + ny;
          if (sset.has(id) || WALL.includes(c) || c === "X" || c === "*" || c === "%") continue;
          if (need[c] && !k2[need[c]]) continue;
          sset.add(id); q.push([nx, ny]);
        }
      }
      s = sset;
      let got = false;
      for (const k of Object.keys(k2)) if (!k2[k] && find(k).some(p => s.has(p.join()))) { k2[k] = true; got = true; }
      if (!got) break;
    }
    return { s, k2 };
  })();
  if (exits.length && !exits.some(([x, y]) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some(p => main.s.has(p.join())) && main.k2.k)) {
    fail(lv, "the exit can only be reached through a secret or a breakable wall");
  }
  if (boss.length && !boss.every(p => main.s.has(p.join()))) fail(lv, "the boss can only be reached through a secret");

  // start room: nothing hostile in the first few steps
  const [sx, sy] = starts[0];
  let near = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ENEMY[rows[y][x]] && Math.hypot(x - sx, y - sy) < 4) near++;
  if (near) fail(lv, near + " enemy within 4 tiles of the start");

  // census and ammunition budget
  const count = {}; let hp = 0, foes = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = ENEMY[rows[y][x]];
    if (t) { count[t] = (count[t] || 0) + 1; hp += HP[t]; foes += t === "egg" ? 4 : 1; }
  }
  const n = ch => find(ch).length;
  // rough damage per pickup at realistic accuracy
  const dmg = n("a") * 10 * 13 + (n("s") * 4 + n("W") * 8) * 42 + (n("c") * 20 + n("Q") * 40 + n("Y") * 80) * 19 + (n("o") * 5 + n("m") * 10) * 70;
  const secrets = n("*"), heal = n("h") * 25, armor = n("v") * 25;
  console.log("  keys in order: " + (order.join(" -> ") || "none") + "   secrets: " + secrets + "   barrels: " + n("B"));
  console.log("  enemies: " + foes + "  " + Object.keys(count).map(k => k + " x" + count[k]).join(", "));
  console.log("  enemy health " + Math.round(hp) + "   ammo damage on map " + dmg + "   ratio " + (dmg / hp).toFixed(2) +
              "   health +" + heal + "   armor +" + armor);
  console.log("  weapons: " + ["W", "Q", "Y", "n", "m"].filter(c => n(c)).map(c => ({ W: "shotgun", Q: "plasma", Y: "BFG", n: "chainsaw", m: "rockets" })[c]).join(", "));
  if (dmg / hp < 1.25) fail(lv, "not enough ammunition on the map (ratio " + (dmg / hp).toFixed(2) + ", wants 1.25 or more)");
  const secretStuff = [...seen].filter(id => !secretOnly.has(id)).length;
  console.log("  tiles reachable " + seen.size + " (" + secretStuff + " behind secrets or breakable walls)");
});

console.log(failed ? "\nSOME LEVELS FAILED" : "\nALL LEVELS PASS");
process.exit(failed ? 1 : 0);
