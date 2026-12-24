"use strict";
/* Lantern Vale — an original open-world courier adventure.
   Cross a hand-placed valley on foot or by scooter, follow the lantern
   route between eight landmarks, deliver parcels, gather shards, talk to
   villagers and fend off marsh slimes. Everything is drawn with canvas
   shapes and every sound is synthesised: no assets, no network. */

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const VIEW_W = canvas.width;
const VIEW_H = canvas.height;
const WORLD_W = 3600;
const WORLD_H = 2600;
const params = new URLSearchParams(location.search);
const SHOT = params.get("shot") || "";

function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry(20261224);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------------- world geography ---------------- */
const LANDMARKS = [
  { id: "town",    name: "Clocktower Town",    x: 520,  y: 2050, kind: "town",    hue: "#e8b04b" },
  { id: "harbor",  name: "Brine Harbor",       x: 3150, y: 2180, kind: "harbor",  hue: "#4ba3e8" },
  { id: "light",   name: "Ember Lighthouse",   x: 3320, y: 420,  kind: "light",   hue: "#ff7a59" },
  { id: "mill",    name: "Windmill of Brine",  x: 1180, y: 1420, kind: "mill",    hue: "#f2e3c6" },
  { id: "observ",  name: "Crystal Observatory",x: 2050, y: 520,  kind: "observ",  hue: "#9b7bea" },
  { id: "orchard", name: "Dragonfruit Orchard",x: 1500, y: 2150, kind: "orchard", hue: "#e84b7a" },
  { id: "ruin",    name: "Sunken Ruin",        x: 2550, y: 1350, kind: "ruin",    hue: "#57c8a3" },
  { id: "shrine",  name: "Snowcap Shrine",     x: 620,  y: 380,  kind: "shrine",  hue: "#dfe9f5" },
];
const lm = (id) => LANDMARKS.find((l) => l.id === id);

/* The lantern route: a road loop joining every landmark. */
const ROUTE = [
  [520, 2050], [980, 1980], [1500, 2150], [2050, 2020], [2620, 2100],
  [3150, 2180], [3260, 1600], [3050, 1050], [3320, 420], [2780, 480],
  [2050, 520], [1400, 430], [620, 380], [430, 900], [760, 1250],
  [1180, 1420], [1750, 1480], [2550, 1350], [3050, 1050],
];
const SPURS = [
  [[1180, 1420], [900, 1750], [520, 2050]],
  [[2550, 1350], [2620, 2100]],
  [[2050, 520], [1980, 1000], [1750, 1480]],
];

const HOUSES = [];
function addHouses(cx, cy, n, spread) {
  for (let i = 0; i < n; i++) {
    HOUSES.push({
      x: cx + (rng() - 0.5) * spread * 2,
      y: cy + (rng() - 0.5) * spread * 1.4,
      w: 74 + rng() * 46, h: 58 + rng() * 34,
      roof: ["#b8543e", "#8a5a44", "#c96f4a", "#7a4a63", "#4a6b8a"][Math.floor(rng() * 5)],
      wall: ["#f3e2c2", "#eed9b8", "#f7ecd4", "#e8d3ae"][Math.floor(rng() * 4)],
    });
  }
}
addHouses(520, 2050, 14, 300);
addHouses(3150, 2180, 10, 240);
addHouses(1500, 2150, 6, 190);
addHouses(1180, 1500, 5, 170);

const TREES = [];
for (let i = 0; i < 520; i++) {
  const x = 60 + rng() * (WORLD_W - 120);
  const y = 60 + rng() * (WORLD_H - 120);
  if (LANDMARKS.some((l) => dist(x, y, l.x, l.y) < 190)) continue;
  const snowy = y < 620 && x < 1300;
  const pink = dist(x, y, 1500, 2150) < 430;
  TREES.push({ x, y, s: 0.75 + rng() * 0.8, snowy, pink, phase: rng() * 6.28 });
}
const ROCKS = [];
for (let i = 0; i < 130; i++) {
  ROCKS.push({ x: 60 + rng() * (WORLD_W - 120), y: 60 + rng() * (WORLD_H - 120), s: 8 + rng() * 26 });
}
const FLOWERS = [];
for (let i = 0; i < 700; i++) {
  FLOWERS.push({
    x: rng() * WORLD_W, y: rng() * WORLD_H,
    c: ["#ffd166", "#ff8fab", "#ffffff", "#c3a6ff", "#ff9e6d"][Math.floor(rng() * 5)],
  });
}
const LAMPS = [];
for (let i = 0; i < ROUTE.length - 1; i++) {
  const [ax, ay] = ROUTE[i], [bx, by] = ROUTE[i + 1];
  const steps = Math.floor(dist(ax, ay, bx, by) / 210);
  for (let s = 0; s <= steps; s++) {
    LAMPS.push({ x: lerp(ax, bx, s / Math.max(1, steps)) + 26, y: lerp(ay, by, s / Math.max(1, steps)) - 20 });
  }
}

/* ---------------- quests, people, pickups ---------------- */
const QUESTS = [
  { from: "town",    to: "mill",    item: "a sack of clockwork gears", reward: 40,
    ask: "The windmill gears have seized again. Take these to Miller Bram, courier.",
    done: "Gears! The sails will sing by supper. Here is your pay." },
  { from: "mill",    to: "orchard", item: "a crate of wind-polished apples", reward: 55,
    ask: "Orchard keeper Sella ordered apples polished by the vale wind itself.",
    done: "They gleam like little lanterns. Thank you, swift one." },
  { from: "orchard", to: "harbor",  item: "a basket of dragonfruit", reward: 70,
    ask: "The harbor crew sails at dusk and craves dragonfruit. Ride, courier!",
    done: "Dragonfruit before dusk — the crew will toast your name." },
  { from: "harbor",  to: "light",   item: "a drum of lighthouse oil", reward: 90,
    ask: "Keeper Ines is running dry. The coastal road is long; take the scooter.",
    done: "The Ember Light burns on, thanks to you." },
  { from: "light",   to: "observ",  item: "a star-chart in a brass tube", reward: 110,
    ask: "Astronomer Vale mapped a new comet. The observatory must see it tonight.",
    done: "A comet! You have delivered the sky itself." },
  { from: "observ",  to: "shrine",  item: "a crystal lens for the shrine bell", reward: 140,
    ask: "One last run: the Snowcap bell needs its crystal lens before the festival.",
    done: "The bell rings across the whole vale. You are its courier, forever." },
];

const NPC_DEFS = [
  { name: "Postmaster Wren", home: "town",    line: "Every parcel in the vale passes through my desk — and your satchel." },
  { name: "Miller Bram",     home: "mill",    line: "Mind the marsh slimes on the low road. A sword swing scares them off." },
  { name: "Sella the Keeper",home: "orchard", line: "Dragonfruit ripens fastest under a full lantern moon." },
  { name: "Captain Maro",    home: "harbor",  line: "Scooters are parked by every town gate. Press E to ride one." },
  { name: "Keeper Ines",     home: "light",   line: "From my lamp you can see all eight landmarks of the vale." },
  { name: "Astronomer Vale", home: "observ",  line: "Press M for the full map. The gold route joins every landmark." },
  { name: "Sister Alba",     home: "shrine",  line: "Lantern shards glow at night. Gather forty for a blessing." },
  { name: "Old Fen",         home: "ruin",    line: "The ruin sank a hundred years ago. The chests, though, still float up." },
];

