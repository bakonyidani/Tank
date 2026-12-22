// Bow machine-gun range, the rules: the road the tank follows, where and when the pop-up targets rise,
// and what happens to each one. Every run is planned afresh, so nobody can learn it by heart.
// Places along the road are given by `u`, metres north of the start. Pure: no DOM, no Three.js.

/** Speed on the road, m/s (8 mph). */
export const ROAD_SPEED = 3.6;
/** Pulling away and stopping, m/s². */
const ROAD_ACCEL = 0.9;
/** Pop-ups in one run, and the road between them: each rises somewhere in its own stretch. */
export const POPUPS = 20;
const FIRST_AT = 25, STRETCH = 27;
/** Where the tank starts to brake: past the last target. */
export const ROAD_END = FIRST_AT + POPUPS * STRETCH + 45;
/** Seconds a target stays up if nobody hits it. */
const UP_TIME = {min:5, max:8};
/** Seconds to rise and to fall. */
const RISE = 0.35, FALL = 0.25;
/** Targets stay inside this bearing off the bow while they are up, a little less than the ball mount's 20°. */
export const MAX_BEARING = 17;
/** Distance ahead at which a target rises, and how far off the road's middle it stands, m. */
const AHEAD = {min:38, max:62}, OFFSET = {min:6, max:20};

/** The road winds gently: sideways offset (m, + east) at u. @param {number} u */
export const roadX = (u) => 14 * Math.sin(u * 2 * Math.PI / 420) - 5 * Math.sin(u * 2 * Math.PI / 170);
/** Sideways metres per metre north. @param {number} u */
const roadSlope = (u) => 14 * 2 * Math.PI / 420 * Math.cos(u * 2 * Math.PI / 420) - 5 * 2 * Math.PI / 170 * Math.cos(u * 2 * Math.PI / 170);
/** Heading of the road, degrees clockwise from north. @param {number} u */
export const roadHeading = (u) => Math.atan(roadSlope(u)) * 180 / Math.PI;

/** Bearing of a point off the bow of a tank at u, degrees, + right. @param {number} u @param {number} x @param {number} z */
export function bearingFrom(u, x, z) {
  return Math.atan2(x - roadX(u), -z - u) * 180 / Math.PI - roadHeading(u);
}

/**
 * @typedef {Object} Popup
 * @property {number} x
 * @property {number} z
 * @property {number} popAt   the tank's u when it rises
 * @property {number} upFor   s it stays up
 * @property {'waiting'|'rising'|'up'|'falling'|'done'} state
 * @property {number} t       s in this state
 * @property {number} raise   0 lying down .. 1 upright
 * @property {boolean} hit
 */

/** Can the bow gun reach a point all the while the tank drives `travel` metres on from u? The road winds, so look along the way. */
function inArc(/** @type {number} */ u, /** @type {number} */ travel, /** @type {number} */ x, /** @type {number} */ z) {
  for (let i = 0; i <= 4; i++) if (Math.abs(bearingFrom(u + travel * i / 4, x, z)) > MAX_BEARING) return false;
  return true;
}

/**
 * Plan a run: random place, side, moment and time up, kept to spots the bow gun can reach the whole time.
 * @param {() => number} [rand] @returns {Popup[]}
 */
export function planPopups(rand = Math.random) {
  const between = (/** @type {{min:number, max:number}} */ r) => r.min + rand() * (r.max - r.min);
  /** @type {Popup[]} */
  const out = [];
  for (let i = 0; i < POPUPS; i++) {
    let side = rand() < 0.5 ? -1 : 1;
    const popAt = FIRST_AT + (i + rand() * 0.8) * STRETCH;
    const upFor = between(UP_TIME), travel = (RISE + upFor) * ROAD_SPEED;
    let at = 0, x = 0;
    for (let k = 1; ; k++) {
      // In a bend one side can be out of the gun's reach altogether: try the other.
      if (k % 40 === 0) side = -side;
      const a = popAt + between(AHEAD), px = roadX(a) + side * between(OFFSET);
      if (!inArc(popAt, travel, px, -a)) continue;
      at = a; x = px;
      break;
    }
    out.push({x, z:-at, popAt, upFor, state:'waiting', t:0, raise:0, hit:false});
  }
  return out;
}

/** @typedef {{u:number, v:number, accel:number}} RoadDrive  place along the road, speed, acceleration */

/** The driver on this range: pulls away, holds the speed, stops at the end. @param {RoadDrive} d @param {number} dt */
export function stepRoad(d, dt) {
  const v0 = d.v;
  d.v = d.u < ROAD_END ? Math.min(ROAD_SPEED, d.v + ROAD_ACCEL * dt) : Math.max(0, d.v - ROAD_ACCEL * dt);
  d.accel = dt > 0 ? (d.v - v0) / dt : 0;
  d.u += d.v * dt / Math.hypot(1, roadSlope(d.u)); // v runs along the road, u straight north
}

/**
 * Advance every pop-up. Returns true when the set of upright targets has changed.
 * @param {Popup[]} list @param {number} u where the tank is @param {number} dt
 */
export function stepPopups(list, u, dt) {
  let changed = false;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.state === 'done') continue;
    if (p.state === 'waiting') { if (u >= p.popAt) { p.state = 'rising'; p.t = 0; } continue; }
    p.t += dt;
    if (p.state === 'rising') {
      p.raise = Math.min(1, p.t / RISE);
      if (p.raise === 1) { p.state = 'up'; p.t = 0; changed = true; }
    } else if (p.state === 'up') {
      if (p.t >= p.upFor) { p.state = 'falling'; p.t = 0; changed = true; }
    } else {
      p.raise = Math.max(0, 1 - p.t / FALL);
      if (p.raise === 0) p.state = 'done';
    }
  }
  return changed;
}

/** A round struck it: down it goes. False if it was not standing. @param {Popup} p */
export function hitPopup(p) {
  if (p.state !== 'up') return false;
  p.hit = true; p.state = 'falling'; p.t = 0;
  return true;
}

/** Targets hit, and targets shown so far. @param {Popup[]} list @param {{hits:number, shown:number}} out reused */
export function score(list, out) {
  out.hits = out.shown = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i].hit) out.hits++;
    if (list[i].state !== 'waiting') out.shown++;
  }
  return out;
}
