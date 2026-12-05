// Visual effects in the world: muzzle flash, HE bursts with dust and a scorch mark, and burning wrecks.
// Plain objects; call update(dt) every frame.
import * as THREE from 'three';

const FLASH_MAT = new THREE.MeshBasicMaterial({color:0xffd27a, transparent:true, fog:false});
// Ground marks draw on top of the ground and grid without flicker, even far away.
const SCORCH_MAT = new THREE.MeshBasicMaterial({color:0x1d1a12, transparent:true, opacity:0.75, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-4, polygonOffsetUnits:-4});
const CRATER_MAT = new THREE.MeshLambertMaterial({color:0x2a2418, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-6, polygonOffsetUnits:-6});
const RIM_MAT = new THREE.MeshLambertMaterial({color:0x3b3224});
const DUST_MAT = new THREE.MeshLambertMaterial({color:0x8a7a5c, transparent:true, depthWrite:false});
const FLAME_MAT = new THREE.MeshBasicMaterial({color:0xff8a2a, transparent:true, opacity:0.85, blending:THREE.AdditiveBlending, depthWrite:false, fog:false});
const FLAME_CORE_MAT = new THREE.MeshBasicMaterial({color:0xffe08a, transparent:true, opacity:0.9, blending:THREE.AdditiveBlending, depthWrite:false, fog:false});
const PUFF_GEO = new THREE.IcosahedronGeometry(1, 1);
const FLASH_GEO = new THREE.SphereGeometry(1, 12, 8);
const SCORCH_GEO = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
const CRATER_GEO = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
// Thrown-up earth: a low dark mound, so the mark still shows from a low eye at long range.
const RIM_GEO = new THREE.SphereGeometry(1.4, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2);
const MAX_CRATERS = 120;  // the oldest goes when there are more
const DUST_POOL = 48;     // small-arms dust puffs alive at once
const FLAME_GEO = new THREE.ConeGeometry(0.6, 1.8, 7).translate(0, 0.9, 0);
const BURST_LIFE = 4;    // s until the dust has gone
const SCORCH_LIFE = 40;  // s the mark stays on the ground
const FLAME_LIFE = 120;  // s of open flames, then it smoulders
const SMOKE_MAX = 26;    // smoke puffs per fire

/**
 * @typedef {Object} Burst
 * @property {THREE.Group} g
 * @property {THREE.Mesh} flash
 * @property {THREE.Mesh[]} puffs
 * @property {number[][]} drift
 * @property {THREE.Mesh} scorch
 * @property {number} age
 */

/**
 * @typedef {Object} Fire
 * @property {THREE.Group} g
 * @property {THREE.Mesh[]} flames
 * @property {{m:THREE.Mesh, age:number, life:number, v:number[]}[]} smoke
 * @property {number} size
 * @property {number} age
 * @property {number} nextPuff
 */