const SHARDS = [];
for (let i = 0; i < 40; i++) {
  SHARDS.push({ x: 120 + rng() * (WORLD_W - 240), y: 120 + rng() * (WORLD_H - 240), got: false });
}
const CHESTS = [
  { x: 2550, y: 1230, got: false }, { x: 700, y: 700, got: false },
  { x: 2900, y: 760, got: false }, { x: 1750, y: 1750, got: false },
  { x: 3300, y: 2400, got: false }, { x: 300, y: 1400, got: false },
];
const SCOOTERS = [
  { x: 640, y: 1960 }, { x: 3030, y: 2090 }, { x: 1620, y: 2060 },
  { x: 1300, y: 1340 }, { x: 2170, y: 600 }, { x: 3220, y: 540 },
];

/* ---------------- game state ---------------- */
const state = {
  mode: "title",            // title | play | map | help | win
  time: 0,                  // seconds played
  dayT: 0.32,               // 0..1 day cycle
  coins: 0, shards: 0, chests: 0, slimesDown: 0,
  quest: 0, carrying: false, questsDone: 0,
  message: "", messageT: 0,
  dialog: null,
  muted: false,
  rain: 0,
};
const player = {
  x: 520, y: 2140, vx: 0, vy: 0, face: 1, angle: -Math.PI / 2,
  hp: 100, stamina: 100, riding: null, swing: 0, hurt: 0, walkPhase: 0,
};
const npcs = NPC_DEFS.map((d, i) => {
  const h = lm(d.home);
  return { ...d, x: h.x + 90 + (i % 3) * 40, y: h.y + 70, tx: h.x, ty: h.y, wait: rng() * 3, phase: rng() * 6 };
});
const slimes = [];
for (let i = 0; i < 26; i++) {
  slimes.push({
    x: 300 + rng() * (WORLD_W - 600), y: 300 + rng() * (WORLD_H - 600),
    hp: 3, vx: 0, vy: 0, phase: rng() * 6, dead: 0,
  });
}
const birds = [];
for (let i = 0; i < 14; i++) birds.push({ x: rng() * WORLD_W, y: rng() * 900, v: 24 + rng() * 30, phase: rng() * 6 });
const clouds = [];
for (let i = 0; i < 22; i++) clouds.push({ x: rng() * WORLD_W, y: rng() * WORLD_H, s: 90 + rng() * 190, v: 6 + rng() * 10 });
const particles = [];

const keys = {};
let mouse = { x: VIEW_W / 2, y: VIEW_H / 2, down: false };
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  if (state.mode === "title" && (k === "enter" || k === " ")) startGame();
  else if (k === "m" && (state.mode === "play" || state.mode === "map")) {
    state.mode = state.mode === "map" ? "play" : "map";
  } else if (k === "h") state.mode = state.mode === "help" ? "play" : "help";
  else if (k === "p" || k === "escape") {
    if (state.mode === "play") state.mode = "help";
    else if (state.mode === "help" || state.mode === "map") state.mode = "play";
  } else if (k === "e" && state.mode === "play") interact();
  else if (k === " " && state.mode === "play") swing();
  else if (k === "n") state.muted = !state.muted;
  else if (k === "r" && state.mode === "win") location.reload();
});
addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener("mousemove", (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * VIEW_W / r.width;
  mouse.y = (e.clientY - r.top) * VIEW_H / r.height;
});
canvas.addEventListener("mousedown", () => {
  mouse.down = true;
  if (state.mode === "title") startGame();
  else if (state.mode === "play") swing();
});
addEventListener("mouseup", () => { mouse.down = false; });

/* ---------------- tiny synth ---------------- */
let audio = null;
function beep(freq, dur, type, gain) {
  if (state.muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type || "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(gain || 0.05, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination);
    o.start(); o.stop(audio.currentTime + dur);
  } catch (err) { /* audio is optional */ }
}
const sfx = {
  pickup: () => { beep(880, 0.12, "sine", 0.05); setTimeout(() => beep(1320, 0.14, "sine", 0.04), 70); },
  coin: () => beep(1560, 0.16, "triangle", 0.06),
  quest: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.22, "triangle", 0.05), i * 110)),
  hit: () => beep(180, 0.1, "square", 0.04),
  hurt: () => beep(120, 0.2, "sawtooth", 0.05),
  ride: () => beep(330, 0.18, "triangle", 0.05),
};

function say(text, secs) { state.message = text; state.messageT = secs || 4.5; }
function burst(x, y, color, n) {
  for (let i = 0; i < (n || 14); i++) {
    particles.push({
      x, y, vx: (rng() - 0.5) * 190, vy: -40 - rng() * 150,
      life: 0.7 + rng() * 0.5, color, r: 2 + rng() * 3,
    });
  }
}
function startGame() {
  if (state.mode !== "title") return;
  state.mode = "play";
  say("Postmaster Wren waits by the clocktower. Press E to take your first parcel.", 6);
  beep(659, 0.2, "triangle", 0.05);
}
function questTarget() {
  if (state.quest >= QUESTS.length) return null;
  const q = QUESTS[state.quest];
  return lm(state.carrying ? q.to : q.from);
}
function swing() {
  if (player.swing > 0 || player.riding) return;
  player.swing = 0.28;
  beep(520, 0.07, "triangle", 0.025);
  for (const s of slimes) {
    if (s.dead > 0) continue;
    if (dist(player.x, player.y, s.x, s.y) < 86) {
      s.hp -= 1;
      s.vx += (s.x - player.x) * 3.2; s.vy += (s.y - player.y) * 3.2;
      burst(s.x, s.y, "#7be495", 10);
      sfx.hit();
      if (s.hp <= 0) {
        s.dead = 25; state.slimesDown += 1; state.coins += 6;
        burst(s.x, s.y, "#b8f5c8", 26); sfx.coin();
        say("Slime splashed! +6 coins.", 2.2);
      }
    }
  }
}
function interact() {
  if (state.dialog) { state.dialog = null; return; }
  if (player.riding) {
    player.riding.x = player.x + 34; player.riding.y = player.y + 18;
    player.riding = null;
    say("You hop off the scooter.", 2);
    return;
  }
  for (const sc of SCOOTERS) {
    if (dist(player.x, player.y, sc.x, sc.y) < 64) {
      player.riding = sc; sfx.ride();
      say("Riding! WASD to drive, Shift to boost, E to hop off.", 3.5);
      return;
    }
  }
  const target = questTarget();
  if (target && dist(player.x, player.y, target.x, target.y) < 150) {
    const q = QUESTS[state.quest];
    if (!state.carrying) {
      state.carrying = true;
      state.dialog = { who: "Parcel taken", text: q.ask + "  (Deliver: " + q.item + " → " + lm(q.to).name + ")" };
      sfx.pickup();
    } else {
      state.carrying = false;
      state.coins += q.reward;
      state.questsDone += 1;
      state.quest += 1;
      state.dialog = { who: lm(q.to).name, text: q.done + "  (+" + q.reward + " coins)" };
      burst(player.x, player.y - 30, "#ffd166", 34);
      sfx.quest();
      if (state.quest >= QUESTS.length) {
        setTimeout(() => { state.mode = "win"; }, 1600);
      }
    }
    return;
  }
  for (const n of npcs) {
    if (dist(player.x, player.y, n.x, n.y) < 74) {
      state.dialog = { who: n.name, text: n.line };
      beep(740, 0.1, "sine", 0.03);
      return;
    }
  }
  say("Nothing to do here. Follow the gold arrow to your task.", 2.4);
}

