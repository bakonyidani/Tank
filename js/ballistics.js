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

/**
 * Drag factor k (1/m) at a speed and height: deceleration = k·v². Thinner, colder air higher up:
 * density falls off with a 9.3 km scale height, the speed of sound by 4.1 m/s per km.
 * @param {Round} r @param {number} v @param {number} h
 */
function dragK(r, v, h) {
  const hh = h > 0 ? h : 0;
  const rho = Math.exp(-hh / 9300), sound = 340.3 - 0.0041 * (hh < 11000 ? hh : 11000);
  const vs = Math.min(K_MAX_V, v * 340.3 / sound); // same Mach number at sea-level sound speed
  const i = Math.floor(vs), f = vs - i;
  return (r.kTable[i] + f * (r.kTable[i + 1] - r.kTable[i])) * rho;
}

/**
 * Shot state in a flat Float64Array, so many shots can sit in one preallocated buffer.
 * Each shot takes SHOT_STRIDE numbers from its offset: position x y z, velocity x y z, time of flight.
 */
export const SHOT_STRIDE = 7;

/**
 * Advance the shot stored at offset o in buffer S by dt (midpoint method). No allocation.
 * Returns true while it is still above the ground plane; on landing it is backed up to y = 0.
 * @param {Round} r @param {Float64Array} S @param {number} o @param {number} dt
 */
export function advance(r, S, o, dt) {
  const px = S[o], py = S[o + 1], pz = S[o + 2], vx = S[o + 3], vy = S[o + 4], vz = S[o + 5];
  // Acceleration at the start.
  let sp = Math.sqrt(vx * vx + vy * vy + vz * vz), k = dragK(r, sp, py) * sp;
  const mx = vx - k * vx * dt / 2, my = vy + (-G - k * vy) * dt / 2, mz = vz - k * vz * dt / 2; // velocity at the midpoint
  // Acceleration at the midpoint.
  sp = Math.sqrt(mx * mx + my * my + mz * mz);
  k = dragK(r, sp, py + vy * dt / 2) * sp;
  const nx = px + mx * dt, ny = py + my * dt, nz = pz + mz * dt;
  const wx = vx - k * mx * dt, wy = vy + (-G - k * my) * dt, wz = vz - k * mz * dt;
  if (ny > 0) {
    S[o] = nx; S[o + 1] = ny; S[o + 2] = nz; S[o + 3] = wx; S[o + 4] = wy; S[o + 5] = wz; S[o + 6] += dt;
    return true;
  }
  // Hit the ground during this step: go back to where it crossed y = 0.
  const f = py / (py - ny);
  S[o] = px + (nx - px) * f; S[o + 1] = 0; S[o + 2] = pz + (nz - pz) * f;
  S[o + 3] = vx + (wx - vx) * f; S[o + 4] = vy + (wy - vy) * f; S[o + 5] = vz + (wz - vz) * f;
  S[o + 6] += dt * f;
  return false;
}

/**
 * A single shot as a plain object (range tables, tests). Stepped with the same code as the buffer.
 * @typedef {Object} Shot
 * @property {Round} round
 * @property {number[]} p  position
 * @property {number[]} v  velocity
 * @property {number} t    seconds since firing
 */

/** @param {Round} round @param {number[]} p @param {number[]} v @returns {Shot} */
export const createShot = (round, p, v) => ({round, p:[...p], v:[...v], t:0});

const one = new Float64Array(SHOT_STRIDE);
/** Advance a shot object by dt. Returns true while it is still above the ground plane. @param {Shot} s @param {number} dt */
export function stepShot(s, dt) {
  one[0] = s.p[0]; one[1] = s.p[1]; one[2] = s.p[2]; one[3] = s.v[0]; one[4] = s.v[1]; one[5] = s.v[2]; one[6] = s.t;
  const up = advance(s.round, one, 0, dt);
  s.p[0] = one[0]; s.p[1] = one[1]; s.p[2] = one[2]; s.v[0] = one[3]; s.v[1] = one[4]; s.v[2] = one[5]; s.t = one[6];
  return up;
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
