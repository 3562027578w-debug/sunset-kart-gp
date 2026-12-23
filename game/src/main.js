// Sunset Kart GP — Coral Bay Circuit.
// Eight karts, three laps, item crates, drifting and a finish you can cross
// first. Hand-rolled 3D: the spline track is projected segment by segment
// onto a 2D canvas, karts are drawn as shaded polygon sprites sorted by
// depth. No libraries, no network, everything below is the whole game.
import { N, HALF_W, pts, sampleAt, pointAt, dsWrap, IDX_PER_METRE } from './track.js';
import { audioStart, engineSound, beep, pickupSound, boostSound, spinSound, coinSound, finishSound } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W * DPR; canvas.height = H * DPR;
}
addEventListener('resize', resize); resize();

const shot = new URLSearchParams(location.search).get('shot');
const LAPS = 3;
const RACERS = [
  { name: 'YOU',   color: '#ffcf3f', trim: '#e63b2e', skill: 1 },
  { name: 'NOVA',  color: '#e63b8f', trim: '#7b2ff7', skill: 0.985 },
  { name: 'PIP',   color: '#2ec4b6', trim: '#0b6e63', skill: 0.972 },
  { name: 'BRAM',  color: '#4a90e2', trim: '#173a6b', skill: 0.965 },
  { name: 'TILLY', color: '#ff8c42', trim: '#a63d00', skill: 0.955 },
  { name: 'WREN',  color: '#7bc950', trim: '#2e6b1e', skill: 0.945 },
  { name: 'ODO',   color: '#9b7ede', trim: '#4b2a85', skill: 0.935 },
  { name: 'JOSS',  color: '#e8e3d8', trim: '#5a5348', skill: 0.925 },
];
const ITEMS = [
  { id: 'turbo',  label: 'TURBO BERRY', icon: '▲', color: '#ff5a3c' },
  { id: 'bubble', label: 'BUBBLE SHIELD', icon: '●', color: '#54c8ff' },
  { id: 'slick',  label: 'SOAP SLICK', icon: '◆', color: '#b8f135' },
  { id: 'magnet', label: 'COIN MAGNET', icon: '◎', color: '#ffd23f' },
];

// ---------- race state ----------
let state = 'title';            // title | countdown | race | finished
let countT = 0, raceT = 0, msg = '', msgT = 0, shake = 0;
let karts = [], crates = [], coins = [], slicks = [], particles = [];
const keys = {};
let touchSteer = 0, touchGas = false;

function gridSlot(i) {          // staggered 2-wide grid behind the line
  return { s: -14 - i * 5.5, lat: (i % 2 ? 3.1 : -3.1) };
}
function resetRace() {
  karts = RACERS.map((r, i) => {
    const g = gridSlot(i === 0 ? 5 : i - 1 + (i > 5 ? 1 : 0)); // player starts 6th
    return { ...r, idx: i, s: g.s, lat: g.lat, speed: 0, steer: 0, drift: 0,
             item: null, boost: 0, shield: 0, spin: 0, coins: 0, lap: 1,
             total: g.s, finished: false, wobble: Math.random() * 9, aiItemT: 4 + i };
  });
  crates = [];
  for (const base of [90, 300, 505, 715]) for (const lat of [-3.6, 0, 3.6])
    crates.push({ s: base + (lat === 0 ? 4 : 0), lat, taken: 0, spin: Math.random() * 6 });
  coins = [];
  for (const base of [160, 390, 610, 820]) for (let j = 0; j < 6; j++)
    coins.push({ s: base + j * 5, lat: Math.sin(j * 0.9) * 3.4, taken: false });
  slicks = []; particles = []; raceT = 0; msg = ''; msgT = 0;
}
const player = () => karts[0];
function positionOf(k) {
  return 1 + karts.filter(o => o !== k && o.total > k.total).length;
}
function showMsg(text, secs = 2.2) { msg = text; msgT = secs; status.textContent = text; }

// ---------- input ----------
addEventListener('keydown', e => {
  keys[e.code] = true; audioStart();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (state === 'title' && (e.code === 'Enter' || e.code === 'Space')) startCountdown();
  else if (state === 'finished' && e.code === 'Enter') { resetRace(); state = 'title'; }
  else if (state === 'race' && (e.code === 'Space' || e.code === 'KeyE')) useItem(player());
  if (e.code === 'KeyR' && state === 'race') resetToTrack(player());
});
addEventListener('keyup', e => keys[e.code] = false);
canvas.addEventListener('pointerdown', e => {
  audioStart();
  if (state === 'title') { startCountdown(); return; }
  if (state === 'finished') { resetRace(); state = 'title'; return; }
  touchGas = true; touchSteer = e.clientX < W / 2 ? -1 : 1;
});
canvas.addEventListener('pointerup', () => { touchGas = false; touchSteer = 0; });
function startCountdown() { resetRace(); state = 'countdown'; countT = 3.6; showMsg('', 0); }
function resetToTrack(k) { k.lat = 0; k.speed = Math.min(k.speed, 12); k.spin = 0; }

// ---------- items ----------
function grantItem(k) {
  const pos = positionOf(k);
  const pool = pos <= 2 ? [0, 1, 2, 1] : pos <= 5 ? [0, 0, 1, 3] : [0, 0, 0, 3];
  k.item = ITEMS[pool[Math.floor(Math.random() * pool.length)]];
  if (k.idx === 0) { pickupSound(); showMsg(k.item.label + ' — SPACE TO USE', 1.6); }
}
function useItem(k) {
  if (!k.item || k.spin > 0) return;
  const id = k.item.id; k.item = null;
  if (id === 'turbo') { k.boost = 2.3; if (k.idx === 0) boostSound(); }
  if (id === 'bubble') k.shield = 9;
  if (id === 'slick') slicks.push({ s: k.s - 9, lat: k.lat, life: 25, owner: k.idx });
  if (id === 'magnet') { k.coins = Math.min(10, k.coins + 5); k.boost = Math.max(k.boost, 0.9); }
}

