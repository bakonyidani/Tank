// Exterior ballistics: point-mass shots with the standard G1 drag curve, gravity and a simple
// standard atmosphere (thinner, colder air higher up). Flat ground (y = 0) for impacts for now.
// The same code draws the reticle's range lines and flies real shots, so the two always agree.
//
// Speed: each round precomputes its deceleration per m/s of speed (one lookup per step), and shots
// are stepped with a midpoint method at a fixed step. Hundreds of steps per shot per second of flight
// is nothing for a phone, so even machine-gun tracers can be flown live.
//
// Drag fits (see tools/fit-ballistics.mjs and docs/ballistics.md):
//  - APC M61: 2,050 ft/s falls to 1,780 ft/s at about 850 yd (1944 Ordnance Board firing report).
//  - HE M48: maximum range 14,000 yd with supercharge (M3 gun data sheet); normal charge 11,400 yd is a cross-check.

const G = 9.81;
const RHO0 = 1.225;          // kg/m³ at sea level
const LB_IN2 = 703.07;       // 1 lb/in² in kg/m²

/** G1 standard drag coefficient against Mach number. */
const G1_MACH = [0, .05, .1, .15, .2, .25, .3, .35, .4, .45, .5, .55, .6, .7, .725, .75, .775, .8, .825, .85, .875, .9, .925, .95, .975, 1, 1.025, 1.05, 1.075, 1.1, 1.125, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4, 1.45, 1.5, 1.55, 1.6, 1.65, 1.7, 1.75, 1.8, 1.85, 1.9, 1.95, 2, 2.05, 2.1, 2.15, 2.2, 2.25, 2.3, 2.35, 2.4, 2.45, 2.5, 2.6, 2.7, 2.8, 2.9, 3];
const G1_CD = [.2629, .2558, .2487, .2413, .2344, .2278, .2214, .2155, .2104, .2061, .2032, .202, .2034, .2165, .223, .2313, .2417, .2546, .2706, .2901, .3136, .3415, .3734, .4084, .4448, .4805, .5136, .5427, .5677, .5883, .6053, .6191, .6393, .6518, .6589, .6621, .6625, .6607, .6573, .6528, .6474, .6413, .6347, .628, .621, .6141, .6072, .6003, .5934, .5867, .5804, .5743, .5685, .563, .5577, .5527, .5481, .5438, .5397, .5325, .5264, .5211, .5168, .5133];

/** @param {number} mach */
export function g1Cd(mach) {
  if (mach >= 3) return G1_CD[G1_CD.length - 1];
  let i = 1;
  while (G1_MACH[i] < mach) i++;
  const f = (mach - G1_MACH[i - 1]) / (G1_MACH[i] - G1_MACH[i - 1]);
  return G1_CD[i - 1] + f * (G1_CD[i] - G1_CD[i - 1]);
}

/** Air density ratio and speed of sound at a height (m). @param {number} h */
const airAt = (h) => ({rho:Math.exp(-Math.max(0, h) / 9300), sound:340.3 - 0.0041 * Math.max(0, Math.min(11000, h))});

/**
 * @typedef {Object} Round
 * @property {string} id
 * @property {string} name
 * @property {number} mass   kg
 * @property {number} v0     muzzle velocity, m/s
 * @property {number} bc     G1 ballistic coefficient, lb/in²
 * @property {number} trace  seconds the tracer burns (0 = no tracer)
 * @property {Float32Array} kTable  sea-level drag factor by whole m/s of speed and speed of sound 340.3: decel = k·v²
 */

const K_MAX_V = 1400;

/** @param {{id:string, name:string, mass:number, v0:number, bc:number, trace?:number}} spec @returns {Round} */
export function makeRound(spec) {
  const kTable = new Float32Array(K_MAX_V + 2);
  for (let v = 0; v <= K_MAX_V + 1; v++) kTable[v] = RHO0 * g1Cd(v / 340.3) * Math.PI / (8 * spec.bc * LB_IN2);
  return {trace:0, ...spec, kTable};
}

/** Drag factor k (1/m) at a speed and height: deceleration = k·v². @param {Round} r @param {number} v @param {number} h */
function dragK(r, v, h) {
  const a = airAt(h);
  const vs = Math.min(K_MAX_V, v * 340.3 / a.sound); // same Mach number at sea-level sound speed
  const i = Math.floor(vs), f = vs - i;
  return (r.kTable[i] + f * (r.kTable[i + 1] - r.kTable[i])) * a.rho;
}

/**
 * A shot in flight, world coordinates (y up).
 * @typedef {Object} Shot
 * @property {Round} round
 * @property {number[]} p  position
 * @property {number[]} v  velocity
 * @property {number} t    seconds since firing
 */