/* ---------------- simulation ---------------- */
function inWater(x, y) {
  const lake = dist(x, y, 2420, 820) < 330;
  const bay = x > 3260 && y > 1500;
  return lake || bay;
}
function update(dt) {
  state.time += dt;
  state.dayT = (state.dayT + dt / 240) % 1;
  state.rain = Math.max(0, state.rain - dt * 0.02);
  if (Math.floor(state.time) % 75 === 0 && rng() < dt * 0.2) state.rain = 1;
  if (state.messageT > 0) state.messageT -= dt;
  player.swing = Math.max(0, player.swing - dt);
  player.hurt = Math.max(0, player.hurt - dt);

  let dx = (keys["d"] || keys["arrowright"] ? 1 : 0) - (keys["a"] || keys["arrowleft"] ? 1 : 0);
  let dy = (keys["s"] || keys["arrowdown"] ? 1 : 0) - (keys["w"] || keys["arrowup"] ? 1 : 0);
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  const sprint = (keys["shift"]) && player.stamina > 2 && (dx || dy);
  let speed = player.riding ? (sprint ? 560 : 400) : (sprint ? 330 : 215);
  if (!player.riding && inWater(player.x, player.y)) speed *= 0.45;
  if (sprint && !player.riding) player.stamina = Math.max(0, player.stamina - dt * 26);
  else player.stamina = Math.min(100, player.stamina + dt * 15);
  player.x = clamp(player.x + dx * speed * dt, 40, WORLD_W - 40);
  player.y = clamp(player.y + dy * speed * dt, 40, WORLD_H - 40);
  if (dx || dy) {
    player.angle = Math.atan2(dy, dx);
    if (dx) player.face = dx > 0 ? 1 : -1;
    player.walkPhase += dt * (player.riding ? 4 : sprint ? 13 : 9);
    if (player.riding && rng() < dt * 22) {
      particles.push({ x: player.x - dx * 30, y: player.y + 16, vx: -dx * 60, vy: -20, life: 0.5, color: "#d8cfc0", r: 3 });
    }
  }
  if (player.riding) { player.riding.x = player.x; player.riding.y = player.y; }
  player.hp = Math.min(100, player.hp + dt * 1.1);

  for (const n of npcs) {
    n.wait -= dt;
    if (n.wait <= 0) {
      const h = lm(n.home);
      n.tx = h.x + (rng() - 0.5) * 420; n.ty = h.y + (rng() - 0.5) * 300;
      n.wait = 3 + rng() * 5;
    }
    const d = dist(n.x, n.y, n.tx, n.ty);
    if (d > 8) { n.x += (n.tx - n.x) / d * 46 * dt; n.y += (n.ty - n.y) / d * 46 * dt; n.phase += dt * 7; }
  }
  for (const s of slimes) {
    if (s.dead > 0) { s.dead -= dt; if (s.dead <= 0) { s.hp = 3; s.x = clamp(s.x + 500, 100, WORLD_W - 100); } continue; }
    const d = dist(s.x, s.y, player.x, player.y);
    s.phase += dt * 5;
    if (d < 330 && d > 34) {
      s.x += (player.x - s.x) / d * 82 * dt;
      s.y += (player.y - s.y) / d * 82 * dt;
    } else {
      s.x += Math.sin(s.phase * 0.7) * 16 * dt;
      s.y += Math.cos(s.phase * 0.5) * 16 * dt;
    }
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.vx *= 0.86; s.vy *= 0.86;
    if (d < 40 && player.hurt <= 0 && !player.riding) {
      player.hp -= 9; player.hurt = 0.9; sfx.hurt();
      burst(player.x, player.y - 20, "#ff8a8a", 12);
      if (player.hp <= 0) {
        player.hp = 70; player.x = 520; player.y = 2140;
        say("You wake up at Clocktower Town, satchel intact.", 4);
      } else say("A marsh slime bonked you! Click or Space to swing.", 2.4);
    }
  }
  for (const sh of SHARDS) {
    if (!sh.got && dist(player.x, player.y, sh.x, sh.y) < 44) {
      sh.got = true; state.shards += 1; sfx.pickup();
      burst(sh.x, sh.y, "#ffe29a", 16);
      say("Lantern shard " + state.shards + " / 40 gathered.", 2.4);
    }
  }
  for (const c of CHESTS) {
    if (!c.got && dist(player.x, player.y, c.x, c.y) < 52) {
      c.got = true; state.chests += 1; state.coins += 60; sfx.coin();
      burst(c.x, c.y - 16, "#ffd166", 30);
      say("Treasure chest! +60 coins (" + state.chests + " / 6).", 3);
    }
  }
  for (const b of birds) {
    b.x += b.v * dt; b.phase += dt * 9;
    if (b.x > WORLD_W + 80) { b.x = -80; b.y = rng() * 1000; }
  }
  for (const c of clouds) {
    c.x += c.v * dt;
    if (c.x - c.s > WORLD_W) c.x = -c.s;
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  try {
    localStorage.setItem("lantern-vale-best", JSON.stringify({
      coins: Math.max(state.coins, Number(localStorage.getItem("lantern-vale-coins") || 0)),
    }));
  } catch (err) { /* storage optional */ }
}

/* ---------------- drawing helpers ---------------- */
function circle(x, y, r, fill) {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
}
function ellipse(x, y, rx, ry, fill) {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 6.2832); ctx.fill();
}
function rect(x, y, w, h, fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
function roundRect(x, y, w, h, r, fill) {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
}
function text(str, x, y, size, fill, align, weight) {
  ctx.fillStyle = fill;
  ctx.font = (weight || "bold") + " " + size + "px Georgia, serif";
  ctx.textAlign = align || "left";
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}
function shadowText(str, x, y, size, fill, align) {
  text(str, x + 2, y + 2, size, "rgba(10,18,30,0.55)", align);
  text(str, x, y, size, fill, align);
}
function nightAmount() {
  const t = state.dayT;
  if (t < 0.55) return 0;
  if (t < 0.68) return (t - 0.55) / 0.13;
  if (t < 0.9) return 1;
  return 1 - (t - 0.9) / 0.1;
}

function drawWorld(camX, camY) {
  const grad = ctx.createLinearGradient(0, -camY, 0, WORLD_H - camY);
  grad.addColorStop(0, "#b9cfae");
  grad.addColorStop(0.28, "#7fb56a");
  grad.addColorStop(0.72, "#69a95e");
  grad.addColorStop(1, "#8fbf6d");
  ctx.fillStyle = grad;
  ctx.fillRect(-camX, -camY, WORLD_W, WORLD_H);
  /* biome washes */
  ellipse(620 - camX, 380 - camY, 760, 470, "rgba(232,240,248,0.85)");
  ellipse(1500 - camX, 2150 - camY, 560, 360, "rgba(255,183,197,0.30)");
  ellipse(2550 - camX, 1350 - camY, 520, 380, "rgba(87,200,163,0.26)");
  ellipse(3150 - camX, 2180 - camY, 560, 380, "rgba(240,214,150,0.55)");
  ellipse(2050 - camX, 520 - camY, 560, 360, "rgba(155,123,234,0.20)");
  /* patchwork fields */
  const fieldCols = ["rgba(214,178,92,0.5)", "rgba(150,190,92,0.5)", "rgba(196,150,86,0.45)"];
  for (let i = 0; i < 26; i++) {
    const fx = ((i * 613) % 3200) + 160 - camX;
    const fy = 1250 + ((i * 397) % 1100) - camY;
    if (fx < -320 || fy < -220 || fx > VIEW_W + 320 || fy > VIEW_H + 220) continue;
    ctx.save(); ctx.translate(fx, fy); ctx.rotate((i % 5) * 0.12 - 0.2);
    rect(-150, -70, 300, 140, fieldCols[i % 3]);
    ctx.strokeStyle = "rgba(90,70,40,0.25)"; ctx.lineWidth = 2;
    for (let r = -60; r < 70; r += 18) { ctx.beginPath(); ctx.moveTo(-150, r); ctx.lineTo(150, r); ctx.stroke(); }
    ctx.restore();
  }
  /* water: lake, river, bay */
  ellipse(2420 - camX, 820 - camY, 340, 250, "#4f9fd8");
  ellipse(2420 - camX, 820 - camY, 300, 214, "#63b3e6");
  ctx.strokeStyle = "#63b3e6"; ctx.lineWidth = 74; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(2420 - camX, 1030 - camY);
  ctx.quadraticCurveTo(2280 - camX, 1500 - camY, 2620 - camX, 1960 - camY);
  ctx.quadraticCurveTo(2820 - camX, 2240 - camY, 3260 - camX, 2320 - camY);
  ctx.stroke();
  rect(3280 - camX, 1450 - camY, 340, 1150, "#4f9fd8");
  ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 3;
  for (let i = 0; i < 9; i++) {
    const wy = 1560 + i * 120 - camY;
    ctx.beginPath(); ctx.moveTo(3320 - camX, wy); ctx.lineTo(3560 - camX, wy + Math.sin(state.time + i) * 6); ctx.stroke();
  }
  /* roads: the lantern route */
  const drawRoad = (pts, width, color) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x - camX, y - camY) : ctx.moveTo(x - camX, y - camY));
    ctx.stroke();
  };
  drawRoad(ROUTE, 46, "#c9a86a");
  drawRoad(ROUTE, 36, "#dec084");
  for (const spur of SPURS) { drawRoad(spur, 34, "#c9a86a"); drawRoad(spur, 26, "#dec084"); }
  ctx.strokeStyle = "rgba(255,244,200,0.85)"; ctx.lineWidth = 4; ctx.setLineDash([26, 30]);
  ctx.beginPath();
  ROUTE.forEach(([x, y], i) => i ? ctx.lineTo(x - camX, y - camY) : ctx.moveTo(x - camX, y - camY));
  ctx.stroke(); ctx.setLineDash([]);
  /* bridge over the river */
  rect(2480 - camX, 1810 - camY, 210, 44, "#9a6b45");
  ctx.strokeStyle = "#6e4a2c"; ctx.lineWidth = 4;
  for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.moveTo(2496 + i * 26 - camX, 1810 - camY); ctx.lineTo(2496 + i * 26 - camX, 1854 - camY); ctx.stroke(); }
  /* flowers + rocks */
  for (const f of FLOWERS) {
    const x = f.x - camX, y = f.y - camY;
    if (x < -8 || y < -8 || x > VIEW_W + 8 || y > VIEW_H + 8) continue;
    circle(x, y, 3, f.c);
  }
  for (const r of ROCKS) {
    const x = r.x - camX, y = r.y - camY;
    if (x < -60 || y < -60 || x > VIEW_W + 60 || y > VIEW_H + 60) continue;
    ellipse(x, y + r.s * 0.3, r.s, r.s * 0.55, "#8d97a3");
    ellipse(x - r.s * 0.25, y, r.s * 0.6, r.s * 0.42, "#aab4bf");
  }
}