// ---------- simulation ----------
function stepKart(k, dt) {
  const here = sampleAt(k.s);
  const offTrack = Math.abs(k.lat) > HALF_W + 0.4;
  let top = 37 * k.skill + k.coins * 0.22 + (k.boost > 0 ? 13 : 0);
  if (offTrack) top = Math.min(top, 17);
  if (k.spin > 0) { k.spin -= dt; top = 6; }
  let accel = 0, steerIn = 0;
  if (k.idx === 0) {
    if (keys.ArrowUp || keys.KeyW || touchGas) accel = 17;
    if (keys.ArrowDown || keys.KeyS) accel = k.speed > 1 ? -26 : -8;
    if (keys.ArrowLeft || keys.KeyA) steerIn -= 1;
    if (keys.ArrowRight || keys.KeyD) steerIn += 1;
    steerIn += touchSteer;
    const drifting = (keys.ShiftLeft || keys.ShiftRight) && steerIn !== 0 && k.speed > 19 && !offTrack;
    k.drift += ((drifting ? steerIn : 0) - k.drift) * Math.min(1, dt * 6);
    if (drifting) spawnSparks(k);
    else if (Math.abs(k.drift) > 0.55 && k.speed > 19) { k.boost = Math.max(k.boost, 0.85); k.drift = 0; }
  } else {
    // AI: chase a racing line that clips apexes, rubber-band gently.
    const ahead = sampleAt(k.s + 46);
    const line = Math.max(-4.6, Math.min(4.6, -ahead.curve * 26 + Math.sin(raceT * 0.35 + k.wobble) * 1.3));
    steerIn = Math.max(-1, Math.min(1, (line - k.lat) * 0.32));
    const gap = player().total - k.total;
    top *= 1 + Math.max(-0.035, Math.min(0.05, gap * 0.00035));
    top *= 1 - Math.min(0.34, Math.abs(here.curve) * 1.15);
    accel = 16.5;
    k.aiItemT -= dt;
    if (k.item && k.aiItemT <= 0) { useItem(k); k.aiItemT = 5 + Math.random() * 6; }
    if (Math.abs(here.curve) > 0.16 && k.speed > 24) k.drift = Math.sign(-here.curve) * 0.8;
    else k.drift *= 0.92;
  }
  k.steer += (steerIn - k.steer) * Math.min(1, dt * 8);
  k.speed += accel * dt;
  k.speed -= k.speed * (accel > 0 ? 0.12 : 0.55) * dt;         // drag / coast
  if (k.speed > top) k.speed = Math.max(top, k.speed - 22 * dt);
  k.speed = Math.max(-7, k.speed);
  const latRate = k.steer * (4.5 + Math.abs(k.speed) * 0.34) * (k.spin > 0 ? 0.15 : 1);
  k.lat += latRate * dt + here.curve * k.speed * k.speed * 0.0035 * dt * 10;
  k.lat = Math.max(-13, Math.min(13, k.lat));
  const prevTotal = k.total;
  k.s += k.speed * IDX_PER_METRE * dt;
  k.total += k.speed * IDX_PER_METRE * dt;
  k.boost = Math.max(0, k.boost - dt); k.shield = Math.max(0, k.shield - dt);
  // lap crossing (total counts samples from the grid, line at total 0)
  const lapNow = Math.floor(k.total / N) + 1;
  if (lapNow > k.lap) {
    k.lap = lapNow;
    if (k.idx === 0 && !k.finished) {
      if (k.lap === LAPS) showMsg('FINAL LAP!', 2.4);
      else if (k.lap <= LAPS) showMsg('LAP ' + k.lap + ' / ' + LAPS, 2);
    }
  }
  if (!k.finished && k.total >= LAPS * N) {
    k.finished = true; k.finishPos = 1 + karts.filter(o => o.finished && o !== k).length;
    if (k.idx === 0) {
      state = 'finished'; finishSound(); spawnConfetti();
      showMsg(k.finishPos === 1 ? 'YOU WIN THE CORAL BAY CUP!' : 'FINISHED P' + k.finishPos, 99);
    }
  }
  void prevTotal;
}
function spawnSparks(k) {
  const p = pointAt(k.s - 2, k.lat, 0.25);
  for (let i = 0; i < 2; i++) particles.push({ x: p.x, y: p.y, z: p.z,
    vx: (Math.random() - 0.5) * 4, vy: 1 + Math.random() * 2.4, vz: (Math.random() - 0.5) * 4,
    life: 0.4, color: Math.random() < 0.5 ? '#ffd23f' : '#54c8ff', size: 0.16 });
}
function spawnConfetti() {
  const p = pointAt(player().s + 6, player().lat, 5);
  const cols = ['#ff5a3c', '#ffd23f', '#2ec4b6', '#e63b8f', '#54c8ff'];
  for (let i = 0; i < 130; i++) particles.push({ x: p.x + (Math.random() - 0.5) * 16,
    y: p.y + Math.random() * 5, z: p.z + (Math.random() - 0.5) * 16,
    vx: (Math.random() - 0.5) * 3, vy: -1 - Math.random() * 2, vz: (Math.random() - 0.5) * 3,
    life: 2.6 + Math.random(), color: cols[i % cols.length], size: 0.3, confetti: true });
}
function interact(dt) {
  for (const k of karts) {
    for (const c of crates) {
      if (c.taken > 0 || k.item) continue;
      if (Math.abs(dsWrap(k.s, c.s)) < 2.6 && Math.abs(k.lat - c.lat) < 1.9) {
        c.taken = 9; grantItem(k);
      }
    }
    for (const c of coins) {
      if (c.taken) continue;
      if (Math.abs(dsWrap(k.s, c.s)) < 2.4 && Math.abs(k.lat - c.lat) < 1.7) {
        c.taken = true; k.coins = Math.min(10, k.coins + 1);
        if (k.idx === 0) coinSound();
      }
    }
    for (const sl of slicks) {
      if (sl.owner === k.idx || k.spin > 0) continue;
      if (Math.abs(dsWrap(k.s, sl.s)) < 2.2 && Math.abs(k.lat - sl.lat) < 1.6) {
        if (k.shield > 0) { k.shield = 0; sl.life = 0; }
        else { k.spin = 1.5; k.speed *= 0.35; if (k.idx === 0) { spinSound(); shake = 0.5; showMsg('SOAP SLICK!', 1.4); } }
      }
    }
  }
  for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
    const a = karts[i], b = karts[j];
    if (Math.abs(a.total - b.total) < 4.4 && Math.abs(a.lat - b.lat) < 1.9) {
      const push = (a.lat < b.lat ? -1 : 1) * dt * 5;
      a.lat += push; b.lat -= push;
      if (a.speed > b.speed) a.speed = Math.max(b.speed, a.speed - 14 * dt);
      else b.speed = Math.max(a.speed, b.speed - 14 * dt);
      if (a.idx === 0 || b.idx === 0) shake = Math.max(shake, 0.18);
    }
  }
  for (const c of crates) c.taken = Math.max(0, c.taken - dt);
  for (const sl of slicks) sl.life -= dt;
  slicks = slicks.filter(s => s.life > 0);
}
function step(dt) {
  msgT = Math.max(0, msgT - dt); shake = Math.max(0, shake - dt * 1.6);
  for (const p of particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (!p.confetti) p.vy -= 7 * dt; }
  particles = particles.filter(p => p.life > 0);
  if (state === 'countdown') {
    const before = Math.ceil(countT); countT -= dt;
    if (Math.ceil(countT) !== before && countT > 0) beep(false);
    if (countT <= 0) { state = 'race'; beep(true); showMsg('GO!', 1.1); }
    return;
  }
  if (state !== 'race' && state !== 'finished') return;
  raceT += dt;
  for (const k of karts) if (!(state === 'finished' && k.idx === 0)) stepKart(k, dt);
  interact(dt);
  const p = player();
  if (Math.abs(p.lat) > HALF_W + 0.4 && p.speed > 12) shake = Math.max(shake, 0.22);
  engineSound(Math.abs(p.speed) / 50, state === 'race');
}

