// Coral Bay Circuit: a closed Catmull-Rom spline with elevation, sampled
// once into arc-length-ish segments the renderer and physics both share.
const CONTROL = [
  [0, 0, -190], [95, 2, -175], [165, 6, -105], [150, 12, -10],
  [195, 18, 80], [130, 24, 150], [35, 20, 130], [-30, 14, 185],
  [-130, 8, 165], [-185, 4, 75], [-140, 10, -5], [-190, 6, -95],
  [-120, 2, -165], [-45, 0, -140],
];
export const N = 900;               // samples around the lap
export const HALF_W = 7.4;          // track half width, metres

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [0, 1, 2].map(i => 0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t +
    (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
    (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3));
}

export const pts = [];              // {x,y,z, tx,tz, nx,nz, curve}
for (let i = 0; i < N; i++) {
  const f = i / N * CONTROL.length, k = Math.floor(f), t = f - k;
  const c = j => CONTROL[(k + j + CONTROL.length) % CONTROL.length];
  const [x, y, z] = catmull(c(-1), c(0), c(1), c(2), t);
  pts.push({ x, y, z });
}
let length = 0;
for (let i = 0; i < N; i++) {
  const a = pts[i], b = pts[(i + 1) % N], p = pts[(i - 1 + N) % N];
  let tx = b.x - p.x, tz = b.z - p.z;
  const m = Math.hypot(tx, tz) || 1; tx /= m; tz /= m;
  a.tx = tx; a.tz = tz; a.nx = -tz; a.nz = tx;
  a.seg = Math.hypot(b.x - a.x, b.z - a.z); length += a.seg;
}
for (let i = 0; i < N; i++) {        // signed curvature, for AI lines + drift feel
  const a = pts[i], b = pts[(i + 14) % N];
  a.curve = a.tx * b.tz - a.tz * b.tx;
}
export const LAP_METRES = length;
export const IDX_PER_METRE = N / length;

const wrap = s => ((s % N) + N) % N;
export function sampleAt(s) {
  const w = wrap(s), i = Math.floor(w), f = w - i, a = pts[i], b = pts[(i + 1) % N];
  const L = (u, v) => u + (v - u) * f;
  let tx = L(a.tx, b.tx), tz = L(a.tz, b.tz);
  const m = Math.hypot(tx, tz) || 1;
  return { x: L(a.x, b.x), y: L(a.y, b.y), z: L(a.z, b.z),
           tx: tx / m, tz: tz / m, nx: -tz / m, nz: tx / m, curve: L(a.curve, b.curve) };
}
export function pointAt(s, lateral, lift = 0) {
  const c = sampleAt(s);
  return { ...c, x: c.x + c.nx * lateral, y: c.y + lift, z: c.z + c.nz * lateral };
}
// Shortest signed distance along the lap, in sample units.
export function dsWrap(a, b) {
  let d = wrap(a - b);
  return d > N / 2 ? d - N : d;
}
