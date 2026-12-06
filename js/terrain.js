// Ground height. Flat (y = 0) except for hills laid across the training track: each hill is one smooth
// sine hump along the track (north-south), flat-topped across it and fading out to the sides, so it
// never dips below 0 and the big flat ground plane can stay as it is underneath.
// Pure: no DOM, no Three.js. Cheap enough to call for every shot step.

/**
 * A hill across the track. Along z it rises as a sine hump; its steepest grade, at mid-slope, is
 * height·π/length (as a fraction: 0.3 = 30 %).
 * @typedef {Object} Hill
 * @property {number} z       centre, m (north is -z)
 * @property {number} length  foot to foot along the track, m
 * @property {number} height  m
 * @property {number} halfWidth  full height out to this distance either side of x = 0, m
 * @property {number} fade       then falls to nothing over this many metres, m
 */

/**
 * @typedef {Object} Terrain
 * @property {Hill[]} hills
 */

/** @param {Hill[]} hills @returns {Terrain} */
export const createTerrain = (hills) => ({hills});

/** Flat ground: the firing range. */
export const FLAT = createTerrain([]);

/** Steepest grade of a hill, as a fraction. @param {Hill} h */
export const maxGrade = (h) => h.height * Math.PI / h.length;

/** Hill length that gives a wanted steepest grade. @param {number} height @param {number} grade */
export const lengthFor = (height, grade) => height * Math.PI / grade;

/** Share of a hill's height at a distance x across the track: 1 on the top, easing to 0. @param {Hill} h @param {number} x */
function across(h, x) {
  const d = Math.abs(x) - h.halfWidth;
  if (d <= 0) return 1;
  if (d >= h.fade) return 0;
  return 0.5 * (1 + Math.cos(Math.PI * d / h.fade));
}

/** Ground height at (x, z), m. @param {Terrain} t @param {number} x @param {number} z */
export function heightAt(t, x, z) {
  let y = 0;
  for (let i = 0; i < t.hills.length; i++) {
    const h = t.hills[i], u = (z - h.z) / h.length + 0.5; // 0..1 from the south foot to the north foot
    if (u <= 0 || u >= 1) continue;
    const k = across(h, x);
    if (k > 0) y += h.height * 0.5 * (1 - Math.cos(2 * Math.PI * u)) * k;
  }
  return y;
}

/**
 * How the ground under the tank tilts it. Samples the four ends of the hull's footprint.
 * Writes into `out` (no allocation): y = mean height, pitch = nose-up angle (rad), roll = right-side-up angle (rad),
 * grade = sine of the slope along the heading (+ uphill), for the drivetrain.
 * @param {Terrain} t @param {number} x @param {number} z @param {number} headingDeg
 * @param {{y:number, pitch:number, roll:number, grade:number}} out
 */
export function tiltAt(t, x, z, headingDeg, out) {
  const a = headingDeg * Math.PI / 180, fx = Math.sin(a), fz = -Math.cos(a); // forward
  const L = 2.4, W = 1.05; // half track contact length and half track gauge, m
  const hf = heightAt(t, x + fx * L, z + fz * L), hb = heightAt(t, x - fx * L, z - fz * L);
  const hr = heightAt(t, x - fz * W, z + fx * W), hl = heightAt(t, x + fz * W, z - fx * W);
  out.y = (hf + hb + hr + hl) / 4;
  out.pitch = Math.atan2(hf - hb, 2 * L);
  out.roll = Math.atan2(hr - hl, 2 * W);
  out.grade = Math.sin(out.pitch);
  return out;
}