// ---------- 3D projection ----------
let cam = null;
function makeCamera() {
  const p = player();
  let back = 8.5, height = 4.6, ahead = 30;
  if (state === 'title' || shot === 'grid') { back = 26; height = 11; ahead = 8; }
  if (shot === 'finish') { back = 10; height = 5.4; ahead = 22; }
  const eye = pointAt(p.s - back, p.lat * 0.55, height);
  const look = pointAt(p.s + ahead, p.lat * 0.75, 1.1);
  let fx = look.x - eye.x, fy = look.y - eye.y, fz = look.z - eye.z;
  const fm = Math.hypot(fx, fy, fz); fx /= fm; fy /= fm; fz /= fm;
  let rx = -fz, rz = fx; const rm = Math.hypot(rx, rz) || 1; rx /= rm; rz /= rm;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  cam = { eye, fx, fy, fz, rx, rz, ux, uy, uz, focal: H * 1.05 };
}
function project(x, y, z) {
  const dx = x - cam.eye.x, dy = y - cam.eye.y, dz = z - cam.eye.z;
  const cz = dx * cam.fx + dy * cam.fy + dz * cam.fz;
  if (cz < 1.2) return null;
  const cx = dx * cam.rx + dz * cam.rz;
  const cy = dx * cam.ux + dy * cam.uy + dz * cam.uz;
  return { x: W / 2 + cx / cz * cam.focal, y: H * 0.52 - cy / cz * cam.focal,
           scale: cam.focal / cz, depth: cz };
}
const projP = (s, lat, lift = 0) => { const p = pointAt(s, lat, lift); return project(p.x, p.y, p.z); };
function quad(a, b, c, d, fill) {
  if (!a || !b || !c || !d) return;
  ctx.fillStyle = fill; ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  ctx.closePath(); ctx.fill();
}
function fog(color, depth) {           // blend toward sunset haze
  const t = Math.min(0.82, Math.max(0, (depth - 60) / 300));
  const c = parseInt(color.slice(1), 16), h = [0xf7, 0xb2, 0x67];
  const mix = (v, i) => Math.round(v + (h[i] - v) * t);
  return `rgb(${mix(c >> 16 & 255, 0)},${mix(c >> 8 & 255, 1)},${mix(c & 255, 2)})`;
}

