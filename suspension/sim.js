// One wheel station on a test rig: a mass on a trailing arm, sprung by a torsion bar.
// Two degrees of freedom: hull height z (at the arm pivot) and arm angle th, in
// radians below horizontal. SI units throughout. No allocation inside step().

export const G_STEEL = 79.8e9; // shear modulus, Pa
export const TAU_BREAK = 1250e6; // shear stress at which we call the bar broken, Pa
const g = 9.81;
const DEG = Math.PI / 180;
export const DT = 1 / 2000;
const SOFT = 0.05; // rad/s over which dry friction changes sign

/** @typedef {{name:string, s:number, R:number, d:number, L:number, a:number, M:number, m:number,
 *  free:number, zeta:number, kt:number}} Preset */

/** The carrier's bar and arm are the M113 figures in Aly et al.; the rest is typical for the class.
 * @type {Record<string, Preset>} */
export const PRESETS = {
  tank: { name: '50 t tank', s: 1, R: 0.33, d: 0.060, L: 2.10, a: 0.50, M: 3200, m: 260, free: 43, zeta: 0.3, kt: 2.2e6 },
  carrier: { name: '12 t carrier', s: 0.68, R: 0.305, d: 0.0366, L: 1.51, a: 0.335, M: 1050, m: 75, free: 43, zeta: 0.3, kt: 0.9e6 },
};

export const BUMP = -12 * DEG; // arm angle where the rubber stop starts to work
export const HARD = -22 * DEG; // arm angle where steel meets steel
export const SHOCK = { arm: 0.65, ux: -0.4, uy: 1.0 }; // mounts, as fractions of arm length

export const ROADS = {
  flat: 'Smooth', wash: 'Washboard', logs: 'Logs', rough: 'Rough ground', ditch: 'Ditches',
};

/** Raw road height at distance x, for features of height h.
 * @param {string} kind @param {number} x @param {number} h */
export function road(kind, x, h) {
  if (kind === 'flat' || x < 0) return 0;
  if (kind === 'wash') return h * 0.5 * (1 - Math.cos(x * (2 * Math.PI / 5)));
  if (kind === 'rough') return h * 0.42 * Math.min(1, x / 3) * (Math.sin(x * 0.61) + 0.6 * Math.sin(x * 1.37 + 1.1) + 0.32 * Math.sin(x * 3.1 + 0.4) + 0.14 * Math.sin(x * 7.3));
  const u = x % 9 - 5;
  if (kind === 'logs') { const w = 0.35; return u > 0 && u < w ? h * Math.sin(Math.PI * u / w) : 0; }
  const w = 1.6; // ditch
  return u > 0 && u < w ? -h * Math.sin(Math.PI * u / w) : 0;
}

/** Height that a rolling wheel of radius R follows: it bridges what it cannot reach into. */
export function rolled(kind, x, h, R) {
  if (kind === 'flat') return 0;
  let best = -1e9;
  for (let i = -5; i <= 5; i++) {
    const o = i * 0.18 * R, y = road(kind, x + o, h) + Math.sqrt(R * R - o * o) - R;
    if (y > best) best = y;
  }
  return best;
}

/** Shock length at arm angle th. */
export function shockLength(a, th) {
  return Math.hypot(a * (SHOCK.ux + SHOCK.arm * Math.cos(th)), a * (SHOCK.uy + SHOCK.arm * Math.sin(th)));
}
/** d(length)/d(th). */
function shockLever(a, th) {
  const c = Math.cos(th), s = Math.sin(th);
  const dx = a * (SHOCK.ux + SHOCK.arm * c), dy = a * (SHOCK.uy + SHOCK.arm * s);
  return (dx * -a * SHOCK.arm * s + dy * a * SHOCK.arm * c) / Math.hypot(dx, dy);
}

/** Textbook numbers for the current set-up, at rest.
 * @param {ReturnType<typeof makeSetup>} c */
export function statics(c) {
  const J = Math.PI * c.d ** 4 / 32, k = G_STEEL * J / c.L, th0 = c.free * DEG;
  let th = th0;
  for (let i = 0; i < 60; i++) th += 0.5 * (th0 - c.M * g * c.a * Math.cos(th) / k - th);
  const twist = th0 - th, cs = Math.cos(th);
  // Vertical rate at the wheel, including the change of lever arm with angle.
  const rate = k / (c.a * cs) ** 2 - k * twist * Math.sin(th) / (c.a ** 2 * cs ** 3);
  const lever = Math.abs(shockLever(c.a, th)) / (c.a * cs);
  return {
    k, th, twist, rate, lever,
    tau: G_STEEL * c.d * twist / (2 * c.L),
    tauBump: G_STEEL * c.d * (th0 - BUMP) / (2 * c.L),
    hz: Math.sqrt(Math.max(rate, 0) / c.M) / (2 * Math.PI),
    bump: c.a * (Math.sin(th) - Math.sin(BUMP)), droop: c.a * (Math.sin(th0) - Math.sin(th)),
    // Shock coefficient that gives the wanted share of critical damping at the wheel.
    cs: c.zeta * 2 * Math.sqrt(Math.max(rate, 1) * c.M) / lever ** 2,
  };
}

