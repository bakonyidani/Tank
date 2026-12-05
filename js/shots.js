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

const ray = new THREE.Ray(), a = new THREE.Vector3(), b = new THREE.Vector3(), hitP = new THREE.Vector3();

/**
 * First target the segment p0 → p1 passes through, with how far along (0..1).
 * @param {import('./world.js').Target[]} targets @param {number[]} p0 @param {number[]} p1
 * @returns {{target:import('./world.js').Target, f:number}|null}
 */
function firstHit(targets, p0, p1) {
  /** @type {{target:import('./world.js').Target, f:number}|null} */
  let best = null;
  for (const t of targets) {
    a.fromArray(p0).applyMatrix4(t.inv);
    b.fromArray(p1).applyMatrix4(t.inv);
    const len = a.distanceTo(b);
    if (len === 0) continue;
    ray.set(a, b.clone().sub(a).divideScalar(len));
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

  // Tracers: bright dots a fixed number of pixels across, so they read at any range and in every sight.
  const tracerPos = new Float32Array(MAX_TRACERS * 3);
  const tracerGeo = new THREE.BufferGeometry();
  tracerGeo.setAttribute('position', new THREE.BufferAttribute(tracerPos, 3));
  const tracers = new THREE.Points(tracerGeo, new THREE.PointsMaterial({color:0xff5a2a, size:4, sizeAttenuation:false, fog:false, depthWrite:false}));
  tracers.frustumCulled = false;
  scene.add(tracers);
  function drawTracers() {
    let n = 0;
    for (const f of flying) {
      const s = f.shot;
      if (n >= MAX_TRACERS || !s.round.trace || s.t > s.round.trace || s.t < 0.03) continue; // lights a moment after the muzzle
      tracerPos.set(s.p, n * 3);
      n++;
    }
    tracerGeo.setDrawRange(0, n);
    /** @type {THREE.BufferAttribute} */ (tracerGeo.getAttribute('position')).needsUpdate = true;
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
