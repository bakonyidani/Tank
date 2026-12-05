// Hull motion on its suspension: pitch, roll and heave as damped springs.
// Driven by the tank's own acceleration (squat and dive), by bumps in the ground while moving,
// and by the main gun's recoil, which rocks the hull along the line of fire for a couple of seconds.
// Also the M4's Westinghouse gyrostabilizer: it works in elevation only, and only partly, so the gun
// (and the gunner's sights, which follow it) is steadier than the hull but not still.

/**
 * @typedef {Object} HullMotion
 * @property {number} pitch   degrees, + nose up
 * @property {number} pitchV  deg/s
 * @property {number} roll    degrees, + right side up
 * @property {number} rollV   deg/s
 * @property {number} heave   metres, + up
 * @property {number} heaveV  m/s
 * @property {number} dist    metres driven, for the bump pattern
 * @property {number} accel   smoothed acceleration, m/s²
 * @property {number} stab    gyrostabilizer's correction to gun elevation, degrees
 */

/** Spring constants: natural frequency (Hz) and damping ratio. Low damping so recoil rocks a few times. */
const PITCH = {hz:1.1, zeta:0.14};
const ROLL = {hz:1.5, zeta:0.18};
const HEAVE = {hz:1.7, zeta:0.3};
const SQUAT = 0.7;       // degrees of pitch per m/s² of acceleration: squats pulling away, dives hard when braking
const BUMP_PITCH = 0.55; // degrees at full bounce on this flat field; rougher terrain will add its own
const BUMP_ROLL = 0.35;
const BUMP_HEAVE = 0.015;
const RECOIL_KICK = 9;   // deg/s added along the line of fire when the 75 mm fires
const STAB = {share:0.6, lag:0.2}; // stabilizer takes out 60% of the hull's pitch at the gun, about 0.2 s late

/** @returns {HullMotion} */
export const createHullMotion = () => ({pitch:0, pitchV:0, roll:0, rollV:0, heave:0, heaveV:0, dist:0, accel:0, stab:0});

/** Rough ground as a sum of a few waves over distance, about -1..1. @param {number} d @param {number} seed */
function ground(d, seed) {
  return 0.5 * Math.sin(d * 2.03 + seed) + 0.3 * Math.sin(d * 1.17 + seed * 2.1) + 0.2 * Math.sin(d * 0.71 + seed * 3.7)
    + 0.15 * Math.sin(d * 3.9 + seed * 1.3);
}

/** @param {number} x @param {number} v @param {number} target @param {{hz:number, zeta:number}} k @param {number} dt @returns {[number, number]} */
function spring(x, v, target, k, dt) {
  const w = 2 * Math.PI * k.hz;
  v += (-w * w * (x - target) - 2 * k.zeta * w * v) * dt;
  return [x + v * dt, v];
}

/**
 * @param {HullMotion} m @param {number} speed m/s @param {number} accel m/s², raw
 * @param {number} turretDeg @param {number} dt
 */
export function stepHull(m, speed, accel, turretDeg, dt) {
  m.dist += Math.abs(speed) * dt;
  m.accel += (accel - m.accel) * Math.min(1, dt / 0.05); // quick, so a sharp stop snaps the nose down and back
  const rough = Math.min(1, Math.abs(speed) / 4); // bumps build up with speed, nothing standing still
  const tPitch = m.accel * SQUAT + rough * BUMP_PITCH * ground(m.dist, 0.3);
  const tRoll = rough * BUMP_ROLL * ground(m.dist * 1.3, 5.1);
  const tHeave = rough * BUMP_HEAVE * ground(m.dist * 1.7, 9.4);
  // Small fixed substeps keep the springs stable at any frame rate.
  const n = Math.ceil(dt / (1 / 240));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    [m.pitch, m.pitchV] = spring(m.pitch, m.pitchV, tPitch, PITCH, h);
    [m.roll, m.rollV] = spring(m.roll, m.rollV, tRoll, ROLL, h);
    [m.heave, m.heaveV] = spring(m.heave, m.heaveV, tHeave, HEAVE, h);
  }
  // Stabilizer: chase the opposite of the hull's tilt along the gun.
  const a = turretDeg * Math.PI / 180;
  const tiltAtGun = m.pitch * Math.cos(a) + m.roll * Math.sin(a);
  m.stab += (-STAB.share * tiltAtGun - m.stab) * Math.min(1, dt / STAB.lag);
}

/** Recoil: the gun's kick rocks the hull back along the line of fire. @param {HullMotion} m @param {number} turretDeg */
export function recoil(m, turretDeg) {
  const a = turretDeg * Math.PI / 180;
  // Recoil pushes the turret back, high above the tracks: the end the gun points at lifts.
  m.pitchV += RECOIL_KICK * Math.cos(a);
  m.rollV += RECOIL_KICK * Math.sin(a) * 1.4; // narrower base across the hull, so it rolls more
}
