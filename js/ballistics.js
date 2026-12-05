// Simple exterior ballistics for the 75 mm M3: gravity plus quadratic drag, flat ground.
// Used for the reticle's range lines now, and for real shots later, so the two always agree.

const G = 9.81;

/**
 * @typedef {Object} Round
 * @property {string} name
 * @property {number} v0  muzzle velocity, m/s
 * @property {number} k   drag factor, 1/m (deceleration = k·v²)
 */

/** @type {Record<'ap'|'he', Round>} */
export const ROUNDS = {
  ap:{name:'APC M61', v0:619, k:0.00008},
  he:{name:'HE M48', v0:463, k:0.00012}
};

/** Height of the shot (m) when it has travelled `range` metres downrange. @param {Round} r @param {number} theta rad @param {number} range */
function heightAt(r, theta, range) {
  let x = 0, y = 0, vx = r.v0 * Math.cos(theta), vy = r.v0 * Math.sin(theta);
  const dt = 0.004;
  while (x < range) {
    const v = Math.hypot(vx, vy);
    vx += -r.k * v * vx * dt;
    vy += (-G - r.k * v * vy) * dt;
    x += vx * dt;
    y += vy * dt;
    if (vx <= 1) return -Infinity;
  }
  return y;
}

/** Gun elevation above the line of sight needed to hit at `range` m, in mils (6400 to the circle). @param {Round} r @param {number} range */
export function superElevationMils(r, range) {
  let lo = 0, hi = 0.2;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (heightAt(r, mid, range) < 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2 * 3200 / Math.PI;
}

/** @param {number} deg */
export const degToMils = (deg) => deg * 6400 / 360;
