// Shots in flight and what they do when they land: flies each shot with js/ballistics.js and
// shows a small burst where it hits the ground. Plain objects; call update(dt) every frame.
import * as THREE from 'three';
import {createShot, stepShot, SHOT_DT} from './ballistics.js';

/**
 * @typedef {Object} Impact
 * @property {import('./ballistics.js').Round} round
 * @property {number[]} point     where it hit, world metres
 * @property {number} t           time of flight, s
 * @property {number} v           speed at impact, m/s
 * @property {number} range       horizontal distance from the muzzle, m
 */

/**
 * @typedef {Object} Burst
 * @property {THREE.Group} g
 * @property {THREE.Mesh} flash
 * @property {THREE.Mesh[]} puffs
 * @property {number[][]} drift   per puff: x, y, z speed, m/s
 * @property {THREE.Mesh} scorch
 * @property {number} age
 */

const FLASH_MAT = new THREE.MeshBasicMaterial({color:0xffd27a, transparent:true, fog:false});
const SCORCH_MAT = new THREE.MeshBasicMaterial({color:0x1d1a12, transparent:true, opacity:0.75, depthWrite:false});
const PUFF_GEO = new THREE.IcosahedronGeometry(1, 1);
const FLASH_GEO = new THREE.SphereGeometry(1, 12, 8);
const SCORCH_GEO = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
const BURST_LIFE = 4;   // s until the dust has gone
const SCORCH_LIFE = 40; // s the mark stays on the ground

/**
 * @param {THREE.Scene} scene
 * @param {(hit:Impact) => void} onImpact
 */
export function createShots(scene, onImpact) {
  /** @type {{shot:import('./ballistics.js').Shot, from:number[], left:number}[]} */
  const flying = [];
  /** @type {Burst[]} */
  const bursts = [];
  /** Muzzle flash: one shared light-yellow ball, shown for a moment. */
  const muzzle = new THREE.Mesh(FLASH_GEO, FLASH_MAT.clone());
  muzzle.visible = false;
  scene.add(muzzle);
  let muzzleAge = 1;

  /**
   * Fire a round from a muzzle position along a velocity (world, m/s, already including the tank's own motion).
   * @param {import('./ballistics.js').Round} round @param {number[]} p @param {number[]} v
   */
  function fire(round, p, v) {
    flying.push({shot:createShot(round, p, v), from:[...p], left:0});
    muzzle.position.set(p[0], p[1], p[2]);
    muzzleAge = 0;
  }

  /** HE burst: flash, a few dust puffs that rise and spread, and a scorch mark. @param {number[]} at */
  function burst(at) {
    const g = new THREE.Group();
    g.position.set(at[0], 0, at[2]);
    const flash = new THREE.Mesh(FLASH_GEO, FLASH_MAT.clone());
    flash.position.y = 0.6;
    g.add(flash);
    /** @type {THREE.Mesh[]} */
    const puffs = [];
    /** @type {number[][]} */
    const drift = [];
    for (let i = 0; i < 9; i++) {
      const shade = 0x6b5a40 + Math.floor(Math.random() * 3) * 0x0a0a08;
      const m = new THREE.Mesh(PUFF_GEO, new THREE.MeshLambertMaterial({color:shade, transparent:true}));
      const a = Math.random() * Math.PI * 2, out = Math.random();
      m.position.set(Math.cos(a) * out, 0.5, Math.sin(a) * out);
      drift.push([Math.cos(a) * (1 + 3 * out), 4 + Math.random() * 7, Math.sin(a) * (1 + 3 * out)]);
      g.add(m);
      puffs.push(m);
    }
    const scorch = new THREE.Mesh(SCORCH_GEO, SCORCH_MAT.clone());
    scorch.position.y = 0.03;
    scorch.scale.setScalar(2.2);
    g.add(scorch);
    scene.add(g);
    bursts.push({g, flash, puffs, drift, scorch, age:0});
  }

  /** @param {number} dt */
  function update(dt) {
    // Shots: fixed steps, carrying the remainder to the next frame so timing is exact.
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      f.left += dt;
      let alive = true;
      while (alive && f.left >= SHOT_DT) {
        alive = stepShot(f.shot, SHOT_DT);
        f.left -= SHOT_DT;
        if (f.shot.t > 60) alive = false;
      }
      if (alive) continue;
      flying.splice(i, 1);
      const s = f.shot;
      burst(s.p);
      onImpact({round:s.round, point:s.p, t:s.t, v:Math.hypot(s.v[0], s.v[1], s.v[2]),
        range:Math.hypot(s.p[0] - f.from[0], s.p[2] - f.from[2])});
    }

    muzzleAge += dt;
    muzzle.visible = muzzleAge < 0.09;
    if (muzzle.visible) muzzle.scale.setScalar(0.4 + muzzleAge * 14);

    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.age += dt;
      const fl = /** @type {THREE.MeshBasicMaterial} */ (b.flash.material);
      b.flash.visible = b.age < 0.25;
      b.flash.scale.setScalar(1.5 + b.age * 16);
      fl.opacity = Math.max(0, 1 - b.age / 0.25);
      const life = Math.min(1, b.age / BURST_LIFE);
      b.puffs.forEach((m, k) => {
        const d = b.drift[k];
        const slow = Math.exp(-b.age * 1.6); // dust thrown up fast, then hangs
        m.position.x += d[0] * slow * dt;
        m.position.y += d[1] * slow * dt;
        m.position.z += d[2] * slow * dt;
        m.scale.setScalar(1 + 4 * Math.sqrt(life)); // a 75 mm HE burst throws up a cloud several metres across
        const mat = /** @type {THREE.MeshLambertMaterial} */ (m.material);
        mat.opacity = 0.9 * (1 - life);
        m.visible = life < 1;
      });
      const sm = /** @type {THREE.MeshBasicMaterial} */ (b.scorch.material);
      sm.opacity = 0.75 * Math.max(0, 1 - b.age / SCORCH_LIFE);
      if (b.age > SCORCH_LIFE) {
        scene.remove(b.g);
        b.puffs.forEach((m) => /** @type {THREE.Material} */ (m.material).dispose());
        fl.dispose();
        sm.dispose();
        bursts.splice(i, 1);
      }
    }
  }

  return {fire, update};
}