// ---------- scenery ----------
const scenery = [];
{
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let s = 0; s < N; s += 7) {
    for (const side of [-1, 1]) {
      const r = rnd();
      if (r < 0.42) scenery.push({ s: s + rnd() * 5, lat: side * (13 + rnd() * 26), kind: 'tree', h: 3.4 + rnd() * 3.4, hue: rnd() });
      else if (r < 0.52) scenery.push({ s: s + rnd() * 5, lat: side * (11.5 + rnd() * 4), kind: 'flag', h: 4.6, hue: rnd() });
      else if (r < 0.57) scenery.push({ s: s + rnd() * 5, lat: side * (15 + rnd() * 10), kind: 'board', h: 3.2, hue: rnd() });
      else if (r < 0.62) scenery.push({ s: s + rnd() * 5, lat: side * (12 + rnd() * 18), kind: 'rock', h: 1 + rnd() * 1.6, hue: rnd() });
    }
  }
  for (let i = 0; i < 5; i++)
    scenery.push({ s: i * 190 + 40, lat: (i % 2 ? -1 : 1) * (34 + i * 4), kind: 'balloon', h: 20 + i * 3, hue: i / 5 });
}
const BOARD_TEXT = ['CORAL BAY', 'TURBO!', 'SUNSET GP', 'KART CO.', 'BERRY FUEL'];
function drawSceneryItem(o, t) {
  const base = projP(o.s, o.lat, 0);
  if (!base || base.x < -260 || base.x > W + 260) return;
  const u = base.scale;
  if (o.kind === 'tree') {
    const top = projP(o.s, o.lat, o.h);
    ctx.fillStyle = fog('#6b4632', base.depth);
    ctx.fillRect(base.x - 0.09 * u, top.y + o.h * 0.42 * u, 0.18 * u, o.h * 0.58 * u);
    const greens = ['#2e8b57', '#35a05f', '#27804e', '#3fae6a'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = fog(greens[(o.hue * 4 + i) % 4 | 0], base.depth);
      ctx.beginPath();
      ctx.arc(base.x + (i - 1) * 0.55 * u, top.y + i * 0.5 * u, (1.25 - i * 0.22) * u, 0, 7);
      ctx.fill();
    }
  } else if (o.kind === 'flag') {
    const top = projP(o.s, o.lat, o.h);
    ctx.strokeStyle = fog('#f2ead8', base.depth); ctx.lineWidth = Math.max(1, 0.07 * u);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    const cols = ['#e63b2e', '#ffcf3f', '#2ec4b6', '#e63b8f'];
    ctx.fillStyle = fog(cols[o.hue * 4 | 0], base.depth);
    const w = 1.7 * u, wave = Math.sin(t * 5 + o.s) * 0.14 * u;
    ctx.beginPath(); ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + (o.lat > 0 ? -w : w), top.y + 0.42 * u + wave);
    ctx.lineTo(top.x, top.y + 0.85 * u); ctx.closePath(); ctx.fill();
  } else if (o.kind === 'board') {
    const top = projP(o.s, o.lat, o.h), w = 5.6 * u, h = 1.9 * u;
    ctx.fillStyle = fog('#4a3566', base.depth);
    ctx.fillRect(base.x - w / 2, top.y, w, h);
    ctx.fillStyle = fog(['#ffcf3f', '#54c8ff', '#ff8c42', '#b8f135'][o.hue * 4 | 0], base.depth);
    ctx.fillRect(base.x - w / 2, top.y, w, 0.22 * u);
    if (u > 7) {
      ctx.fillStyle = '#fff7e6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.min(30, 0.95 * u)}px system-ui,sans-serif`;
      ctx.fillText(BOARD_TEXT[o.hue * BOARD_TEXT.length | 0], base.x, top.y + h / 2 + 0.1 * u);
    }
    ctx.fillStyle = fog('#3a2a52', base.depth);
    ctx.fillRect(base.x - w / 2 + 0.3 * u, top.y + h, 0.18 * u, base.y - top.y - h);
    ctx.fillRect(base.x + w / 2 - 0.48 * u, top.y + h, 0.18 * u, base.y - top.y - h);
  } else if (o.kind === 'rock') {
    ctx.fillStyle = fog('#8d8577', base.depth);
    ctx.beginPath();
    ctx.moveTo(base.x - o.h * u, base.y); ctx.lineTo(base.x - o.h * 0.4 * u, base.y - o.h * u);
    ctx.lineTo(base.x + o.h * 0.5 * u, base.y - o.h * 0.8 * u); ctx.lineTo(base.x + o.h * u, base.y);
    ctx.closePath(); ctx.fill();
  } else if (o.kind === 'balloon') {
    const c = projP(o.s, o.lat, o.h + Math.sin(t * 0.5 + o.s) * 1.2);
    if (!c) return;
    const cols = [['#e63b2e', '#ffcf3f'], ['#2ec4b6', '#f2ead8'], ['#e63b8f', '#54c8ff'],
                  ['#ff8c42', '#7bc950'], ['#7b2ff7', '#ffcf3f']][o.hue * 5 | 0];
    for (let i = -2; i <= 2; i++) {
      ctx.fillStyle = fog(cols[Math.abs(i) % 2], c.depth);
      ctx.beginPath(); ctx.ellipse(c.x + i * 0.85 * u, c.y, 0.95 * u, 2.6 * u, 0, 0, 7); ctx.fill();
    }
    ctx.fillStyle = fog('#6b4632', c.depth);
    ctx.fillRect(c.x - 0.55 * u, c.y + 3.1 * u, 1.1 * u, 0.8 * u);
  }
}
function drawGrandstand() {
  // tiered stand + start gantry near the line (s = 0)
  for (const [s0, side] of [[-26, -1], [16, 1]]) {
    for (let tier = 0; tier < 4; tier++) {
      const lat = side * (17 + tier * 2.6), lift = tier * 1.5;
      quad(projP(s0, lat, lift), projP(s0 + 34, lat, lift),
           projP(s0 + 34, lat, lift + 1.5), projP(s0, lat, lift + 1.5),
           fog(['#e8e3d8', '#d8cfc0', '#e8e3d8', '#c9bda6'][tier], 90));
    }
    for (let i = 0; i < 46; i++) {     // crowd dots
      const s = s0 + 2 + (i * 29 % 30), tier = i % 4;
      const p = projP(s, side * (17 + tier * 2.6), tier * 1.5 + 1.15);
      if (!p) continue;
      ctx.fillStyle = fog(['#e63b2e', '#ffcf3f', '#2ec4b6', '#4a90e2', '#e63b8f'][i % 5], p.depth);
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, 0.24 * p.scale), 0, 7); ctx.fill();
    }
  }
  // gantry over the start line
  const l0 = projP(0, -HALF_W - 1.6, 0), l1 = projP(0, -HALF_W - 1.6, 7.4);
  const r0 = projP(0, HALF_W + 1.6, 0), r1 = projP(0, HALF_W + 1.6, 7.4);
  if (l0 && l1 && r0 && r1) {
    ctx.strokeStyle = '#33254d'; ctx.lineWidth = Math.max(2, 0.32 * l0.scale);
    ctx.beginPath(); ctx.moveTo(l0.x, l0.y); ctx.lineTo(l1.x, l1.y);
    ctx.moveTo(r0.x, r0.y); ctx.lineTo(r1.x, r1.y); ctx.stroke();
    quad(l1, r1, { x: r1.x, y: r1.y - 1.7 * r1.scale }, { x: l1.x, y: l1.y - 1.7 * l1.scale }, '#33254d');
    const mid = projP(0, 0, 8.25);
    if (mid && mid.scale > 4) {
      ctx.fillStyle = '#ffcf3f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.min(44, 1.15 * mid.scale)}px system-ui,sans-serif`;
      ctx.fillText('★ SUNSET KART GP ★', mid.x, mid.y);
    }
    for (let i = 0; i < 5; i++) {      // start lights
      const p = projP(0, -3.2 + i * 1.6, 6.55);
      if (!p) continue;
      const lit = state === 'race' || state === 'finished' ? '#3fe06c'
        : state === 'countdown' && i < 4 - Math.ceil(countT) ? '#ff4030' : '#55486e';
      ctx.fillStyle = lit; ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(2, 0.34 * p.scale), 0, 7); ctx.fill();
    }
  }
}

