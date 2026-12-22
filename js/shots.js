// Shots in flight: flies each shot with js/ballistics.js at a fixed step and stops it at the first thing
// it meets, a range target or the ground plane. Call update(dt) every frame.
//
// Data-oriented: every shot lives in one preallocated Float64Array (see SHOT_STRIDE in ballistics.js),
// used as a ring. New shots go in at the end of a sliding window; shots that land are marked dead and
// the window's start moves past them. Firing, flying, hitting and drawing tracers allocate nothing, so a
// long machine-gun burst makes no garbage for the browser to collect.
import * as THREE from 'three';
import {advance, SHOT_DT, SHOT_STRIDE, ROUNDS, MG_ROUNDS} from './ballistics.js';

/**
 * What a shot hit. One object is reused for every impact: read it inside onImpact, do not keep it.
 * @typedef {Object} Impact
 * @property {import('./ballistics.js').Round} round
 * @property {number[]} point     where it hit, world metres
 * @property {number} t           time of flight, s
 * @property {number} v           speed at impact, m/s
 * @property {number} range       horizontal distance from the muzzle, m
 * @property {import('./world.js').Target|null} target  what it hit, or null for the ground
 */

/** Shots that can be in the air at once. Two MGs at 500 rpm with 15 s flights need about 250. */
const CAP = 1024;
/** Every round the guns can fire, so a shot stores a small index instead of a reference. */
const ROUND_LIST = [...Object.values(ROUNDS), ...Object.values(MG_ROUNDS)];
const MAX_TRACERS = 128;
const STREAK_S = 0.04; // seconds of flight the tracer streak covers
const MAX_FLIGHT = 60; // s; anything still up after this is dropped

const ray = new THREE.Ray(), a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3(), hitP = new THREE.Vector3();

/**
 * @param {THREE.Scene} scene
 * @param {import('./world.js').Target[]} targets  may be swapped in place (scenarios); spheres are rebuilt when it changes
 * @param {(hit:Impact) => void} onImpact
 * @param {(x:number, z:number) => number} [groundAt]  ground height (hills); the y = 0 plane is always the floor
 */
