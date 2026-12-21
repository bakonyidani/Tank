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
 *  free:number, zeta:number, kt:number, range:Record<string,[number,number,number]>}} Preset */

/** The carrier's bar and arm are the M113 figures in Aly et al.; the rest is typical for the class.
 * @type {Record<string, Preset>} */
export const PRESETS = {
  tank: { name: '50 t tank', s: 1, R: 0.33, d: 0.060, L: 2.10, a: 0.50, M: 3200, m: 260, free: 43, zeta: 0.3, kt: 2.2e6,
    range: { d: [0.045, 0.068, 0.001], L: [1.6, 2.4, 0.05], a: [0.42, 0.6, 0.01], M: [1500, 5000, 100], free: [30, 55, 1] } },
  carrier: { name: '12 t carrier', s: 0.68, R: 0.305, d: 0.0366, L: 1.51, a: 0.335, M: 1050, m: 75, free: 43, zeta: 0.3, kt: 0.9e6,
    range: { d: [0.026, 0.044, 0.0002], L: [1.2, 1.8, 0.05], a: [0.29, 0.42, 0.005], M: [500, 1800, 50], free: [30, 55, 1] } },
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
    torque: 320, road: 'rough', speed: 20, height: 0.2 };
}

export const TRACE = 720;

export function makeSim() {
  return {
    t: 0, x: -2, z: 0, vz: 0, th: 0, vth: 0, h: 0, spin: 0,
    N: 0, acc: 0, accShown: 0, tau: 0, tauPeak: 0, gPeak: 0, shockP: 0, hits: 0, bumps: 0, inStop: 0,
    // Slow troubles, 0..1. These are illustrative and sped up a lot.
    hubOil: 1, grease: 1, heat: 0, loose: 0, armOut: 0, barOut: 0,
    broken: false, wheelOff: false, armOff: false,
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

/** True while the bar is gripped at both ends. */
export const springWorks = (S, has) => has.bar && has.anchor && !S.broken && S.barOut < 1;

/** Advance one DT. `q` is statics(c). `has` maps part id to fitted or not.
 * @param {ReturnType<typeof makeSim>} S @param {ReturnType<typeof makeSetup>} c
 * @param {ReturnType<typeof statics>} q @param {Record<string, boolean>} has */
export function step(S, c, q, has) {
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
  if (springWorks(S, has)) {
    T += q.k * twist;
    S.tau = Math.abs(G_STEEL * c.d * twist / (2 * c.L));
    if (S.tau > S.tauPeak) S.tauPeak = S.tau;
    if (S.tau > TAU_BREAK) S.broken = true;
  } else S.tau = 0;

  // Shock absorber: softer in bump than in rebound, with blow-off valves at high speed.
  if (has.shock) {
    const lever = shockLever(a, th), vs = lever * w;
    let F = q.cs * (vs < 0 ? 0.6 : 1.4) * vs / (1 + Math.abs(vs) * 0.6);
    if (!has.tubes) F *= Math.abs(vs) < 0.06 ? 0 : 0.4;
    T -= F * lever;
    S.shockP += (F * vs - S.shockP) * DT / 1.5;
  } else S.shockP = 0;

  // Travel stops.
  const up = BUMP - th;
  if (has.bump && up > 0) {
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
  const mu = has.bushes ? 0.06 + 0.2 * (1 - S.grease) : 0.45;
  T -= mu * N * 0.105 * c.s * Math.tanh(w / SOFT);

  // Equations of motion (Lagrange), solved as a 2x2 system.
  const A11 = c.M + c.m, A12 = -c.m * a * cs, b1 = -A11 * g + N - c.m * a * sn * w * w, b2 = (c.m * g - N) * a * cs + T;
  const det = A11 * I - A12 * A12, az = (I * b1 - A12 * b2) / det, aw = (A11 * b2 - A12 * b1) / det;
  S.vz += az * DT; S.vth += aw * DT; S.z += S.vz * DT; S.th += S.vth * DT;
  S.spin += v / c.R * DT;
  S.acc = az / g;
  S.accShown += (S.acc - S.accShown) * DT / 0.02;
  if (S.t > 1 && Math.abs(S.accShown) > S.gPeak) S.gPeak = Math.abs(S.accShown);

  slowTroubles(S, c, has, v, w);

  S.trT += DT;
  if (S.trT >= 1 / 120) {
    S.trT -= 1 / 120;
    const i = S.trN++ % TRACE, rest = c.a * Math.sin(q.th);
    S.trRoad[i] = h; S.trWheel[i] = S.z - a * Math.sin(S.th) - c.R; S.trHull[i] = S.z - c.R - rest;
  }
}

/** How well the hub nut holds the bearings: play below 0, pinch above 0. */
export function hubFit(c, has) {
  if (!has.nut) return -1;
  const lo = 200, hi = has.sleeve ? 430 : 230;
  return c.torque < lo ? (c.torque - lo) / lo : c.torque > hi ? Math.min(1, (c.torque - hi) / 170) : 0;
}

/** Leaks, heat and creeping parts. Not real rates: hours of running are squeezed into seconds. */
function slowTroubles(S, c, has, v, w) {
  const run = v / 6 * DT, rock = Math.abs(w) * DT;
  if (!has.hubSeal || !has.cap) S.hubOil = Math.max(0, S.hubOil - run / (has.cap || has.hubSeal ? 25 : 12));
  if (!has.armSeal) S.grease = Math.max(0, S.grease - rock / 20);
  const fit = hubFit(c, has), bare = (has.brgIn ? 0 : 1) + (has.brgOut ? 0 : 1);
  const hot = Math.min(1, 0.12 + (1 - S.hubOil) * 0.6 + Math.max(0, fit) * 0.7 + bare * 0.35) * Math.min(1, v / 6);
  S.heat += (hot - S.heat) * DT / 6;
  if (!has.nut) S.loose += run / 5;
  else if (!has.washer) S.loose += run / (fit < 0 ? 12 : 30);
  if (S.loose >= 1) S.wheelOff = true;
  if (!has.retainer) { S.armOut += rock / 30; if (S.armOut >= 1) S.armOff = true; }
  if (has.bar && !has.plug) S.barOut = Math.min(1, S.barOut + rock / 30);
}

/** Why the rig cannot run, or an empty string. */
export function cannotRun(has) {
  if (!has.hull || !has.arm) return 'Fit the swing arm first.';
  if (!has.wheel) return 'Fit the road wheel first.';
  return '';
}

/** What is going wrong now, worst first. @returns {string[]} */
export function findings(S, c, q, has) {
  const f = [];
  if (S.wheelOff) f.push('The wheel came off the spindle.');
  if (S.armOff) f.push('The arm slid out of its housing.');
  if (S.broken) f.push(`The bar snapped at ${Math.round(TAU_BREAK / 1e6)} MPa. The hull is on its stop.`);
  else if (!has.bar) f.push('No torsion bar, so the hull is on its stop.');
  else if (!has.anchor) f.push('The bar spins freely because nothing holds its far end.');
  else if (S.barOut >= 1) f.push('The bar crept out of its splines, so the spring is gone.');
  else if (!has.plug) f.push(`Bar creeping out: ${Math.round(S.barOut * 100)}%.`);
  if (S.hits) f.push(`Steel hit steel ${S.hits} time${S.hits > 1 ? 's' : ''}.`);
  if (!has.shock) f.push('No shock absorber, so only friction stops the bouncing.');
  else if (!has.tubes) f.push('Shock bolts are knocking in squashed rubber.');
  if (!S.wheelOff && S.loose > 0.02) f.push(`Hub nut ${has.nut ? 'unscrewing' : 'missing, wheel walking off'}: ${Math.round(S.loose * 100)}%.`);
  if (!has.retainer && !S.armOff) f.push(`Arm walking out: ${Math.round(S.armOut * 100)}%.`);
  if (!has.bushes) f.push('The arm is grinding on bare steel.');
  else if (!has.spacer) f.push('The arm bushings are creeping together.');
  if (S.grease < 0.98) f.push(`Arm grease left: ${Math.round(S.grease * 100)}%.`);
  if (S.hubOil < 0.98) f.push(`Hub oil left: ${Math.round(S.hubOil * 100)}%.`);
  if (!has.brgIn || !has.brgOut) f.push('The wheel is not held square on its bearings.');
  const fit = hubFit(c, has);
  if (has.nut && fit < 0) f.push('Hub nut is loose: the bearings have play.');
  if (fit > 0) f.push(has.sleeve ? 'Hub nut is too tight: the sleeve is crushed flat and the bearings are pinched.' : 'No crush sleeve, so the nut is pinching the bearings.');
  if (S.heat > 0.55) f.push('The hub is running hot.');
  if (q.tauBump > TAU_BREAK) f.push('This bar would break before the arm reaches the bump stop.');
  return f;
}