// ---------- sky + track ----------
function drawSky(t) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  g.addColorStop(0, '#2b1b5e'); g.addColorStop(0.42, '#8e3a7a');
  g.addColorStop(0.72, '#e86a4e'); g.addColorStop(1, '#f7b267');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const p = player(), heading = Math.atan2(sampleAt(p.s).tx, sampleAt(p.s).tz);
  const sunX = W * (0.5 + Math.sin(heading + 2.4) * 0.34), sunY = H * 0.4;
  const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, H * 0.34);
  sg.addColorStop(0, 'rgba(255,236,170,0.95)'); sg.addColorStop(0.24, 'rgba(255,180,90,0.55)');
  sg.addColorStop(1, 'rgba(255,150,80,0)');
  ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H * 0.75);
  ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(sunX, sunY, H * 0.055, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,214,190,0.5)';
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 331 + t * (4 + i)) % (W + 420)) - 210, cy = H * (0.08 + (i % 3) * 0.09);
    for (let j = 0; j < 4; j++) {
      ctx.beginPath();
      ctx.ellipse(cx + j * 46 - 70, cy + Math.sin(j * 2 + i) * 6, 58 - j * 8, 13, 0, 0, 7); ctx.fill();
    }
  }
  // distant ridge, parallax by heading
  ctx.fillStyle = 'rgba(74,42,96,0.85)'; ctx.beginPath(); ctx.moveTo(0, H * 0.56);
  for (let x = 0; x <= W; x += 32) {
    const y = H * 0.56 - (Math.sin(x * 0.004 + heading * 3.1) * 0.5 + 0.5) * H * 0.13
            - (Math.sin(x * 0.011 - heading * 5) * 0.5 + 0.5) * H * 0.05;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H * 0.56); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3f7a4d'; ctx.fillRect(0, H * 0.555, W, H * 0.445);
}
function drawTrack() {
  const p = player(), from = Math.floor(p.s) - 16, to = Math.floor(p.s) + 205;
  const items = [];
  for (const o of scenery) {
    const d = dsWrap(o.s, p.s);
    if (d > -20 && d < 215) items.push({ s: o.s, draw: t => drawSceneryItem(o, t) });
  }
  items.push({ s: 0, draw: () => drawGrandstand() });
  items.sort((a, b) => dsWrap(b.s, p.s) - dsWrap(a.s, p.s));
  let itemI = 0;
  for (let s = to; s > from; s -= 2) {
    while (itemI < items.length && dsWrap(items[itemI].s, p.s) >= s - p.s) {
      items[itemI].draw(raceT); itemI++;
    }
    const depth = Math.max(0, (s - p.s) * 1.55);
    const band = Math.floor(((s % N) + N) % N / 6) % 2;
    // grass apron, then kerbs, then asphalt
    quad(projP(s, -85), projP(s + 2, -85), projP(s + 2, 85), projP(s, 85),
         fog(band ? '#4c9a58' : '#458f52', depth));
    quad(projP(s, -HALF_W - 1.15), projP(s + 2, -HALF_W - 1.15),
         projP(s + 2, -HALF_W), projP(s, -HALF_W), fog(band ? '#e63b2e' : '#f2ead8', depth));
    quad(projP(s, HALF_W), projP(s + 2, HALF_W),
         projP(s + 2, HALF_W + 1.15), projP(s, HALF_W + 1.15), fog(band ? '#f2ead8' : '#e63b2e', depth));
    quad(projP(s, -HALF_W), projP(s + 2, -HALF_W), projP(s + 2, HALF_W), projP(s, HALF_W),
         fog(band ? '#4b4a58' : '#44434f', depth));
    if (Math.floor(((s % N) + N) % N / 4) % 2 === 0)
      quad(projP(s, -0.22), projP(s + 2, -0.22), projP(s + 2, 0.22), projP(s, 0.22),
           fog('#e8e3d8', depth));
    const wrapped = ((s % N) + N) % N;
    if (wrapped < 2) {                 // chequered start/finish line
      for (let j = 0; j < 8; j++) {
        const lat = -HALF_W + j * (HALF_W * 2 / 8);
        quad(projP(0, lat), projP(3.2, lat), projP(3.2, lat + HALF_W * 2 / 8),
             projP(0, lat + HALF_W * 2 / 8), j % 2 ? '#1d1b26' : '#f6f2e8');
      }
    }
  }
  while (itemI < items.length) { items[itemI].draw(raceT); itemI++; }
}