export function createShots(scene, targets, onImpact, groundAt = () => 0) {
  const S = new Float64Array(CAP * SHOT_STRIDE); // x y z, vx vy vz, t
  const left = new Float64Array(CAP);            // time not yet stepped, s
  const fromX = new Float64Array(CAP), fromZ = new Float64Array(CAP); // muzzle, for the range
  const round = new Uint8Array(CAP);             // index into ROUND_LIST
  const alive = new Uint8Array(CAP);
  let head = 0, count = 0;                       // the window: slots head .. head + count - 1 (wrapping)

  // Bounding spheres of the targets in world space, for a cheap test before the exact box test.
  // Targets stand still; rebuilt only when the list changes (a different scenario).
  let sphereN = -1, sphereFirst = /** @type {import('./world.js').Target|undefined} */ (undefined);
  const sph = new Float64Array(64 * 4); // cx cy cz r
  function refreshSpheres() {
    if (sphereN === targets.length && sphereFirst === targets[0]) return;
    sphereN = Math.min(64, targets.length);
    sphereFirst = targets[0];
    for (let i = 0; i < sphereN; i++) {
      const t = targets[i];
      t.group.updateWorldMatrix(true, false);
      t.box.getCenter(a).applyMatrix4(t.group.matrixWorld);
      sph[i * 4] = a.x; sph[i * 4 + 1] = a.y; sph[i * 4 + 2] = a.z;
      sph[i * 4 + 3] = t.box.getSize(b).length() / 2;
    }
  }

  /** The list was changed in place (a target rose or fell): look at it again before the next step. */
  const targetsChanged = () => { sphereN = -1; };

  let hitIndex = -1, hitF = 0;
  /** First target the segment p0 → p1 passes through: sets hitIndex (or -1) and hitF (0..1 along). */
  function firstHit(/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ z0,
    /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ z1) {
    hitIndex = -1;
    const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0, seg2 = sx * sx + sy * sy + sz * sz;
    for (let i = 0; i < sphereN; i++) {
      const dx = x1 - sph[i * 4], dy = y1 - sph[i * 4 + 1], dz = z1 - sph[i * 4 + 2], r = sph[i * 4 + 3];
      // Far from this target's sphere: the step cannot touch it. (r + seg)² ≤ 2r² + 2seg², no square root needed.
      if (dx * dx + dy * dy + dz * dz > 2 * (r * r + seg2)) continue;
      const t = targets[i];
      a.set(x0, y0, z0).applyMatrix4(t.inv);
      b.set(x1, y1, z1).applyMatrix4(t.inv);
      const len = a.distanceTo(b);
      if (len === 0) continue;
      ray.set(a, dir.subVectors(b, a).divideScalar(len));
      if (!ray.intersectBox(t.box, hitP)) continue;
      const f = a.distanceTo(hitP) / len;
      if (f <= 1 && (hitIndex < 0 || f < hitF)) { hitIndex = i; hitF = f; }
    }
  }

  // Tracers: a bright head a fixed number of pixels across, so it reads at any range and in every sight,
  // plus a short streak behind it (what the eye keeps of a fast light). From behind, a tracer going away
  // shrinks to a dot that hardly moves: that is how they really look from the gun.
  const headPos = new Float32Array(MAX_TRACERS * 3);
  const streakPos = new Float32Array(MAX_TRACERS * 6);
  const headGeo = new THREE.BufferGeometry();
  const headAttr = new THREE.BufferAttribute(headPos, 3);
  headGeo.setAttribute('position', headAttr);
  const streakGeo = new THREE.BufferGeometry();
  const streakAttr = new THREE.BufferAttribute(streakPos, 3);
  streakGeo.setAttribute('position', streakAttr);
  const heads = new THREE.Points(headGeo, new THREE.PointsMaterial({color:0xff6a30, size:4, sizeAttenuation:false, fog:false, depthWrite:false}));
  const streaks = new THREE.LineSegments(streakGeo, new THREE.LineBasicMaterial({color:0xff8a50, fog:false, depthWrite:false}));
  heads.frustumCulled = streaks.frustumCulled = false;
  scene.add(heads, streaks);
  function drawTracers() {
    let n = 0;
    for (let j = 0; j < count && n < MAX_TRACERS; j++) {
      const i = (head + j) % CAP;
      if (!alive[i]) continue;
      const trace = ROUND_LIST[round[i]].trace, o = i * SHOT_STRIDE, t = S[o + 6];
      if (!trace || t > trace || t < 0.015) continue; // lights just off the muzzle
      const k = Math.min(STREAK_S, t);
      headPos[n * 3] = streakPos[n * 6] = S[o];
      headPos[n * 3 + 1] = streakPos[n * 6 + 1] = S[o + 1];
      headPos[n * 3 + 2] = streakPos[n * 6 + 2] = S[o + 2];
      streakPos[n * 6 + 3] = S[o] - S[o + 3] * k;
      streakPos[n * 6 + 4] = S[o + 1] - S[o + 4] * k;
      streakPos[n * 6 + 5] = S[o + 2] - S[o + 5] * k;
      n++;
    }
    headGeo.setDrawRange(0, n);
    streakGeo.setDrawRange(0, n * 2);
    headAttr.needsUpdate = true;
    streakAttr.needsUpdate = true;
  }

  /** @type {Impact} */
  const impact = {round:ROUND_LIST[0], point:[0, 0, 0], t:0, v:0, range:0, target:null};

  /**
   * Fire a round from a muzzle position with a velocity (world, m/s, already including the tank's own motion).
   * If the buffer is full the oldest shot is dropped.
   * @param {import('./ballistics.js').Round} r
   * @param {number} px @param {number} py @param {number} pz @param {number} vx @param {number} vy @param {number} vz
   */
  function fire(r, px, py, pz, vx, vy, vz) {
    if (count === CAP) { alive[head] = 0; head = (head + 1) % CAP; count--; }
    const i = (head + count) % CAP, o = i * SHOT_STRIDE;
    S[o] = px; S[o + 1] = py; S[o + 2] = pz; S[o + 3] = vx; S[o + 4] = vy; S[o + 5] = vz; S[o + 6] = 0;
    left[i] = 0;
    fromX[i] = px; fromZ[i] = pz;
    round[i] = Math.max(0, ROUND_LIST.indexOf(r));
    alive[i] = 1;
    count++;
  }

  /** @param {number} dt */
  function update(dt) {
    refreshSpheres();
    for (let j = 0; j < count; j++) {
      const i = (head + j) % CAP;
      if (!alive[i]) continue;
      const r = ROUND_LIST[round[i]], o = i * SHOT_STRIDE;
      left[i] += dt;
      let up = true, hit = -1;
      while (up && left[i] >= SHOT_DT) {
        const x0 = S[o], y0 = S[o + 1], z0 = S[o + 2], vx0 = S[o + 3], vy0 = S[o + 4], vz0 = S[o + 5], t0 = S[o + 6];
        up = advance(r, S, o, SHOT_DT);
        left[i] -= SHOT_DT;
        // Into a hill: back up to where the path crossed the ground, between the two ends of the step.
        const g1 = up ? groundAt(S[o], S[o + 2]) : 0;
        if (up && S[o + 1] < g1) {
          const d0 = y0 - groundAt(x0, z0), d1 = S[o + 1] - g1, k = d0 > 0 ? d0 / (d0 - d1) : 0;
          S[o] = x0 + (S[o] - x0) * k; S[o + 1] = y0 + (S[o + 1] - y0) * k; S[o + 2] = z0 + (S[o + 2] - z0) * k;
          S[o + 3] = vx0 + (S[o + 3] - vx0) * k; S[o + 4] = vy0 + (S[o + 4] - vy0) * k; S[o + 5] = vz0 + (S[o + 5] - vz0) * k;
          S[o + 6] = t0 + (S[o + 6] - t0) * k;
          up = false;
        }
        if (sphereN > 0) firstHit(x0, y0, z0, S[o], S[o + 1], S[o + 2]);
        if (sphereN > 0 && hitIndex >= 0) {
          // Hit a target before (or instead of) the ground: back up to the point of contact.
          const k = hitF;
          S[o] = x0 + (S[o] - x0) * k; S[o + 1] = y0 + (S[o + 1] - y0) * k; S[o + 2] = z0 + (S[o + 2] - z0) * k;
          S[o + 3] = vx0 + (S[o + 3] - vx0) * k; S[o + 4] = vy0 + (S[o + 4] - vy0) * k; S[o + 5] = vz0 + (S[o + 5] - vz0) * k;
          S[o + 6] = t0 + (S[o + 6] - t0) * k;
          hit = hitIndex;
          up = false;
        }
        if (S[o + 6] > MAX_FLIGHT) { alive[i] = 0; break; }
      }
      if (up || !alive[i]) continue;
      alive[i] = 0;
      impact.round = r;
      impact.point[0] = S[o]; impact.point[1] = S[o + 1]; impact.point[2] = S[o + 2];
      impact.t = S[o + 6];
      impact.v = Math.sqrt(S[o + 3] * S[o + 3] + S[o + 4] * S[o + 4] + S[o + 5] * S[o + 5]);
      impact.range = Math.hypot(S[o] - fromX[i], S[o + 2] - fromZ[i]);
      impact.target = hit >= 0 ? targets[hit] : null;
      onImpact(impact);
    }
    // Slide the window's start past shots that are done.
    while (count > 0 && !alive[head]) { head = (head + 1) % CAP; count--; }
    drawTracers();
  }

  return {fire, update, targetsChanged, inFlight:() => count};
}