function drawHouse(h, camX, camY) {
  const x = h.x - camX, y = h.y - camY;
  if (x < -180 || y < -180 || x > VIEW_W + 180 || y > VIEW_H + 180) return;
  ellipse(x, y + h.h * 0.62, h.w * 0.62, 16, "rgba(30,50,30,0.25)");
  rect(x - h.w / 2, y - h.h / 2, h.w, h.h, h.wall);
  ctx.fillStyle = h.roof;
  ctx.beginPath();
  ctx.moveTo(x - h.w / 2 - 10, y - h.h / 2);
  ctx.lineTo(x, y - h.h / 2 - h.h * 0.72);
  ctx.lineTo(x + h.w / 2 + 10, y - h.h / 2);
  ctx.closePath(); ctx.fill();
  rect(x - 11, y + h.h / 2 - 36, 22, 36, "#6e4a2c");
  const lit = nightAmount() > 0.25;
  rect(x - h.w / 2 + 12, y - 8, 16, 16, lit ? "#ffd166" : "#9fd4e8");
  rect(x + h.w / 2 - 28, y - 8, 16, 16, lit ? "#ffd166" : "#9fd4e8");
}
function drawTree(t, camX, camY) {
  const x = t.x - camX, y = t.y - camY;
  if (x < -90 || y < -120 || x > VIEW_W + 90 || y > VIEW_H + 90) return;
  const sway = Math.sin(state.time * 1.3 + t.phase) * 2.4;
  ellipse(x, y + 6, 26 * t.s, 9 * t.s, "rgba(30,50,30,0.25)");
  rect(x - 4 * t.s, y - 26 * t.s, 8 * t.s, 30 * t.s, "#6e4a2c");
  const leaf = t.snowy ? "#dfeef7" : t.pink ? "#ff9eb8" : "#3e7d44";
  const leaf2 = t.snowy ? "#bcd9ea" : t.pink ? "#ffb7cb" : "#55a05a";
  circle(x + sway, y - 52 * t.s, 30 * t.s, leaf);
  circle(x - 20 * t.s + sway, y - 36 * t.s, 21 * t.s, leaf2);
  circle(x + 20 * t.s + sway, y - 38 * t.s, 22 * t.s, leaf2);
  if (t.pink) { circle(x - 10, y - 46 * t.s, 5, "#e84b7a"); circle(x + 13, y - 58 * t.s, 5, "#e84b7a"); }
}
function drawLandmark(l, camX, camY) {
  const x = l.x - camX, y = l.y - camY;
  if (x < -340 || y < -420 || x > VIEW_W + 340 || y > VIEW_H + 340) return;
  ellipse(x, y + 54, 120, 26, "rgba(30,50,30,0.25)");
  if (l.kind === "town") {
    rect(x - 42, y - 190, 84, 244, "#e8d9b8");
    ctx.fillStyle = "#b8543e";
    ctx.beginPath(); ctx.moveTo(x - 58, y - 190); ctx.lineTo(x, y - 272); ctx.lineTo(x + 58, y - 190); ctx.closePath(); ctx.fill();
    circle(x, y - 128, 34, "#fff7dd");
    ctx.strokeStyle = "#6e4a2c"; ctx.lineWidth = 5; ctx.stroke();
    const a = state.dayT * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = "#333"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x, y - 128); ctx.lineTo(x + Math.cos(a) * 24, y - 128 + Math.sin(a) * 24); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y - 128); ctx.lineTo(x + Math.cos(a * 12) * 16, y - 128 + Math.sin(a * 12) * 16); ctx.stroke();
    rect(x - 16, y + 4, 32, 50, "#6e4a2c");
  } else if (l.kind === "light") {
    for (let i = 0; i < 5; i++) {
      const w = 86 - i * 9;
      rect(x - w / 2, y + 54 - (i + 1) * 52, w, 52, i % 2 ? "#f4efe4" : "#e4573d");
    }
    rect(x - 26, y - 252, 52, 44, "#2e3a4a");
    circle(x, y - 230, 17, "#ffd166");
    ctx.fillStyle = "#2e3a4a";
    ctx.beginPath(); ctx.moveTo(x - 36, y - 252); ctx.lineTo(x, y - 296); ctx.lineTo(x + 36, y - 252); ctx.closePath(); ctx.fill();
    if (nightAmount() > 0.1) {
      const a = state.time * 0.55;
      ctx.fillStyle = "rgba(255,209,102,0.20)";
      ctx.beginPath(); ctx.moveTo(x, y - 230);
      ctx.lineTo(x + Math.cos(a) * 560, y - 230 + Math.sin(a) * 190);
      ctx.lineTo(x + Math.cos(a + 0.24) * 560, y - 230 + Math.sin(a + 0.24) * 190);
      ctx.closePath(); ctx.fill();
    }
  } else if (l.kind === "mill") {
    ctx.fillStyle = "#efe3c8";
    ctx.beginPath(); ctx.moveTo(x - 54, y + 54); ctx.lineTo(x - 30, y - 130); ctx.lineTo(x + 30, y - 130); ctx.lineTo(x + 54, y + 54); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#8a5a44";
    ctx.beginPath(); ctx.moveTo(x - 44, y - 130); ctx.lineTo(x, y - 186); ctx.lineTo(x + 44, y - 130); ctx.closePath(); ctx.fill();
    const a = state.time * 0.7;
    ctx.strokeStyle = "#f7ecd4"; ctx.lineWidth = 13; ctx.lineCap = "round";
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(x, y - 150);
      ctx.lineTo(x + Math.cos(a + i * Math.PI / 2) * 118, y - 150 + Math.sin(a + i * Math.PI / 2) * 118);
      ctx.stroke();
    }
    circle(x, y - 150, 13, "#6e4a2c");
    rect(x - 15, y + 8, 30, 46, "#6e4a2c");
  } else if (l.kind === "observ") {
    rect(x - 78, y - 60, 156, 114, "#cfc4e8");
    ellipse(x, y - 62, 86, 52, "#7a63b8");
    ctx.save(); ctx.translate(x + 26, y - 108); ctx.rotate(-0.6);
    rect(-14, -86, 28, 96, "#e8b04b"); rect(-19, -96, 38, 20, "#b8543e");
    ctx.restore();
    circle(x - 40, y - 6, 17, "#ffd166");
    rect(x - 14, y + 6, 28, 48, "#4a3a6e");
  } else if (l.kind === "harbor") {
    rect(x - 150, y + 30, 300, 26, "#9a6b45");
    for (let i = 0; i < 3; i++) {
      const bx = x - 110 + i * 105, bob = Math.sin(state.time * 1.6 + i * 2) * 4;
      ctx.fillStyle = ["#c96f4a", "#4a7a9e", "#7a9e4a"][i];
      ctx.beginPath();
      ctx.moveTo(bx - 42, y + 66 + bob); ctx.lineTo(bx + 42, y + 66 + bob);
      ctx.lineTo(bx + 26, y + 92 + bob); ctx.lineTo(bx - 26, y + 92 + bob);
      ctx.closePath(); ctx.fill();
      rect(bx - 3, y - 6 + bob, 6, 74, "#6e4a2c");
      ctx.fillStyle = "#fff7dd";
      ctx.beginPath(); ctx.moveTo(bx + 4, y - 2 + bob); ctx.lineTo(bx + 40, y + 58 + bob); ctx.lineTo(bx + 4, y + 58 + bob); ctx.closePath(); ctx.fill();
    }
    rect(x - 60, y - 96, 120, 126, "#f3e2c2");
    ctx.fillStyle = "#4a6b8a";
    ctx.beginPath(); ctx.moveTo(x - 74, y - 96); ctx.lineTo(x, y - 152); ctx.lineTo(x + 74, y - 96); ctx.closePath(); ctx.fill();
  } else if (l.kind === "orchard") {
    for (let i = 0; i < 5; i++) {
      const tx = x - 130 + i * 65, ty = y + (i % 2) * 34 - 16;
      rect(tx - 5, ty - 30, 10, 42, "#6e4a2c");
      circle(tx, ty - 62, 40, "#ff9eb8");
      circle(tx - 24, ty - 42, 26, "#ffb7cb");
      circle(tx + 24, ty - 44, 27, "#ff8fab");
      for (let f = 0; f < 5; f++) circle(tx - 24 + f * 12, ty - 52 + (f % 3) * 14, 6, "#e84b7a");
    }
    rect(x - 46, y + 26, 92, 30, "#b8543e");
    text("DRAGONFRUIT", x, y + 41, 15, "#fff7dd", "center");
  } else if (l.kind === "ruin") {
    for (let i = 0; i < 5; i++) {
      const cx = x - 120 + i * 60, ch = 90 + ((i * 47) % 90);
      rect(cx - 17, y + 54 - ch, 34, ch, "#b9c4bb");
      rect(cx - 23, y + 46 - ch, 46, 14, "#93a69b");
    }
    rect(x - 142, y - 128, 284, 24, "#93a69b");
    circle(x, y - 40, 30, "rgba(87,200,163,0.75)");
    circle(x, y - 40, 18, "#c8f5e2");
  } else if (l.kind === "shrine") {
    rect(x - 90, y + 20, 180, 34, "#d8e4ee");
    rect(x - 70, y - 14, 140, 34, "#e6eff7");
    for (const sx of [-58, 58]) rect(x + sx - 9, y - 118, 18, 108, "#b8543e");
    rect(x - 96, y - 140, 192, 24, "#b8543e");
    rect(x - 74, y - 104, 148, 16, "#8a3e2c");
    circle(x, y - 58, 27, "#e8b04b");
    circle(x, y - 58, 19, "#ffd166");
    rect(x - 4, y - 96, 8, 14, "#6e4a2c");
  }
  /* name plate */
  const label = l.name;
  ctx.font = "bold 19px Georgia, serif";
  const w = ctx.measureText(label).width + 30;
  roundRect(x - w / 2, y + 66, w, 32, 15, "rgba(16,26,42,0.72)");
  circle(x - w / 2 + 17, y + 82, 6, l.hue);
  text(label, x + 8, y + 83, 19, "#fff7dd", "center");
}