/** @param {THREE.Scene} scene */
export function createFx(scene) {
  /** @type {Burst[]} */
  const bursts = [];
  /** @type {Fire[]} */
  const fires = [];
  const muzzle = new THREE.Mesh(FLASH_GEO, FLASH_MAT.clone());
  muzzle.visible = false;
  scene.add(muzzle);
  let muzzleAge = 1;

  // Machine-gun flashes: a few small, short-lived balls reused in turn.
  const mgFlashes = Array.from({length:4}, () => {
    const m = new THREE.Mesh(FLASH_GEO, FLASH_MAT);
    m.visible = false;
    scene.add(m);
    return {m, age:1};
  });
  let mgNext = 0;
  /** @param {number[]} at */
  function mgFlash(at) {
    const f = mgFlashes[mgNext];
    mgNext = (mgNext + 1) % mgFlashes.length;
    f.m.position.set(at[0], at[1], at[2]);
    f.m.scale.setScalar(0.12 + Math.random() * 0.1);
    f.age = 0;
  }

  /** @param {number[]} at */
  function muzzleFlash(at) {
    muzzle.position.set(at[0], at[1], at[2]);
    muzzleAge = 0;
  }

  /** @type {THREE.Group[]} */
  const craters = [];
  /** Shell hole: a dark pit with a lighter ring of thrown-up earth. Stays (up to MAX_CRATERS). @param {number[]} at @param {number} r metres */
  function crater(at, r) {
    const g = new THREE.Group();
    g.position.set(at[0], 0.02, at[2]);
    g.rotation.y = Math.random() * Math.PI;
    const pit = new THREE.Mesh(CRATER_GEO, CRATER_MAT);
    pit.scale.setScalar(r);
    const rim = new THREE.Mesh(RIM_GEO, RIM_MAT);
    rim.scale.set(r, 0.45, r);
    pit.position.y = 0.64 * r;
    g.add(rim, pit);
    scene.add(g);
    craters.push(g);
    if (craters.length > MAX_CRATERS) scene.remove(/** @type {THREE.Group} */ (craters.shift()));
  }

  /** Small-arms strike: one quick puff of dust from a fixed pool, so a long burst costs nothing new. */
  const dust = Array.from({length:DUST_POOL}, () => {
    const m = new THREE.Mesh(PUFF_GEO, DUST_MAT.clone());
    m.visible = false;
    scene.add(m);
    return {m, age:1, life:1};
  });
  let dustNext = 0;
  /** @param {number[]} at */
  function puff(at) {
    const d = dust[dustNext];
    dustNext = (dustNext + 1) % DUST_POOL;
    d.m.position.set(at[0], Math.max(0.2, at[1]), at[2]);
    d.age = 0;
    d.life = 0.9 + Math.random() * 0.5;
    d.m.visible = true;
  }

  /**
   * Shell burst: flash, dust thrown up and drifting, and a crater if it burst on the ground.
   * @param {number[]} at @param {number} [size] 1 = 75 mm HE, smaller for AP
   */
  function burst(at, size = 1) {
    const g = new THREE.Group();
    g.position.set(at[0], at[1], at[2]);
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
    scorch.position.y = 0.03 - at[1];
    scorch.scale.setScalar(3.5);
    scorch.visible = at[1] < 0.5;
    g.add(scorch);
    g.scale.setScalar(Math.max(0.35, size));
    scene.add(g);
    bursts.push({g, flash, puffs, drift, scorch, age:0});
    if (at[1] < 0.5) crater(at, 0.9 * size + 0.3);
  }

  /** A burning wreck: flickering flames and a rising smoke column. @param {number[]} at @param {number} size metres across */
  function fire(at, size) {
    const g = new THREE.Group();
    g.position.set(at[0], at[1], at[2]);
    /** @type {THREE.Mesh[]} */
    const flames = [];
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(FLAME_GEO, i < 2 ? FLAME_CORE_MAT : FLAME_MAT);
      m.position.set((Math.random() - 0.5) * size, 0, (Math.random() - 0.5) * size);
      m.userData.base = m.position.clone();
      g.add(m);
      flames.push(m);
    }
    scene.add(g);
    fires.push({g, flames, smoke:[], size, age:0, nextPuff:0});
  }

  /** @param {number} dt */
  function update(dt) {
    for (const f of mgFlashes) { f.age += dt; f.m.visible = f.age < 0.035; }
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
        const slow = Math.exp(-b.age * 1.6); // thrown up fast, then hangs
        m.position.x += d[0] * slow * dt;
        m.position.y += d[1] * slow * dt;
        m.position.z += d[2] * slow * dt;
        m.scale.setScalar(1 + 4 * Math.sqrt(life)); // a 75 mm HE burst throws up a cloud several metres across
        /** @type {THREE.MeshLambertMaterial} */ (m.material).opacity = 0.9 * (1 - life);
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

    for (const d of dust) {
      if (!d.m.visible) continue;
      d.age += dt;
      const k = d.age / d.life;
      if (k >= 1) { d.m.visible = false; continue; }
      d.m.position.y += 1.2 * dt;
      d.m.scale.setScalar(0.4 + 1.4 * Math.sqrt(k));
      /** @type {THREE.MeshLambertMaterial} */ (d.m.material).opacity = 0.8 * (1 - k);
    }

    for (const f of fires) {
      f.age += dt;
      const flaming = f.age < FLAME_LIFE;
      const fade = flaming ? Math.min(1, f.age / 1.5) : 0;
      for (const m of f.flames) {
        // Flicker: every frame a new random height, width and lean.
        m.visible = flaming;
        if (!flaming) continue;
        const h = fade * (0.6 + Math.random() * 0.9) * f.size / 2;
        m.scale.set(f.size / 3 * (0.7 + Math.random() * 0.5), h, f.size / 3 * (0.7 + Math.random() * 0.5));
        m.rotation.set((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3);
        m.position.copy(m.userData.base);
      }
      // Smoke: black while burning, thin grey when smouldering.
      f.nextPuff -= dt;
      if (f.nextPuff <= 0) {
        f.nextPuff = flaming ? 0.35 : 1.2;
        let p = f.smoke.length < SMOKE_MAX ? null : f.smoke.find((s) => s.age >= s.life);
        if (!p && f.smoke.length < SMOKE_MAX) {
          p = {m:new THREE.Mesh(PUFF_GEO, new THREE.MeshLambertMaterial({color:0x222222, transparent:true, depthWrite:false})), age:0, life:0, v:[0, 0, 0]};
          f.g.add(p.m);
          f.smoke.push(p);
        }
        if (p) {
          p.age = 0;
          p.life = flaming ? 9 : 6;
          p.v = [0.6 + Math.random() * 0.6, 2.2 + Math.random(), (Math.random() - 0.5) * 0.6]; // drifts a little downwind (east)
          p.m.position.set((Math.random() - 0.5) * f.size * 0.5, f.size * 0.6, (Math.random() - 0.5) * f.size * 0.5);
          /** @type {THREE.MeshLambertMaterial} */ (p.m.material).color.setHex(flaming ? 0x1e1c1a : 0x6a6762);
        }
      }
      for (const s of f.smoke) {
        s.age += dt;
        const k = s.age / s.life;
        s.m.visible = k < 1;
        if (k >= 1) continue;
        s.m.position.x += s.v[0] * dt;
        s.m.position.y += s.v[1] * dt;
        s.m.position.z += s.v[2] * dt;
        s.m.scale.setScalar(f.size * (0.4 + 1.6 * k));
        /** @type {THREE.MeshLambertMaterial} */ (s.m.material).opacity = 0.75 * (1 - k);
      }
    }
  }

  return {muzzleFlash, mgFlash, burst, puff, fire, update};
}