/** @param {string} preset */
export function makeSetup(preset) {
  const p = PRESETS[preset];
  return { preset, s: p.s, R: p.R, d: p.d, L: p.L, a: p.a, M: p.M, m: p.m, free: p.free, zeta: p.zeta, kt: p.kt,
    road: 'rough', speed: 20, height: 0.2 };
}

export const TRACE = 720;

export function makeSim() {
  return {
    t: 0, x: -2, z: 0, vz: 0, th: 0, vth: 0, h: 0, spin: 0,
    N: 0, acc: 0, accShown: 0, tau: 0, tauPeak: 0, gPeak: 0, shockP: 0, hits: 0, bumps: 0, inStop: 0,
    broken: false,
    trRoad: new Float32Array(TRACE), trWheel: new Float32Array(TRACE), trHull: new Float32Array(TRACE), trN: 0, trT: 0,
  };
}

/** Put the station down with the wheel just touching the ground.
 * @param {ReturnType<typeof makeSim>} S @param {ReturnType<typeof makeSetup>} c @param {number} [lift] */
export function placeSim(S, c, lift = 0) {
  Object.assign(S, makeSim());
  const q = statics(c);
  S.th = lift > 0 ? c.free * DEG : q.th;
  S.z = c.R + c.a * Math.sin(S.th) - (lift > 0 ? 0 : (c.M + c.m) * g / c.kt) + lift;
}

/** Advance one DT. `q` is statics(c).
 * @param {ReturnType<typeof makeSim>} S @param {ReturnType<typeof makeSetup>} c
 * @param {ReturnType<typeof statics>} q */
export function step(S, c, q) {
  const v = c.speed / 3.6, a = c.a, th = S.th, w = S.vth, cs = Math.cos(th), sn = Math.sin(th);
  const I = c.m * a * a * 1.15;
  S.t += DT; S.x += v * DT;
  if (S.x < 0 && v === 0) S.x = 0;

  // Rubber tyre on the ground. It can push but never pull.
  const h = rolled(c.road, S.x, c.height, c.R), vh = (h - S.h) / DT; S.h = h;
  const yw = S.z - a * sn, vw = S.vz - a * cs * w, pen = h + c.R - yw;
  const ct = 0.3 * Math.sqrt(c.kt * c.m);
  let N = pen > 0 ? c.kt * pen + ct * (vh - vw) : 0;
  if (N < 0) N = 0;
  S.N = N;

  // Torsion bar: torque in proportion to twist.
  const th0 = c.free * DEG, twist = th0 - th;
  let T = 0;
  if (!S.broken) {
    T += q.k * twist;
    S.tau = Math.abs(G_STEEL * c.d * twist / (2 * c.L));
    if (S.tau > S.tauPeak) S.tauPeak = S.tau;
    if (S.tau > TAU_BREAK) S.broken = true;
  } else S.tau = 0;

  // Shock absorber: softer in bump than in rebound, with blow-off valves at high speed.
  const lever = shockLever(a, th), vs = lever * w;
  const F = q.cs * (vs < 0 ? 0.6 : 1.4) * vs / (1 + Math.abs(vs) * 0.6);
  T -= F * lever;
  S.shockP += (F * vs - S.shockP) * DT / 1.5;

  // Travel stops.
  const up = BUMP - th;
  if (up > 0) {
    T += q.k * (5 * up + 260 * up * up * up) - q.k * 0.08 * w;
    if (!S.inStop) S.bumps++;
  }
  const hard = HARD - th;
  if (hard > 0) {
    T += q.k * 60 * hard - q.k * 0.05 * w;
    if (S.inStop < 2) S.hits++;
  }
  S.inStop = hard > 0 ? 2 : up > 0 ? 1 : 0;
  const down = th - th0 - 6 * DEG;
  if (down > 0) T -= q.k * 30 * down + q.k * 0.05 * w;

  // Friction where the arm turns in its housing.
  const mu = 0.06;
  T -= mu * N * 0.105 * c.s * Math.tanh(w / SOFT);

  // Equations of motion (Lagrange), solved as a 2x2 system.
  const A11 = c.M + c.m, A12 = -c.m * a * cs, b1 = -A11 * g + N - c.m * a * sn * w * w, b2 = (c.m * g - N) * a * cs + T;
  const det = A11 * I - A12 * A12, az = (I * b1 - A12 * b2) / det, aw = (A11 * b2 - A12 * b1) / det;
  S.vz += az * DT; S.vth += aw * DT; S.z += S.vz * DT; S.th += S.vth * DT;
  S.spin += v / c.R * DT;
  S.acc = az / g;
  S.accShown += (S.acc - S.accShown) * DT / 0.02;
  if (S.t > 1 && Math.abs(S.accShown) > S.gPeak) S.gPeak = Math.abs(S.accShown);

  S.trT += DT;
  if (S.trT >= 1 / 120) {
    S.trT -= 1 / 120;
    const i = S.trN++ % TRACE, rest = c.a * Math.sin(q.th);
    S.trRoad[i] = h; S.trWheel[i] = S.z - a * Math.sin(S.th) - c.R; S.trHull[i] = S.z - c.R - rest;
  }
}