function drawPerson(x, y, opts) {
  const bob = Math.abs(Math.sin(opts.phase)) * 4;
  const legSwing = Math.sin(opts.phase) * 11;
  ellipse(x, y + 26, 24, 8, "rgba(30,50,30,0.30)");
  ctx.strokeStyle = opts.pants; ctx.lineWidth = 9; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x - 6, y + 4 - bob); ctx.lineTo(x - 6 + legSwing, y + 24); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 7, y + 4 - bob); ctx.lineTo(x + 7 - legSwing, y + 24); ctx.stroke();
  roundRect(x - 15, y - 34 - bob, 30, 42, 11, opts.coat);
  rect(x - 15, y - 6 - bob, 30, 7, opts.belt);
  ctx.strokeStyle = opts.coat; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(x - 14, y - 26 - bob); ctx.lineTo(x - 22, y - 2 - bob + legSwing * 0.5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 14, y - 26 - bob); ctx.lineTo(x + 22, y - 2 - bob - legSwing * 0.5); ctx.stroke();
  circle(x, y - 48 - bob, 15, opts.skin);
  ctx.fillStyle = opts.hair;
  ctx.beginPath(); ctx.arc(x, y - 52 - bob, 15, Math.PI, 0); ctx.fill();
  circle(x + opts.face * 6, y - 47 - bob, 2.4, "#26303c");
  if (opts.scarf) {
    roundRect(x - 13, y - 38 - bob, 26, 9, 4, opts.scarf);
    const flap = Math.sin(state.time * 6 + opts.phase) * 5;
    ctx.fillStyle = opts.scarf;
    ctx.beginPath();
    ctx.moveTo(x - opts.face * 10, y - 34 - bob);
    ctx.lineTo(x - opts.face * (34 + flap), y - 22 - bob + flap);
    ctx.lineTo(x - opts.face * 12, y - 18 - bob);
    ctx.closePath(); ctx.fill();
  }
  if (opts.parcel) {
    roundRect(x + 12, y - 30 - bob, 26, 22, 4, "#c99a5e");
    ctx.strokeStyle = "#8a5a2c"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x + 25, y - 30 - bob); ctx.lineTo(x + 25, y - 8 - bob); ctx.stroke();
  }
}
function drawScooter(x, y, angle, occupied) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ellipse(0, 16, 44, 11, "rgba(30,50,30,0.30)");
  circle(-30, 12, 13, "#26303c"); circle(-30, 12, 6, "#cfd8e2");
  circle(34, 12, 13, "#26303c"); circle(34, 12, 6, "#cfd8e2");
  ctx.fillStyle = "#e4573d";
  ctx.beginPath();
  ctx.moveTo(-36, 8); ctx.quadraticCurveTo(-8, -14, 22, -8);
  ctx.quadraticCurveTo(42, -4, 38, 10); ctx.lineTo(-30, 12);
  ctx.closePath(); ctx.fill();
  roundRect(-24, -20, 34, 11, 5, "#5a3a2c");
  ctx.strokeStyle = "#26303c"; ctx.lineWidth = 6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(30, -6); ctx.lineTo(40, -30); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(28, -32); ctx.lineTo(50, -32); ctx.stroke();
  circle(42, -18, 7, "#ffd166");
  ctx.restore();
  if (!occupied) shadowText("E · ride", x, y - 46, 16, "#ffffff", "center");
}
function drawSlime(s, camX, camY) {
  if (s.dead > 0) return;
  const x = s.x - camX, y = s.y - camY;
  if (x < -70 || y < -70 || x > VIEW_W + 70 || y > VIEW_H + 70) return;
  const squash = 1 + Math.sin(s.phase) * 0.14;
  ellipse(x, y + 16, 30 * squash, 9, "rgba(30,50,30,0.28)");
  ctx.fillStyle = "rgba(92,205,120,0.92)";
  ctx.beginPath(); ctx.ellipse(x, y, 30 * squash, 25 / squash, 0, Math.PI, 0); ctx.fill();
  rect(x - 30 * squash, y - 2, 60 * squash, 16, "rgba(92,205,120,0.92)");
  circle(x - 11, y - 12, 5, "#17351f"); circle(x + 11, y - 12, 5, "#17351f");
  circle(x - 9, y - 14, 1.8, "#fff"); circle(x + 13, y - 14, 1.8, "#fff");
  ctx.strokeStyle = "#17351f"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y - 2, 8, 0.25, Math.PI - 0.25); ctx.stroke();
  for (let i = 0; i < s.hp; i++) circle(x - 14 + i * 14, y - 42, 4.5, "#b8f5c8");
}
function drawEntities(camX, camY) {
  for (const h of HOUSES) drawHouse(h, camX, camY);
  const sortedTrees = TREES.filter((t) => t.y < player.y + 40);
  for (const t of sortedTrees) drawTree(t, camX, camY);
  for (const l of LANDMARKS) drawLandmark(l, camX, camY);
  for (const lamp of LAMPS) {
    const x = lamp.x - camX, y = lamp.y - camY;
    if (x < -40 || y < -70 || x > VIEW_W + 40 || y > VIEW_H + 40) continue;
    rect(x - 2, y - 34, 5, 38, "#4a3a2c");
    circle(x, y - 42, 8, nightAmount() > 0.15 ? "#ffd166" : "#e8dcc0");
    if (nightAmount() > 0.15) circle(x, y - 42, 22, "rgba(255,209,102,0.16)");
  }
  for (const sh of SHARDS) {
    if (sh.got) continue;
    const x = sh.x - camX, y = sh.y - camY + Math.sin(state.time * 3 + sh.x) * 5;
    if (x < -40 || y < -40 || x > VIEW_W + 40 || y > VIEW_H + 40) continue;
    ctx.save(); ctx.translate(x, y); ctx.rotate(state.time * 2 + sh.x);
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.moveTo(0, -15); ctx.lineTo(6, 0); ctx.lineTo(0, 15); ctx.lineTo(-6, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    circle(x, y, 20, "rgba(255,209,102,0.16)");
  }
  for (const c of CHESTS) {
    const x = c.x - camX, y = c.y - camY;
    if (x < -70 || y < -70 || x > VIEW_W + 70 || y > VIEW_H + 70) continue;
    roundRect(x - 27, y - 16, 54, 36, 7, c.got ? "#8a7a63" : "#9a6b45");
    roundRect(x - 27, y - 30, 54, 20, 9, c.got ? "#77684f" : "#b8543e");
    rect(x - 6, y - 18, 12, 16, "#ffd166");
  }
  for (const s of slimes) drawSlime(s, camX, camY);
  const npcCols = ["#7a4a63", "#4a6b8a", "#a34a6e", "#3e6e5e", "#b8543e", "#5e4a8a", "#e8eef5", "#6e5a3a"];
  npcs.forEach((n, i) => {
    const x = n.x - camX, y = n.y - camY;
    if (x < -70 || y < -90 || x > VIEW_W + 70 || y > VIEW_H + 70) return;
    drawPerson(x, y, {
      phase: n.phase, face: 1, coat: npcCols[i], pants: "#3a4356",
      belt: "#2c3444", skin: "#f2c49b", hair: ["#3a2a1c", "#6e4a2c", "#222", "#8a8a8a"][i % 4],
    });
    shadowText(n.name, x, y - 78, 15, "#ffffff", "center");
  });
  for (const sc of SCOOTERS) {
    if (player.riding === sc) continue;
    const x = sc.x - camX, y = sc.y - camY;
    if (x < -90 || y < -90 || x > VIEW_W + 90 || y > VIEW_H + 90) continue;
    drawScooter(x, y, 0.2, false);
  }
  /* quest beacon */
  const target = questTarget();
  if (target && state.mode !== "title") {
    const x = target.x - camX, y = target.y - camY;
    const pulse = 1 + Math.sin(state.time * 4) * 0.12;
    ctx.strokeStyle = "rgba(255,209,102,0.9)"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(x, y + 40, 92 * pulse, 30 * pulse, 0, 0, 6.2832); ctx.stroke();
    const bobY = y - 300 + Math.sin(state.time * 3.4) * 12;
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.moveTo(x, bobY + 42); ctx.lineTo(x - 24, bobY); ctx.lineTo(x + 24, bobY);
    ctx.closePath(); ctx.fill();
    shadowText(state.carrying ? "DELIVER" : "PARCEL", x, bobY - 22, 20, "#ffd166", "center");
  }
  /* player */
  const px = player.x - camX, py = player.y - camY;
  if (player.riding) {
    drawScooter(px, py + 8, player.angle, true);
    drawPerson(px, py - 26, {
      phase: 0, face: player.face, coat: "#2e7d8a", pants: "#33415c",
      belt: "#8a5a2c", skin: "#f2c49b", hair: "#3a2a1c", scarf: "#ffd166",
      parcel: state.carrying,
    });
  } else {
    if (player.hurt > 0.55) circle(px, py - 22, 40, "rgba(255,90,90,0.30)");
    drawPerson(px, py, {
      phase: player.walkPhase, face: player.face, coat: "#2e7d8a", pants: "#33415c",
      belt: "#8a5a2c", skin: "#f2c49b", hair: "#3a2a1c", scarf: "#ffd166",
      parcel: state.carrying,
    });
    if (player.swing > 0) {
      const a = player.angle + (0.28 - player.swing) / 0.28 * 2.2 - 1.1;
      ctx.strokeStyle = "#e8eef5"; ctx.lineWidth = 6; ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(a) * 26, py - 22 + Math.sin(a) * 26);
      ctx.lineTo(px + Math.cos(a) * 74, py - 22 + Math.sin(a) * 74);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.lineWidth = 16;
      ctx.beginPath(); ctx.arc(px, py - 22, 58, a - 0.5, a); ctx.stroke();
    }
  }
  for (const t of TREES) if (t.y >= player.y + 40) drawTree(t, camX, camY);
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life, 0, 1);
    circle(p.x - camX, p.y - camY, p.r, p.color);
  }
  ctx.globalAlpha = 1;
  for (const b of birds) {
    const x = b.x - camX, y = b.y - camY + Math.sin(b.phase * 0.4) * 8;
    if (x < -40 || y < -40 || x > VIEW_W + 40 || y > VIEW_H + 40) continue;
    const flap = Math.sin(b.phase) * 7;
    ctx.strokeStyle = "rgba(38,48,60,0.8)"; ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - 13, y - flap); ctx.quadraticCurveTo(x, y + 4, x, y);
    ctx.quadraticCurveTo(x, y + 4, x + 13, y - flap);
    ctx.stroke();
  }
  for (const c of clouds) {
    const x = c.x - camX, y = c.y - camY;
    if (x < -c.s * 2 || y < -160 || x > VIEW_W + c.s * 2 || y > VIEW_H + 160) continue;
    ctx.globalAlpha = 0.16;
    ellipse(x, y, c.s, c.s * 0.32, "#ffffff");
    ellipse(x - c.s * 0.4, y + 12, c.s * 0.6, c.s * 0.24, "#ffffff");
    ctx.globalAlpha = 1;
  }
}

