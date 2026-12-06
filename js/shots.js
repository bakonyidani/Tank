// Shots in flight: flies each shot with js/ballistics.js at a fixed step and stops it at the first thing
// it meets, a range target or the ground plane. Plain objects; call update(dt) every frame.
import * as THREE from 'three';
import {createShot, stepShot, SHOT_DT} from './ballistics.js';

/**
 * @typedef {Object} Impact
 * @property {import('./ballistics.js').Round} round
 * @property {number[]} point     where it hit, world metres
 * @property {number} t           time of flight, s
 * @property {number} v           speed at impact, m/s
 * @property {number} range       horizontal distance from the muzzle, m
 * @property {import('./world.js').Target|null} target  what it hit, or null for the ground
 */

const ray = new THREE.Ray(), a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3(), hitP = new THREE.Vector3();

/**
 * Bounding sphere of each target in world space, for a cheap first test before the exact one.
 * Targets do not move, so this is worked out once.
 * @type {WeakMap<import('./world.js').Target, {c:number[], r:number}>}
 */
const spheres = new WeakMap();
/** @param {import('./world.js').Target} t */
function sphereOf(t) {
  let s = spheres.get(t);
  if (!s) {
    const local = t.box.getCenter(new THREE.Vector3());
    const r = t.box.getSize(new THREE.Vector3()).length() / 2;
    const c = local.applyMatrix4(t.group.matrixWorld);
    s = {c:c.toArray(), r};
    spheres.set(t, s);
  }
  return s;
}

/**
 * First target the segment p0 → p1 passes through, with how far along (0..1).
 * @param {import('./world.js').Target[]} targets @param {number[]} p0 @param {number[]} p1
 * @returns {{target:import('./world.js').Target, f:number}|null}
 */
function firstHit(targets, p0, p1) {
  /** @type {{target:import('./world.js').Target, f:number}|null} */
  let best = null;
  const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  for (const t of targets) {
    // Far from this target's sphere: the segment cannot touch it (a step is at most a few metres).
    const s = sphereOf(t);
    if (Math.hypot(p1[0] - s.c[0], p1[1] - s.c[1], p1[2] - s.c[2]) > s.r + segLen) continue;
    a.fromArray(p0).applyMatrix4(t.inv);
    b.fromArray(p1).applyMatrix4(t.inv);
    const len = a.distanceTo(b);
    if (len === 0) continue;
    ray.set(a, dir.subVectors(b, a).divideScalar(len));
    if (!ray.intersectBox(t.box, hitP)) continue;
    const f = a.distanceTo(hitP) / len;
    if (f <= 1 && (!best || f < best.f)) best = {target:t, f};
  }
  return best;
}

const MAX_TRACERS = 128;

/**
 * @param {THREE.Scene} scene
 * @param {import('./world.js').Target[]} targets
 * @param {(hit:Impact) => void} onImpact
 */
export function createShots(scene, targets, onImpact) {
  /** @type {{shot:import('./ballistics.js').Shot, from:number[], left:number}[]} */
  const flying = [];

  // Tracers: a bright head a fixed number of pixels across, so it reads at any range and in every sight,
  // plus a short streak behind it (what the eye keeps of a fast light). From behind, a tracer going away
  // shrinks to a dot that hardly moves: that is how they really look from the gun.
  const headPos = new Float32Array(MAX_TRACERS * 3);
  const streakPos = new Float32Array(MAX_TRACERS * 6);
  const headGeo = new THREE.BufferGeometry();
  headGeo.setAttribute('position', new THREE.BufferAttribute(headPos, 3));
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
  const heads = new THREE.Points(headGeo, new THREE.PointsMaterial({color:0xff6a30, size:4, sizeAttenuation:false, fog:false, depthWrite:false}));
  const streaks = new THREE.LineSegments(streakGeo, new THREE.LineBasicMaterial({color:0xff8a50, fog:false, depthWrite:false}));
  heads.frustumCulled = streaks.frustumCulled = false;
  scene.add(heads, streaks);
  const STREAK_S = 0.04; // seconds of flight the streak covers
  function drawTracers() {
    let n = 0;
    for (const f of flying) {
      const s = f.shot;
      if (n >= MAX_TRACERS || !s.round.trace || s.t > s.round.trace || s.t < 0.015) continue; // lights just off the muzzle
      headPos.set(s.p, n * 3);
      const k = Math.min(STREAK_S, s.t);
      streakPos.set(s.p, n * 6);
      streakPos.set([s.p[0] - s.v[0] * k, s.p[1] - s.v[1] * k, s.p[2] - s.v[2] * k], n * 6 + 3);
      n++;
    }
    headGeo.setDrawRange(0, n);
    streakGeo.setDrawRange(0, n * 2);
    /** @type {THREE.BufferAttribute} */ (headGeo.getAttribute('position')).needsUpdate = true;
    /** @type {THREE.BufferAttribute} */ (streakGeo.getAttribute('position')).needsUpdate = true;
  }

  /**
   * Fire a round from a muzzle position along a velocity (world, m/s, already including the tank's own motion).
   * @param {import('./ballistics.js').Round} round @param {number[]} p @param {number[]} v
   */
  function fire(round, p, v) {
    flying.push({shot:createShot(round, p, v), from:[...p], left:0});
  }

  /** @param {number} dt */
  function update(dt) {
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i], s = f.shot;
      f.left += dt;
      /** @type {import('./world.js').Target|null} */
      let hitTarget = null;
      let alive = true;
      while (alive && f.left >= SHOT_DT) {
        const p0 = s.p.slice(), v0 = s.v.slice(), t0 = s.t;
        alive = stepShot(s, SHOT_DT);
        f.left -= SHOT_DT;
        const h = firstHit(targets, p0, s.p);
        if (h) {
          // Hit a target before (or instead of) the ground: back up to the point of contact.
          const k = h.f; // fraction of this step (already trimmed at the ground if it landed)
          for (let j = 0; j < 3; j++) { s.p[j] = p0[j] + (s.p[j] - p0[j]) * k; s.v[j] = v0[j] + (s.v[j] - v0[j]) * k; }
          s.t = t0 + (s.t - t0) * k;
          hitTarget = h.target;
          alive = false;
        }
        if (s.t > 60) alive = false;
      }
      if (alive) continue;
      flying.splice(i, 1);
      onImpact({round:s.round, point:s.p.slice(), t:s.t, v:Math.hypot(s.v[0], s.v[1], s.v[2]),
        range:Math.hypot(s.p[0] - f.from[0], s.p[2] - f.from[2]), target:hitTarget});
    }
    drawTracers();
  }

  return {fire, update};
}