// ---------- karts, crates, coins ----------
function shade(hex, f) {
  const c = parseInt(hex.slice(1), 16);
  const m = v => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${m(c >> 16 & 255)},${m(c >> 8 & 255)},${m(c & 255)})`;
}
function drawKart(k, t) {
  const base = projP(k.s, k.lat, 0);
  if (!base || base.x < -320 || base.x > W + 320) return;
  const u = base.scale;                       // pixels per metre at the kart
  const w = 2.05 * u, h = 1.55 * u;
  const lean = k.steer * 0.06 * u + k.drift * 0.14 * u;
  const spinA = k.spin > 0 ? Math.sin(t * 16) * 0.5 : 0;
  ctx.save();
  ctx.translate(base.x, base.y); ctx.rotate(spinA + k.drift * 0.16);
  ctx.fillStyle = 'rgba(20,12,30,0.38)';
  ctx.beginPath(); ctx.ellipse(0, -0.05 * u, w * 0.58, 0.24 * u, 0, 0, 7); ctx.fill();
  if (k.boost > 0) {                          // turbo flames
    for (const sx of [-0.34, 0.34]) {
      const fl = (0.9 + Math.sin(t * 42 + sx * 9) * 0.3) * u;
      const g = ctx.createLinearGradient(0, -0.32 * u, 0, -0.32 * u + fl);
      g.addColorStop(0, '#fff3b0'); g.addColorStop(0.4, '#ff8c42'); g.addColorStop(1, 'rgba(230,59,46,0)');
      ctx.fillStyle = g; ctx.beginPath();
      ctx.moveTo(sx * w - 0.13 * u, -0.3 * u); ctx.lineTo(sx * w + 0.13 * u, -0.3 * u);
      ctx.lineTo(sx * w, -0.3 * u + fl); ctx.closePath(); ctx.fill();
    }
  }
  // rear wheels + axle
  ctx.fillStyle = '#1d1b26';
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(sx * w * 0.5, -0.3 * u, 0.21 * u, 0.31 * u, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#c9c2b2';
    ctx.beginPath(); ctx.ellipse(sx * w * 0.5, -0.3 * u, 0.09 * u, 0.14 * u, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#1d1b26';
    ctx.beginPath(); ctx.ellipse(sx * w * 0.44, -0.52 * u, 0.15 * u, 0.22 * u, 0, 0, 7); ctx.fill();
  }
  // body shell
  const body = ctx.createLinearGradient(0, -h, 0, 0);
  body.addColorStop(0, shade(k.color, 1.18)); body.addColorStop(1, shade(k.color, 0.72));
  ctx.fillStyle = body; ctx.beginPath();
  ctx.moveTo(-w * 0.52, -0.18 * u);
  ctx.quadraticCurveTo(-w * 0.55, -0.72 * u, -w * 0.3, -0.8 * u);
  ctx.lineTo(w * 0.3, -0.8 * u);
  ctx.quadraticCurveTo(w * 0.55, -0.72 * u, w * 0.52, -0.18 * u);
  ctx.quadraticCurveTo(0, 0.02 * u, -w * 0.52, -0.18 * u);
  ctx.fill();
  ctx.fillStyle = shade(k.trim, 1);           // racing stripe + number roundel
  ctx.fillRect(-0.14 * u, -0.82 * u, 0.28 * u, 0.62 * u);
  ctx.fillStyle = '#fff7e6';
  ctx.beginPath(); ctx.ellipse(0, -0.42 * u, 0.3 * u, 0.24 * u, 0, 0, 7); ctx.fill();
  if (u > 12) {
    ctx.fillStyle = '#33254d'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${0.36 * u}px system-ui,sans-serif`;
    ctx.fillText(String(k.idx + 1), 0, -0.41 * u);
  }
  // spoiler on struts
  ctx.fillStyle = shade(k.trim, 0.85);
  ctx.fillRect(-w * 0.34, -1.06 * u, 0.09 * u, 0.3 * u);
  ctx.fillRect(w * 0.25, -1.06 * u, 0.09 * u, 0.3 * u);
  const wing = ctx.createLinearGradient(0, -1.28 * u, 0, -1.02 * u);
  wing.addColorStop(0, shade(k.trim, 1.25)); wing.addColorStop(1, shade(k.trim, 0.7));
  ctx.fillStyle = wing; ctx.beginPath();
  ctx.moveTo(-w * 0.56, -1.06 * u); ctx.lineTo(w * 0.56, -1.06 * u);
  ctx.lineTo(w * 0.5, -1.3 * u); ctx.lineTo(-w * 0.5, -1.3 * u); ctx.closePath(); ctx.fill();
  // driver: suit, arms to the wheel, helmet with visor
  ctx.fillStyle = shade(k.trim, 1.05); ctx.beginPath();
  ctx.ellipse(lean, -0.92 * u, 0.34 * u, 0.34 * u, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = shade(k.trim, 0.9); ctx.lineWidth = 0.15 * u; ctx.lineCap = 'round';
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(lean + sx * 0.3 * u, -0.95 * u);
    ctx.lineTo(lean + sx * 0.34 * u + k.steer * 0.1 * u, -0.66 * u); ctx.stroke();
  }
  const helm = ctx.createRadialGradient(lean - 0.12 * u, -1.52 * u, 0.05 * u, lean, -1.38 * u, 0.42 * u);
  helm.addColorStop(0, shade(k.color, 1.35)); helm.addColorStop(1, shade(k.color, 0.8));
  ctx.fillStyle = helm; ctx.beginPath(); ctx.arc(lean, -1.38 * u, 0.36 * u, 0, 7); ctx.fill();
  ctx.fillStyle = shade(k.trim, 1.1);
  ctx.beginPath(); ctx.ellipse(lean, -1.38 * u, 0.13 * u, 0.36 * u, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(24,30,54,0.92)';      // visor band seen from behind-side
  ctx.beginPath(); ctx.ellipse(lean + k.steer * 0.08 * u, -1.34 * u, 0.3 * u, 0.11 * u, 0, 0, 7); ctx.fill();
  if (k.shield > 0) {
    ctx.strokeStyle = 'rgba(84,200,255,0.85)'; ctx.lineWidth = Math.max(1.5, 0.05 * u);
    ctx.fillStyle = 'rgba(84,200,255,0.13)';
    ctx.beginPath(); ctx.ellipse(0, -0.75 * u, w * 0.72, 1.05 * u, 0, 0, 7); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  if (k.idx !== 0 && u > 16 && state !== 'title') {   // name tag
    ctx.font = '700 12px system-ui,sans-serif'; ctx.textAlign = 'center';
    const label = positionOf(k) + ' ' + k.name, tw = ctx.measureText(label).width + 14;
    ctx.fillStyle = 'rgba(27,16,53,0.72)';
    ctx.beginPath(); ctx.roundRect(base.x - tw / 2, base.y - h - 26, tw, 18, 9); ctx.fill();
    ctx.fillStyle = '#fff7e6'; ctx.textBaseline = 'middle';
    ctx.fillText(label, base.x, base.y - h - 16.5);
  }
}
function drawCrate(c, t) {
  if (c.taken > 0) return;
  const bob = 1.05 + Math.sin(t * 2.6 + c.spin) * 0.18;
  const p = projP(c.s, c.lat, bob);
  if (!p || p.x < -80 || p.x > W + 80) return;
  const u = p.scale, s = 0.62 * u, a = t * 1.8 + c.spin;
  const sh = projP(c.s, c.lat, 0.02);
  if (sh) { ctx.fillStyle = 'rgba(20,12,30,0.3)';
    ctx.beginPath(); ctx.ellipse(sh.x, sh.y, 0.55 * u, 0.16 * u, 0, 0, 7); ctx.fill(); }
  const hue = ['#ff5a3c', '#ffd23f', '#2ec4b6', '#e63b8f'][Math.floor(t * 2 + c.spin) % 4];
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.sin(a) * 0.22);
  const g = ctx.createLinearGradient(-s, -s, s, s);
  g.addColorStop(0, shade(hue, 1.3)); g.addColorStop(1, shade(hue, 0.65));
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(-s, -s, s * 2, s * 2, 0.18 * u); ctx.fill();
  ctx.strokeStyle = 'rgba(255,247,230,0.9)'; ctx.lineWidth = Math.max(1.5, 0.07 * u);
  ctx.beginPath(); ctx.roundRect(-s, -s, s * 2, s * 2, 0.18 * u); ctx.stroke();
  ctx.fillStyle = '#fff7e6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 ${1.05 * u}px system-ui,sans-serif`;
  ctx.fillText('?', 0, 0.04 * u);
  ctx.restore();
}
function drawCoin(c, t) {
  if (c.taken) return;
  const p = projP(c.s, c.lat, 0.85 + Math.sin(t * 3 + c.s) * 0.1);
  if (!p || p.x < -40 || p.x > W + 40) return;
  const u = p.scale, squash = Math.abs(Math.cos(t * 3.4 + c.s * 0.4));
  ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#c98a12'; ctx.lineWidth = Math.max(1, 0.05 * u);
  ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.34 * u * (0.25 + squash * 0.75), 0.42 * u, 0, 0, 7);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#c98a12'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (u > 14) { ctx.font = `900 ${0.5 * u}px system-ui,sans-serif`; ctx.fillText('★', p.x, p.y); }
}
function drawSlick(sl) {
  const p = projP(sl.s, sl.lat, 0.03);
  if (!p) return;
  ctx.fillStyle = 'rgba(120,200,60,0.75)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.95 * p.scale, 0.3 * p.scale, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(230,255,200,0.8)';
  ctx.beginPath(); ctx.ellipse(p.x - 0.3 * p.scale, p.y - 0.05 * p.scale, 0.3 * p.scale, 0.1 * p.scale, 0, 0, 7); ctx.fill();
}
function drawWorld(t) {
  drawSky(t); drawTrack();
  const drawables = [];
  for (const c of crates) drawables.push({ d: dsWrap(c.s, player().s), f: () => drawCrate(c, t) });
  for (const c of coins) drawables.push({ d: dsWrap(c.s, player().s), f: () => drawCoin(c, t) });
  for (const sl of slicks) drawables.push({ d: dsWrap(sl.s, player().s), f: () => drawSlick(sl) });
  for (const k of karts) drawables.push({ d: dsWrap(k.s, player().s) + (k.total - player().total) * 0.001, f: () => drawKart(k, t) });
  drawables.filter(o => o.d > -18 && o.d < 215).sort((a, b) => b.d - a.d).forEach(o => o.f());
  for (const p of particles) {
    const q = project(p.x, p.y, p.z); if (!q) continue;
    ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, p.life * 2);
    ctx.fillRect(q.x - p.size * q.scale / 2, q.y - p.size * q.scale / 2, p.size * q.scale, p.size * q.scale);
    ctx.globalAlpha = 1;
  }
}

