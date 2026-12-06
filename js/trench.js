// Trench crossing, on the ground plane. Pure: no DOM, no Three.js.
// We follow the leading end of the tracks (front when going forward, rear when reversing). While it hangs
// over a trench we add up how far it has gone. A narrow trench is bridged: the far lip comes under the
// tracks before the tank's weight passes the near lip (a nose dip going in, a lurch climbing out). A wide
// one is not: once the leading track end is a span past the near lip with nothing under it, the centre of
// gravity is over the gap and the tank tips in, pivoting on the near lip until the hull's end hits the floor.

/** Half the length of track on the ground (M4: 147 in), m: from the hull centre to the leading end of the tracks. */
export const TRACK_HALF = 1.87;
/** From the hull centre to its front (or rear) plate, m. */
export const HULL_HALF = 2.955;

/**
 * @typedef {{x1:number, x2:number, zs:number, width:number, depth:number}} Trench  x1..x2 across, zs south lip, width to the north lip
 * @typedef {Object} TrenchState
 * @property {number} gap      index of the trench under the leading track end, or -1
 * @property {number} gapDist  how far the leading end has gone over it, m
 * @property {boolean} stuck   tipped in
 * @property {number} tip      current tip angle, rad
 * @property {number} tipTarget  angle it settles at, rad
 * @property {number} tipDir   +1 nose first, -1 tail first
 * @property {number} tipS     hull centre's distance past the lip it pivots on, m
 */

/** @returns {TrenchState} */
export const createTrenchState = () => ({gap:-1, gapDist:0, stuck:false, tip:0, tipTarget:0, tipDir:0, tipS:0});

/** Which trench holds the point, or -1. @param {Trench[]} list @param {number} x @param {number} z */
export function trenchAt(list, x, z) {
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (x >= t.x1 && x <= t.x2 && z <= t.zs && z >= t.zs - t.width) return i;
  }
  return -1;
}

/**
 * After the hull has moved `ds` metres along its heading (signed, + forward), see what the trenches do.
 * @param {TrenchState} s @param {Trench[]} list @param {number} x @param {number} z hull centre after the move
 * @param {number} headingDeg @param {number} ds @param {number} span widest gap bridged, m
 * @returns {null|'dip'|'climb'|'tip'}
 */
export function stepTrench(s, list, x, z, headingDeg, ds, span) {
  if (s.stuck || ds === 0) return null;
  const dir = ds > 0 ? 1 : -1, a = headingDeg * Math.PI / 180;
  const px = x + Math.sin(a) * TRACK_HALF * dir, pz = z - Math.cos(a) * TRACK_HALF * dir;
  const i = trenchAt(list, px, pz);
  if (s.gap < 0) {
    if (i < 0) return null;
    s.gap = i; s.gapDist = 0;
    return 'dip';
  }
  if (i === s.gap) {
    s.gapDist += Math.abs(ds);
    const t = list[i];
    if (s.gapDist < span) return null;
    // Nothing under the leading end for a whole span: over it goes, pivoting on the near lip.
    s.stuck = true;
    s.tipDir = dir;
    s.tipS = s.gapDist - TRACK_HALF;
    s.tipTarget = Math.asin(Math.min(1, t.depth / (s.tipS + HULL_HALF)));
    return 'tip';
  }
  const crossed = s.gapDist > 0.5 * list[s.gap].width;
  s.gap = -1; s.gapDist = 0;
  return crossed ? 'climb' : null;
}