function drawMinimap() {
  const mw = 252, mh = 182, mx = VIEW_W - mw - 18, my = 18;
  roundRect(mx - 6, my - 6, mw + 12, mh + 12, 16, "rgba(13,22,38,0.78)");
  ctx.save();
  ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 12); ctx.clip();
  rect(mx, my, mw, mh, "#5e9e57");
  ellipse(mx + 2420 / WORLD_W * mw, my + 820 / WORLD_H * mh, 26, 18, "#63b3e6");
  rect(mx + 3280 / WORLD_W * mw, my + 1450 / WORLD_H * mh, 24, 82, "#63b3e6");
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 3; ctx.lineJoin = "round";
  ctx.beginPath();
  ROUTE.forEach(([x, y], i) => {
    const px = mx + x / WORLD_W * mw, py = my + y / WORLD_H * mh;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  });
  ctx.stroke();
  for (const l of LANDMARKS) {
    circle(mx + l.x / WORLD_W * mw, my + l.y / WORLD_H * mh, 4.5, l.hue);
  }
  const target = questTarget();
  if (target) {
    const tx = mx + target.x / WORLD_W * mw, ty = my + target.y / WORLD_H * mh;
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(tx, ty, 9 + Math.sin(state.time * 5) * 2.5, 0, 6.2832); ctx.stroke();
  }
  const px = mx + player.x / WORLD_W * mw, py = my + player.y / WORLD_H * mh;
  circle(px, py, 6, "#ffffff");
  circle(px, py, 4, "#e4573d");
  ctx.restore();
  text("LANTERN VALE · M map", mx + mw / 2, my + mh + 24, 15, "#fff7dd", "center");
}
function bar(x, y, w, frac, color, label) {
  roundRect(x, y, w, 17, 8, "rgba(13,22,38,0.72)");
  if (frac > 0.01) roundRect(x + 2, y + 2, (w - 4) * clamp(frac, 0, 1), 13, 6, color);
  text(label, x + 10, y + 9, 13, "#ffffff");
}
function drawHUD() {
  roundRect(16, 16, 430, 128, 16, "rgba(13,22,38,0.74)");
  shadowText("Lantern Vale Courier", 34, 42, 25, "#ffd166");
  const target = questTarget();
  if (target) {
    const q = QUESTS[state.quest];
    const d = Math.round(dist(player.x, player.y, target.x, target.y) / 10);
    text((state.carrying ? "Deliver " + q.item : "Collect " + q.item), 34, 74, 18, "#ffffff");
    text("→ " + target.name + " · " + d + " m · reward " + q.reward, 34, 100, 17, "#bfe3ff");
    text("Task " + (state.quest + 1) + " / " + QUESTS.length, 34, 126, 15, "#ffd9a0");
  } else {
    text("All parcels delivered — free-roam the vale!", 34, 78, 18, "#ffffff");
    text("Shards, chests and slimes remain.", 34, 104, 16, "#bfe3ff");
  }
  bar(16, 156, 210, player.hp / 100, "#e4573d", "HP " + Math.ceil(player.hp));
  bar(16, 180, 210, player.stamina / 100, "#57c8a3", "Stamina");
  roundRect(16, 206, 330, 40, 12, "rgba(13,22,38,0.72)");
  text("◉ " + state.coins + " coins   ◆ " + state.shards + "/40 shards   ▣ " + state.chests + "/6", 30, 227, 17, "#fff7dd");
  /* compass + route arrow */
  if (target) {
    const a = Math.atan2(target.y - player.y, target.x - player.x);
    const cx = VIEW_W / 2, cy = 58;
    circle(cx, cy, 34, "rgba(13,22,38,0.72)");
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
    ctx.fillStyle = "#ffd166";
    ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(-8, -11); ctx.lineTo(-2, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill();
    ctx.restore();
    text("N", cx, cy - 46, 15, "#ffffff", "center");
  }
  const clockNames = ["Morning", "Midday", "Afternoon", "Dusk", "Night", "Dawn"];
  const clockName = clockNames[Math.floor(state.dayT * 6) % 6];
  roundRect(VIEW_W - 270, VIEW_H - 52, 252, 36, 12, "rgba(13,22,38,0.70)");
  text(clockName + (state.rain > 0.2 ? " · rain" : "") + (player.riding ? " · riding" : " · on foot"),
    VIEW_W - 144, VIEW_H - 33, 16, "#fff7dd", "center");
  roundRect(16, VIEW_H - 52, 640, 36, 12, "rgba(13,22,38,0.62)");
  text("WASD move · Shift sprint/boost · E talk/ride/deliver · Click/Space sword · M map · H help · N sound",
    30, VIEW_H - 33, 15.5, "#e8eef5");
  if (state.messageT > 0 && state.message) {
    ctx.font = "bold 20px Georgia, serif";
    const w = Math.min(980, ctx.measureText(state.message).width + 48);
    roundRect(VIEW_W / 2 - w / 2, VIEW_H - 118, w, 46, 14, "rgba(13,22,38,0.84)");
    text(state.message, VIEW_W / 2, VIEW_H - 94, 20, "#fff7dd", "center");
  }
  if (state.dialog) {
    roundRect(190, VIEW_H - 238, VIEW_W - 380, 104, 18, "rgba(20,30,50,0.94)");
    ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(190, VIEW_H - 238, VIEW_W - 380, 104, 18); ctx.stroke();
    text(state.dialog.who, 224, VIEW_H - 206, 23, "#ffd166");
    ctx.font = "20px Georgia, serif"; ctx.fillStyle = "#ffffff"; ctx.textAlign = "left";
    const words = state.dialog.text.split(" ");
    let line = "", ly = VIEW_H - 172;
    for (const word of words) {
      if (ctx.measureText(line + word).width > VIEW_W - 470) {
        ctx.fillText(line, 224, ly); ly += 27; line = "";
      }
      line += word + " ";
    }
    ctx.fillText(line, 224, ly);
    text("E · close", VIEW_W - 250, VIEW_H - 152, 15, "#bfe3ff");
  }
  drawMinimap();
}
function drawFullMap() {
  rect(0, 0, VIEW_W, VIEW_H, "rgba(10,18,32,0.88)");
  const mw = 980, mh = 600, mx = (VIEW_W - mw) / 2, my = 66;
  roundRect(mx - 10, my - 10, mw + 20, mh + 20, 20, "#e9dcbc");
  ctx.save();
  ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 14); ctx.clip();
  const g = ctx.createLinearGradient(0, my, 0, my + mh);
  g.addColorStop(0, "#b9cfae"); g.addColorStop(0.5, "#7fb56a"); g.addColorStop(1, "#8fbf6d");
  ctx.fillStyle = g; ctx.fillRect(mx, my, mw, mh);
  ellipse(mx + 620 / WORLD_W * mw, my + 380 / WORLD_H * mh, 200, 108, "rgba(232,240,248,0.9)");
  ellipse(mx + 2420 / WORLD_W * mw, my + 820 / WORLD_H * mh, 92, 58, "#63b3e6");
  rect(mx + 3280 / WORLD_W * mw, my + 1450 / WORLD_H * mh, 88, 266, "#63b3e6");
  ctx.strokeStyle = "#c9a86a"; ctx.lineWidth = 9; ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.beginPath();
  ROUTE.forEach(([x, y], i) => {
    const px = mx + x / WORLD_W * mw, py = my + y / WORLD_H * mh;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  });
  ctx.stroke();
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 4; ctx.setLineDash([12, 10]);
  ctx.stroke(); ctx.setLineDash([]);
  for (const l of LANDMARKS) {
    const x = mx + l.x / WORLD_W * mw, y = my + l.y / WORLD_H * mh;
    circle(x, y, 11, l.hue);
    ctx.strokeStyle = "#26303c"; ctx.lineWidth = 2.5; ctx.stroke();
    shadowText(l.name, x, y - 24, 18, "#26303c", "center");
  }
  const px = mx + player.x / WORLD_W * mw, py = my + player.y / WORLD_H * mh;
  circle(px, py, 10, "#ffffff"); circle(px, py, 7, "#e4573d");
  shadowText("YOU", px, py + 24, 16, "#e4573d", "center");
  const target = questTarget();
  if (target) {
    const tx = mx + target.x / WORLD_W * mw, ty = my + target.y / WORLD_H * mh;
    ctx.strokeStyle = "#b8543e"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(tx, ty, 22 + Math.sin(state.time * 5) * 4, 0, 6.2832); ctx.stroke();
  }
  ctx.restore();
  shadowText("Map of Lantern Vale — the gold lantern route", VIEW_W / 2, 36, 30, "#ffd166", "center");
  text("M or Esc to return · red ring = current task · scooters wait at town gates", VIEW_W / 2, VIEW_H - 26, 18, "#e8eef5", "center");
}
function panel(title, lines, foot) {
  rect(0, 0, VIEW_W, VIEW_H, "rgba(10,18,32,0.62)");
  roundRect(290, 96, 700, 528, 26, "rgba(17,28,48,0.94)");
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(290, 96, 700, 528, 26); ctx.stroke();
  shadowText(title, VIEW_W / 2, 158, 44, "#ffd166", "center");
  lines.forEach((line, i) => text(line, VIEW_W / 2, 222 + i * 40, 21, "#f4efe4", "center", "normal"));
  text(foot, VIEW_W / 2, 578, 19, "#bfe3ff", "center");
}
function drawTitle() {
  panel("✦ Lantern Vale ✦", [
    "An open-world courier adventure across one wide valley.",
    "Cross it on foot or by scooter along the gold lantern route.",
    "Eight landmarks · six parcels · forty lantern shards · six chests.",
    "",
    "WASD / arrows — move        Shift — sprint or boost",
    "E — talk, take & deliver parcels, ride a scooter",
    "Click / Space — sword swing      M — full map      H — help",
    "",
    "Follow the gold arrow. The vale is yours to roam.",
  ], "Click or press Enter to begin your rounds");
}
function drawHelp() {
  panel("Courier's Handbook", [
    "Your task card (top left) names the parcel and its destination.",
    "The compass arrow and minimap always point along your route.",
    "Scooters wait at town gates — press E beside one to ride.",
    "Marsh slimes bonk walkers; a sword swing sends them splashing.",
    "Lantern shards and chests hide off the road, in every biome.",
    "Day turns to night: lamps light, windows glow, the lighthouse sweeps.",
    "Talk to villagers with E — each knows one useful thing.",
    "",
    "Deliver all six parcels to ring the Snowcap bell.",
  ], "H or Esc to return to the vale");
}
function drawWin() {
  const mins = Math.floor(state.time / 60), secs = Math.floor(state.time % 60);
  panel("🔔 The Bell Rings! 🔔", [
    "All six parcels delivered across Lantern Vale.",
    "",
    "Coins earned: " + state.coins,
    "Lantern shards: " + state.shards + " / 40",
    "Treasure chests: " + state.chests + " / 6",
    "Slimes splashed: " + state.slimesDown,
    "Time on the road: " + mins + "m " + String(secs).padStart(2, "0") + "s",
    "",
    "The vale keeps its lanterns lit for you, courier.",
  ], "Press R to ride again");
}
function drawWeatherAndNight() {
  const night = nightAmount();
  if (night > 0) {
    rect(0, 0, VIEW_W, VIEW_H, "rgba(12,20,52," + (night * 0.42).toFixed(3) + ")");
    if (night > 0.5) {
      for (let i = 0; i < 90; i++) {
        const sx = (i * 173) % VIEW_W, sy = (i * 97) % 330;
        circle(sx, sy, 1.6, "rgba(255,255,255," + (0.35 + (i % 5) * 0.12) + ")");
      }
      circle(VIEW_W - 120, 84, 30, "#f4efe4");
      circle(VIEW_W - 132, 76, 26, "rgba(12,20,52,0.55)");
    }
  }
  if (state.dayT > 0.5 && state.dayT < 0.68) {
    rect(0, 0, VIEW_W, VIEW_H, "rgba(255,140,70,0.13)");
  }
  if (state.rain > 0.15) {
    ctx.strokeStyle = "rgba(180,215,245,0.55)"; ctx.lineWidth = 2; ctx.lineCap = "round";
    for (let i = 0; i < 130; i++) {
      const rx = (i * 89 + state.time * 420) % (VIEW_W + 60) - 30;
      const ry = (i * 61 + state.time * 760) % (VIEW_H + 40) - 20;
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 7, ry + 22); ctx.stroke();
    }
  }
}
function render() {
  const camX = clamp(player.x - VIEW_W / 2, 0, WORLD_W - VIEW_W);
  const camY = clamp(player.y - VIEW_H / 2, 0, WORLD_H - VIEW_H);
  drawWorld(camX, camY);
  drawEntities(camX, camY);
  drawWeatherAndNight();
  if (state.mode === "map") drawFullMap();
  else if (state.mode === "title") { drawHUD(); drawTitle(); }
  else if (state.mode === "help") { drawHUD(); drawHelp(); }
  else if (state.mode === "win") { drawHUD(); drawWin(); }
  else drawHUD();
}
/* screenshot presets: real scenes of the game's own code */
if (SHOT) {
  state.mode = "play";
  if (SHOT === "cover") {
    player.x = 700; player.y = 1960; state.dayT = 0.34;
    state.carrying = true; state.coins = 125; state.shards = 9;
    player.riding = SCOOTERS[0];
    say("Deliver a sack of clockwork gears to the Windmill of Brine.", 99);
  } else if (SHOT === "map") {
    player.x = 1750; player.y = 1480; state.mode = "map";
    state.carrying = true; state.quest = 2; state.coins = 240; state.shards = 17;
  } else if (SHOT === "harbor") {
    player.x = 3050; player.y = 2050; state.dayT = 0.6;
    state.quest = 3; state.carrying = true; state.coins = 310; state.shards = 23;
    say("Brine Harbor at dusk — the lighthouse road runs north.", 99);
  } else if (SHOT === "night") {
    player.x = 760; player.y = 520; state.dayT = 0.8;
    state.quest = 5; state.carrying = true; state.coins = 520; state.shards = 34;
    say("Snowcap Shrine under the lantern moon. One last delivery.", 99);
  }
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.mode === "play") update(dt);
  else {
    state.time += dt;
    for (const c of clouds) { c.x += c.v * dt; if (c.x - c.s > WORLD_W) c.x = -c.s; }
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