// ---------- HUD ----------
function panel(x, y, w, h, r = 14) {
  ctx.fillStyle = 'rgba(27,16,53,0.66)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,63,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
}
function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return m + ':' + s.toFixed(1).padStart(4, '0');
}
function drawMinimap(x, y, w, h) {
  panel(x, y, w, h);
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  const mx = px => x + 12 + (px - minX) / (maxX - minX) * (w - 24);
  const mz = pz => y + 12 + (pz - minZ) / (maxZ - minZ) * (h - 24);
  ctx.strokeStyle = 'rgba(255,247,230,0.85)'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => i % 6 === 0 && (i === 0 ? ctx.moveTo(mx(p.x), mz(p.z)) : ctx.lineTo(mx(p.x), mz(p.z))));
  ctx.closePath(); ctx.stroke();
  const line = pts[0];
  ctx.fillStyle = '#fff'; ctx.fillRect(mx(line.x) - 3, mz(line.z) - 3, 6, 6);
  for (const k of [...karts].sort((a, b) => a.idx - b.idx)) {
    const p = sampleAt(k.s);
    ctx.fillStyle = k.color; ctx.strokeStyle = '#1b1035'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(mx(p.x + p.nx * k.lat), mz(p.z + p.nz * k.lat), k.idx === 0 ? 6 : 4.5, 0, 7);
    ctx.fill(); ctx.stroke();
  }
}
function drawHUD() {
  const p = player(), pos = positionOf(p);
  ctx.textBaseline = 'middle';
  panel(18, 16, 196, 76);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffcf3f';
  ctx.font = '900 30px system-ui,sans-serif';
  ctx.fillText('LAP ' + Math.min(LAPS, p.lap) + '/' + LAPS, 36, 44);
  ctx.fillStyle = '#fff7e6'; ctx.font = '600 17px system-ui,sans-serif';
  ctx.fillText('⏱ ' + fmtTime(raceT) + '   ★ ' + p.coins, 36, 74);
  panel(W - 214, 16, 196, 76);
  ctx.textAlign = 'right'; ctx.fillStyle = '#fff7e6';
  ctx.font = '700 15px system-ui,sans-serif'; ctx.fillText('POSITION', W - 36, 34);
  ctx.fillStyle = pos === 1 ? '#3fe06c' : '#ffcf3f';
  ctx.font = '900 42px system-ui,sans-serif';
  ctx.fillText(pos + ' / 8', W - 36, 66);
  drawMinimap(18, H - 178, 168, 160);
  // item slot
  panel(198, H - 118, 100, 100, 18);
  ctx.textAlign = 'center';
  if (p.item) {
    ctx.fillStyle = p.item.color; ctx.font = '900 46px system-ui,sans-serif';
    ctx.fillText(p.item.icon, 248, H - 84);
    ctx.fillStyle = '#fff7e6'; ctx.font = '800 11.5px system-ui,sans-serif';
    ctx.fillText(p.item.label, 248, H - 42);
  } else {
    ctx.fillStyle = 'rgba(255,247,230,0.4)'; ctx.font = '900 34px system-ui,sans-serif';
    ctx.fillText('?', 248, H - 82);
    ctx.font = '700 11px system-ui,sans-serif'; ctx.fillText('ITEM CRATE', 248, H - 42);
  }
  // speedometer
  const cx = W - 104, cy = H - 96, r = 74, kmh = Math.round(Math.abs(p.speed) * 3.6);
  ctx.fillStyle = 'rgba(27,16,53,0.66)';
  ctx.beginPath(); ctx.arc(cx, cy, r + 12, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,63,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  const a0 = Math.PI * 0.78, a1 = Math.PI * 2.22, frac = Math.min(1, kmh / 180);
  ctx.strokeStyle = 'rgba(255,247,230,0.25)'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, r - 8, a0, a1); ctx.stroke();
  ctx.strokeStyle = p.boost > 0 ? '#ff5a3c' : '#ffcf3f';
  ctx.beginPath(); ctx.arc(cx, cy, r - 8, a0, a0 + (a1 - a0) * frac); ctx.stroke();
  ctx.fillStyle = '#fff7e6'; ctx.textAlign = 'center';
  ctx.font = '900 40px system-ui,sans-serif'; ctx.fillText(String(kmh), cx, cy + 2);
  ctx.font = '700 13px system-ui,sans-serif'; ctx.fillStyle = '#ffcf3f';
  ctx.fillText('km/h' + (p.boost > 0 ? '  TURBO!' : ''), cx, cy + 30);
  if (state === 'countdown') {
    const n = Math.ceil(countT);
    ctx.fillStyle = 'rgba(27,16,53,0.45)'; ctx.fillRect(0, H * 0.26, W, H * 0.2);
    ctx.fillStyle = '#ffcf3f'; ctx.font = '900 84px system-ui,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(String(Math.min(3, n)), W / 2, H * 0.345);
    ctx.fillStyle = '#fff7e6'; ctx.font = '800 22px system-ui,sans-serif';
    ctx.fillText('CORAL BAY CIRCUIT · 3 LAPS · 8 KARTS', W / 2, H * 0.435);
  } else if (msg && msgT > 0 && state !== 'finished') {
    ctx.font = '900 54px system-ui,sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(27,16,53,0.8)';
    ctx.strokeText(msg, W / 2, H * 0.24);
    ctx.fillStyle = '#ffcf3f'; ctx.fillText(msg, W / 2, H * 0.24);
  }
}
function drawTitle() {
  ctx.fillStyle = 'rgba(20,10,42,0.42)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 84px system-ui,sans-serif';
  ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(27,16,53,0.85)';
  ctx.strokeText('SUNSET KART GP', W / 2, H * 0.2);
  const g = ctx.createLinearGradient(0, H * 0.13, 0, H * 0.27);
  g.addColorStop(0, '#ffe9a8'); g.addColorStop(1, '#ff8c42');
  ctx.fillStyle = g; ctx.fillText('SUNSET KART GP', W / 2, H * 0.2);
  ctx.fillStyle = '#fff7e6'; ctx.font = '800 25px system-ui,sans-serif';
  ctx.fillText('Coral Bay Circuit · 3 laps · 8 karts · item crates · drift boosts', W / 2, H * 0.285);
  const bw = 560, bx = W / 2 - bw / 2, by = H * 0.62;
  panel(bx, by, bw, 168, 20);
  ctx.font = '600 21px system-ui,sans-serif'; ctx.fillStyle = '#fff7e6';
  ctx.fillText('WASD / Arrows — drive        SHIFT — drift', W / 2, by + 38);
  ctx.fillText('SPACE — use item        R — back to track', W / 2, by + 74);
  ctx.fillStyle = '#ffcf3f'; ctx.font = '900 30px system-ui,sans-serif';
  ctx.fillText('PRESS ENTER TO RACE', W / 2, by + 126);
}
function drawResults() {
  const p = player();
  ctx.fillStyle = 'rgba(20,10,42,0.5)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 68px system-ui,sans-serif';
  ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(27,16,53,0.85)';
  const title = p.finishPos === 1 ? '🏆 YOU WIN!' : 'FINISHED P' + p.finishPos;
  ctx.strokeText(title, W / 2, H * 0.17);
  ctx.fillStyle = '#ffcf3f'; ctx.fillText(title, W / 2, H * 0.17);
  const order = [...karts].sort((a, b) => b.total - a.total);
  const bw = 440, bx = W / 2 - bw / 2, by = H * 0.26;
  panel(bx, by, bw, 8 * 42 + 58, 20);
  order.forEach((k, i) => {
    const y = by + 42 + i * 42;
    if (k.idx === 0) { ctx.fillStyle = 'rgba(255,207,63,0.22)';
      ctx.beginPath(); ctx.roundRect(bx + 12, y - 18, bw - 24, 36, 10); ctx.fill(); }
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(bx + 44, y, 11, 0, 7); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff7e6';
    ctx.font = '800 22px system-ui,sans-serif';
    ctx.fillText((i + 1) + '.  ' + k.name, bx + 68, y);
    ctx.textAlign = 'right'; ctx.font = '600 19px system-ui,sans-serif';
    ctx.fillText(k.finished ? 'FINISHED' : 'LAP ' + Math.min(LAPS, k.lap), bx + bw - 30, y);
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = '#ffcf3f'; ctx.font = '900 24px system-ui,sans-serif';
  ctx.fillText('ENTER — RACE AGAIN', W / 2, by + 8 * 42 + 34);
}

// ---------- screenshot staging (?shot=grid|race|item|finish) ----------
function stageShot() {
  resetRace(); state = 'race'; raceT = 47.3;
  const p = player();
  if (shot === 'grid') {
    state = 'countdown'; countT = 2.4; raceT = 0;
    for (const k of karts) k.speed = 0;
  } else if (shot === 'race') {
    const spots = [[0, 0.7, 36], [16, 2.6, 35], [9, -3.4, 34], [-8, 3.2, 33],
                   [26, -0.6, 35], [-17, -2.8, 32], [38, 3.8, 34], [-27, 1.4, 31]];
    karts.forEach((k, i) => { const [ds, lat, sp] = spots[i];
      k.s = 430 + ds; k.total = N + 430 + ds; k.lat = lat; k.speed = sp; k.lap = 2; });
    p.boost = 1.6; p.drift = 0.75; p.steer = 0.8; p.coins = 6; p.item = ITEMS[1];
    karts[1].drift = -0.6; karts[4].boost = 1.2;
    msg = 'LAP 2 / 3'; msgT = 9;
  } else if (shot === 'item') {
    const spots = [[0, 0.4, 33], [13, -3, 34], [-9, 3.4, 32], [24, 1.8, 34],
                   [-19, -2.2, 31], [36, -3.8, 33], [-30, 0.8, 30], [48, 2.4, 33]];
    karts.forEach((k, i) => { const [ds, lat, sp] = spots[i];
      k.s = 292 + ds; k.total = 292 + ds; k.lat = lat; k.speed = sp; k.lap = 1; });
    p.shield = 6; p.coins = 4; p.item = ITEMS[0];
    slicks.push({ s: 318, lat: -1.5, life: 20, owner: 2 });
    msg = 'TURBO BERRY — SPACE TO USE'; msgT = 9;
  } else if (shot === 'finish') {
    const spots = [[4, -0.8, 39], [-13, 2.8, 36], [-24, -3.2, 35], [-36, 1.2, 34],
                   [-48, -1.6, 33], [-61, 3.4, 32], [-75, -3.6, 31], [-90, 0.6, 30]];
    karts.forEach((k, i) => { const [ds, lat, sp] = spots[i];
      k.s = ds; k.total = LAPS * N + ds; k.lat = lat; k.speed = sp; k.lap = LAPS + 1; });
    p.boost = 1.8; p.coins = 9; p.finished = true; p.finishPos = 1;
    state = 'finished'; raceT = 112.6; spawnConfetti();
    for (const pt of particles) { pt.y -= Math.random() * 3; }
  }
}

// ---------- main loop ----------
resetRace();
if (shot) stageShot();
if (new URLSearchParams(location.search).has('autotest')) {
  // Headless smoke test: start the race, hold the throttle, fast-forward
  // two simulated minutes and report progress in the title.
  startCountdown();
  dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp' }));
  for (let i = 0; i < 3600; i++) step(1 / 30);
  const p = player();
  document.title = `AUTOTEST state=${state} pos=${positionOf(p)} lap=${p.lap} ` +
    `speed=${p.speed.toFixed(1)} total=${Math.round(p.total)} coins=${p.coins} ` +
    `aiFinished=${karts.filter(k => k.finished).length}`;
}
window.__kart = { get state() { return state; }, karts: () => karts, player, positionOf };
let last = performance.now(), simT = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!shot) { step(dt); simT += dt; }
  makeCamera();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (shake > 0 && !shot) ctx.translate((Math.random() - 0.5) * shake * 14, (Math.random() - 0.5) * shake * 10);
  drawWorld(shot ? 12.7 : simT);
  if (state === 'title') drawTitle();
  else { drawHUD(); if (state === 'finished') drawResults(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