/** @param {Round} round @param {number[]} p @param {number[]} v @returns {Shot} */
export const createShot = (round, p, v) => ({round, p:[...p], v:[...v], t:0});

/** @param {Round} r @param {number[]} p @param {number[]} v @returns {number[]} */
function accel(r, p, v) {
  const s = Math.hypot(v[0], v[1], v[2]);
  const k = dragK(r, s, p[1]) * s;
  return [-k * v[0], -G - k * v[1], -k * v[2]];
}

/** Advance a shot by dt (midpoint method). Returns true while it is still above the ground plane. @param {Shot} s @param {number} dt */
export function stepShot(s, dt) {
  const a1 = accel(s.round, s.p, s.v);
  const vm = [s.v[0] + a1[0] * dt / 2, s.v[1] + a1[1] * dt / 2, s.v[2] + a1[2] * dt / 2];
  const pm = [s.p[0] + s.v[0] * dt / 2, s.p[1] + s.v[1] * dt / 2, s.p[2] + s.v[2] * dt / 2];
  const a2 = accel(s.round, pm, vm);
  const p0 = s.p.slice(), v0 = s.v.slice();
  for (let i = 0; i < 3; i++) { s.p[i] += vm[i] * dt; s.v[i] += a2[i] * dt; }
  s.t += dt;
  if (s.p[1] > 0) return true;
  // Hit the ground during this step: go back to where it crossed y = 0.
  const f = p0[1] / (p0[1] - s.p[1]);
  for (let i = 0; i < 3; i++) { s.p[i] = p0[i] + (s.p[i] - p0[i]) * f; s.v[i] = v0[i] + (s.v[i] - v0[i]) * f; }
  s.t -= dt * (1 - f);
  s.p[1] = 0;
  return false;
}

/** Fixed step for flying shots, s. Small enough that the error at 3 km is well under a metre. */
export const SHOT_DT = 1 / 200;

/**
 * Fly a shot over flat ground from height h0 (m) at an elevation (rad) until it lands.
 * @param {Round} r @param {number} theta @param {{h0?:number, v0?:number, dt?:number}} [o]
 * @returns {{range:number, t:number, v:number, angle:number}} range m, flight time s, impact speed m/s, fall angle rad
 */
export function flyFlat(r, theta, o = {}) {
  const v0 = o.v0 ?? r.v0, dt = o.dt ?? SHOT_DT;
  const s = createShot(r, [0, (o.h0 ?? 0) + 1e-6, 0], [0, v0 * Math.sin(theta), -v0 * Math.cos(theta)]);
  while (stepShot(s, dt) && s.t < 200);
  return {range:-s.p[2], t:s.t, v:Math.hypot(s.v[0], s.v[1], s.v[2]), angle:Math.atan2(-s.v[1], -s.v[2])};
}

/** Speed after flying `dist` m nearly flat (for fitting to striking-velocity data). @param {Round} r @param {number} dist @param {number} [v0] */
export function speedAt(r, dist, v0 = r.v0) {
  const s = createShot(r, [0, 10, 0], [0, 0, -v0]);
  // Gravity is cancelled each step so the shot stays level at sea level.
  while (-s.p[2] < dist) { stepShot(s, SHOT_DT / 4); s.p[1] = 10; s.v[1] = 0; }
  return Math.hypot(s.v[0], s.v[1], s.v[2]);
}

/** Gun elevation above the line of sight needed to hit at `range` m, in mils (6400 to the circle). @param {Round} r @param {number} range */
export function superElevationMils(r, range) {
  let lo = 0, hi = 0.25;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (flyFlat(r, mid, {dt:1 / 100}).range < range) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2 * 3200 / Math.PI;
}

/** @param {number} deg */
export const degToMils = (deg) => deg * 6400 / 360;

/** 75 mm gun M3 ammunition. bc values come from tools/fit-ballistics.mjs. */
export const ROUNDS = {
  ap:makeRound({id:'ap', name:'APC M61', mass:6.79, v0:619, bc:2.38, trace:3}), // M61 is APCBC-HE-T: it has a tracer
  he:makeRound({id:'he', name:'HE M48', mass:6.67, v0:604, bc:2.98})
};

/**
 * .30-06 for the M1919A4 (coax and bow). Belts mix four ball to one tracer.
 * M2 ball 152 gr at about 2,800 ft/s from the 24" barrel, G1 about 0.40 (typical for the flat-based 152 gr).
 * M25 tracer 145 gr, a little slower, traces out to at least 900 yd (about 1.5 s).
 */
export const MG_ROUNDS = {
  ball:makeRound({id:'ball', name:'.30 M2 ball', mass:0.00972, v0:850, bc:0.40}),
  tracer:makeRound({id:'tracer', name:'.30 M25 tracer', mass:0.00943, v0:825, bc:0.37, trace:1.6})
};
