// Collisions on the ground plane: everything is a rectangle seen from above (an oriented box).
// Obstacles come in three kinds:
//   'none'  : looks only, the tank passes through (bushes, if we ever get them)
//   'crush' : the tank rolls over it and flattens it (marker posts, railings, later soldiers)
//   'solid' : the tank cannot go through; hitting it stops the tank dead (buildings)
//   'trap'  : stops the tank and wrecks a track, so it cannot move again (Czech hedgehogs)
// Pure: no DOM, no Three.js.

/** M4A3 (75) hull footprint, metres: 232.5 in long, 103 in wide (no gun, no sandshields). */
export const TANK_SIZE = {length:5.91, width:2.62};

/**
 * @typedef {'none'|'crush'|'solid'|'trap'} ObstacleKind
 * @typedef {Object} Box2  rectangle on the ground
 * @property {number} x        centre, m (east)
 * @property {number} z        centre, m (south; north is -z)
 * @property {number} hw       half width across, m
 * @property {number} hl       half length along the heading, m
 * @property {number} heading  degrees clockwise from north
 * @typedef {Box2 & {kind:ObstacleKind, name:string, hit?:boolean}} Obstacle
 */

const D = Math.PI / 180;

/** The tank's footprint at a position. @param {{x:number, z:number, heading:number}} t @returns {Box2} */
export function tankBox(t) {
  return {x:t.x, z:t.z, hw:TANK_SIZE.width / 2, hl:TANK_SIZE.length / 2, heading:t.heading};
}

/** Unit axes of a box: [across, along]. Along points to the box's heading (north = -z). @param {Box2} b */
function axes(b) {
  const s = Math.sin(b.heading * D), c = Math.cos(b.heading * D);
  return [[c, s], [s, -c]];
}

/** Half of a box's shadow on an axis. @param {Box2} b @param {number[][]} ax @param {number[]} n */
const reach = (b, ax, n) => b.hw * Math.abs(ax[0][0] * n[0] + ax[0][1] * n[1]) + b.hl * Math.abs(ax[1][0] * n[0] + ax[1][1] * n[1]);

/** Do two boxes overlap? Separating-axis test on the four edge directions. @param {Box2} a @param {Box2} b */
export function overlap(a, b) {
  const aa = axes(a), ba = axes(b);
  const dx = b.x - a.x, dz = b.z - a.z;
  // Quick reject on distance before the full test.
  const ra = Math.hypot(a.hw, a.hl), rb = Math.hypot(b.hw, b.hl);
  if (dx * dx + dz * dz > (ra + rb) * (ra + rb)) return false;
  for (const n of [...aa, ...ba]) {
    if (Math.abs(dx * n[0] + dz * n[1]) > reach(a, aa, n) + reach(b, ba, n)) return false;
  }
  return true;
}

/**
 * Everything the tank's footprint touches.
 * @param {{x:number, z:number, heading:number}} t @param {Obstacle[]} obstacles
 * @returns {{solid:Obstacle|null, trap:Obstacle|null, crushed:Obstacle[]}}  crushed: 'crush' obstacles touched for the first time
 */
export function touching(t, obstacles) {
  const box = tankBox(t);
  /** @type {Obstacle|null} */
  let solid = null, trap = null;
  /** @type {Obstacle[]} */
  const crushed = [];
  for (const o of obstacles) {
    if (o.kind === 'none' || o.hit) continue; // a flattened post, or a trap that has already done its damage
    if (!overlap(box, o)) continue;
    if (o.kind === 'solid') solid = solid || o;
    else if (o.kind === 'trap') trap = trap || o;
    else crushed.push(o);
  }
  return {solid, trap, crushed};
}

/** Below this closing speed a solid hit is a bump, above it a crash. m/s (about 2 mph). */
export const CRASH_SPEED = 1;
