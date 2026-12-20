// Low-poly StuG III Ausf. G (7.5 cm StuK 40 L/48) built from Three.js primitives, for the NPC assault guns.
// Same conventions as sherman.js and panzer4.js: metres, faces -Z, right is +X, up is +Y, origin on the ground under the
// hull centre. buildStug3() returns a plain rig object with the movable parts and named eye points / muzzles.
//
// Reference sizes (Ausf. G): 6.77 m long with the gun, 2.95 m wide, 2.16 m high, 0.39 m ground clearance. Panzer III
// chassis: 6 road wheels a side (520 mm) on torsion-bar swing arms, 3 return rollers (310 mm), front sprocket,
// 400 mm tracks (Kgs 61/400/120). StuK 40 L/48 barrel 3.615 m. No turret: the gun sits in a fixed
// casemate, offset right of the centre line, with limited traverse (±10°) and -6° to +20° elevation. Early box mantlet.
import * as THREE from 'three';
import {grime} from './textures.js';
import {profileSlab, add, wheelGeo, mount, crossDecal, beltOutline} from './modelkit.js';

export {syncMarkers} from './modelkit.js';

/** @typedef {import('./modelkit.js').P2} P2 */

/**
 * @typedef {Object} Stug3Rig
 * @property {THREE.Group} root       whole vehicle; move and turn this to drive
 * @property {THREE.Group} gunMount   gun traverse in the casemate; rotate .rotation.y (+ is left), within STUG_GUN.traverse
 * @property {THREE.Group} gun        gun trunnion; rotate .rotation.x to elevate (+ is up)
 * @property {THREE.Group} skirts     hull Schürzen; often lost in the field, see setSkirts()
 * @property {Record<string, THREE.Object3D>} mounts  named eye points and muzzles, each looking down its own -Z
 * @property {THREE.Group} markers    small cones that show the mounts; toggle .visible
 */

/** Gun limits, degrees. */
export const STUG_GUN = {traverse:10, depression:-6, elevation:20};

const COLORS = {
  yellow:0xb39d68, yellowDark:0x968252, track:0x34302b, rubber:0x1f1f1d, steel:0x55554e, glass:0x1d262a, grille:0x2d2a22
};
/** Marker colours, as in sherman.js. */
const MARK = {commander:0xffb23e, gunner:0xff5a4a, driver:0x4ad7ff, loader:0x7dff7a, muzzle:0xffffff};

const PLATE = grime(23, true), SOFT = grime(29, false);
/** @param {number} c @param {THREE.Texture|null} [map] */
const mat = (c, map = PLATE) => new THREE.MeshLambertMaterial({color:c, flatShading:true, map});
const M = {
  yellow:mat(COLORS.yellow), yellowSoft:mat(COLORS.yellow, SOFT), yellowDark:mat(COLORS.yellowDark), track:mat(COLORS.track),
  rubber:mat(COLORS.rubber), steel:mat(COLORS.steel), glass:mat(COLORS.glass, null), grille:mat(COLORS.grille)
};

/** Panzer III running gear (side profile, [forward, height]). */
const TRACK = {
  x:1.275,            // track centre: 2.95 m over the tracks, 400 mm shoes
  width:0.4,
  thick:0.06,
  // The sprocket's top sits a little below the top run, so the track dips toward it ahead of the front roller.
  sprocket:/** @type {P2} */ ([2.33, 0.69]), sprocketR:0.4,
  idler:/** @type {P2} */ ([-2.38, 0.68]), idlerR:0.38,
  wheelR:0.26,        // 520 mm road wheels, one per swing arm
  wheels:[-1.5, -0.9, -0.3, 0.3, 0.9, 1.5],
  rollers:[-1.2, 0, 1.2], rollerR:0.155, rollerTop:1.15
};

/** Circles the track wraps, anticlockwise: end road wheels, sprocket, front and rear return rollers, idler. */
function trackCircles() {
  const t = TRACK, wy = t.thick + t.wheelR, ry = t.rollerTop - t.rollerR;
  return [
    {c:/** @type {P2} */ ([t.wheels[0], wy]), r:t.wheelR}, {c:/** @type {P2} */ ([t.wheels[t.wheels.length - 1], wy]), r:t.wheelR},
    {c:t.sprocket, r:t.sprocketR}, {c:/** @type {P2} */ ([t.rollers[t.rollers.length - 1], ry]), r:t.rollerR},
    {c:/** @type {P2} */ ([t.rollers[0], ry]), r:t.rollerR}, {c:t.idler, r:t.idlerR}
  ];
}

/** Track guard height, clear of the top run. */
const FLOOR = 1.27;
/** Half width of the hull and casemate: flush with the inside edge of the tracks. */
const HW = TRACK.x - TRACK.width / 2;

/** Track, sprocket, idler, six road wheels on trailing swing arms, three return rollers, guards. @param {THREE.Group} hull @param {number} side */
function buildRunningGear(hull, side) {
  const t = TRACK, x = side * t.x;
  const track = profileSlab(beltOutline(trackCircles(), t.thick), t.width, M.track, beltOutline(trackCircles(), 0));
  track.position.x = x;
  hull.add(track);

  add(hull, wheelGeo(t.sprocketR, 0.32, 15), M.steel, x, t.sprocket[1], -t.sprocket[0]);
  add(hull, wheelGeo(t.sprocketR * 0.5, 0.4, 10), M.yellowDark, x, t.sprocket[1], -t.sprocket[0]);
  add(hull, wheelGeo(0.22, 0.24, 10), M.yellowSoft, side * 0.98, t.sprocket[1], -t.sprocket[0]);     // final drive housing
  add(hull, wheelGeo(t.idlerR, 0.28, 14), M.steel, x, t.idler[1], -t.idler[0]);
  add(hull, wheelGeo(t.idlerR * 0.45, 0.34, 8), M.yellowDark, x, t.idler[1], -t.idler[0]);
  const wy = t.thick + t.wheelR;
  for (const f of t.wheels) {
    add(hull, wheelGeo(t.wheelR, 0.3), M.rubber, x, wy, -f);
    add(hull, wheelGeo(0.2, 0.32, 10), M.yellowSoft, x, wy, -f);
    add(hull, wheelGeo(0.07, 0.36, 8), M.steel, x, wy, -f);
    // Trailing swing arm from the torsion bar, ahead of the wheel and higher, into the hull side.
    const arm = add(hull, new THREE.BoxGeometry(0.08, 0.08, 0.36), M.yellowDark, x - side * 0.2, wy + 0.08, -(f + 0.16));
    arm.rotation.x = -0.45;
    add(hull, new THREE.BoxGeometry(0.1, 0.12, 0.1), M.yellowDark, side * 0.97, wy + 0.17, -(f + 0.32));  // bump stop / bar end
  }
  for (const rf of t.rollers) {
    add(hull, wheelGeo(t.rollerR, 0.2, 12), M.rubber, x, t.rollerTop - t.rollerR, -rf);
    add(hull, wheelGeo(0.06, 0.24, 8), M.steel, x, t.rollerTop - t.rollerR, -rf);
  }

  // Track guard at the sponson floor; ahead of the hull front it angles down a little, held by an inner web plate.
  const G = {back:-2.7, start:1.95, nose:2.85, noseY:1.2, inner:t.x - 0.22};
  add(hull, new THREE.BoxGeometry(0.44, 0.02, G.start - G.back), M.yellowDark, x, FLOOR - 0.01, -(G.start + G.back) / 2);
  const slope = Math.atan2(FLOOR - G.noseY, G.nose - G.start), len = Math.hypot(G.nose - G.start, FLOOR - G.noseY);
  add(hull, new THREE.BoxGeometry(0.44, 0.02, len), M.yellowDark, x, (FLOOR + G.noseY) / 2 - 0.01, -(G.start + G.nose) / 2).rotation.x = -slope;
  const web = profileSlab([[G.start, FLOOR], [G.start + 0.05, FLOOR - 0.2], [G.nose, G.noseY - 0.16], [G.nose, G.noseY]], 0.012, M.yellowDark);
  web.position.x = side * G.inner;
  hull.add(web);
}

/** @returns {Stug3Rig} */
export function buildStug3() {
  /** @type {Record<string, THREE.Object3D>} */
  const mounts = {};
  const markers = new THREE.Group();
  markers.visible = false;
  const skirts = new THREE.Group();

  const root = new THREE.Group();
  root.name = 'stug3';
  const hull = new THREE.Group();
  root.add(hull);

  // Lower hull between the tracks: belly, then three front plates: the lower nose leaning forward at the top, a short
  // angled middle plate, and a nearly flat glacis back to the superstructure.
  hull.add(profileSlab([[-2.35, 0.39], [2.15, 0.39], [2.42, 0.45], [2.66, 1.0], [2.56, 1.2], [1.95, 1.3], [-2.4, 1.3], [-2.4, 0.6]], 1.86, M.yellow));
  // Upper hull: sides flush with the inside of the tracks; engine deck only a little lower than the casemate roof.
  hull.add(profileSlab([[-2.4, 1.2], [1.95, 1.2], [1.95, 1.3], [1.0, 1.62], [-2.3, 1.62], [-2.4, 1.5]], 2 * HW, M.yellow));
  buildRunningGear(hull, -1);
  buildRunningGear(hull, 1);

  // Glacis: two transmission hatches and brake vents; spare track links across the nose.
  const glacis = Math.atan2(1.3 - 1.2, 2.56 - 1.95);
  for (const s of [-1, 1]) {
    add(hull, new THREE.BoxGeometry(0.6, 0.03, 0.4), M.yellowDark, s * 0.45, 1.26, -2.27).rotation.x = -glacis;
    add(hull, new THREE.BoxGeometry(0.2, 0.06, 0.13), M.yellowDark, s * 0.45, 1.31, -2.03).rotation.x = -glacis;
  }
  const nose = Math.atan2(2.66 - 2.42, 1.0 - 0.45);
  for (let i = 0; i < 6; i++) {
    const l = add(hull, new THREE.BoxGeometry(0.38, 0.12, 0.04), M.track, -0.62 + i * 0.25, 0.75, -2.58);
    l.rotation.z = Math.PI / 2; l.rotation.x = nose;
  }

  // Casemate: vertical sides flush with the inside of the tracks. A short vertical driver's plate, then the front
  // slopes well back to the roof; only the block round the gun stands up square. The outer quarter of the roof on
  // each side falls slightly toward the side.
  const ROOF = 1.95;
  /** @type {P2[]} */
  const casProfile = [[-0.75, 1.3], [1.95, 1.3], [1.95, 1.55], [0.95, ROOF], [-0.5, ROOF], [-0.75, 1.62]];
  hull.add(profileSlab(casProfile, HW, M.yellow));
  for (const s of [-1, 1]) {
    const side = profileSlab(casProfile, HW / 2, M.yellow);
    const p = side.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getX(i) * s > 0 && p.getY(i) > ROOF - 0.3) p.setY(i, p.getY(i) - 0.07 * (p.getY(i) - (ROOF - 0.3)) / 0.3);
    side.geometry.computeVertexNormals();
    side.position.x = s * HW * 0.75;
    hull.add(side);
  }
  // Square armour block round the gun opening, right of the centre line, standing proud of the sloped front.
  const GUN_X = 0.12;
  const block = profileSlab([[0.9, 1.3], [1.95, 1.3], [1.95, 1.86], [1.55, 1.93], [0.9, ROOF - 0.01]], 0.84, M.yellow);
  block.position.x = GUN_X;
  hull.add(block);
  // Storage panniers on the guards either side of the casemate, front faces sloped like the casemate front.
  for (const s of [-1, 1]) {
    const w = 1.45 - HW;
    const pan = profileSlab([[-0.6, FLOOR], [1.55, FLOOR], [1.55, 1.42], [0.95, 1.8], [-0.45, 1.8], [-0.6, 1.62]], w, M.yellow);
    const p = pan.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getX(i) * s > 0 && p.getY(i) > 1.7) p.setY(i, p.getY(i) - 0.06);
    pan.geometry.computeVertexNormals();
    pan.position.x = s * (HW + w / 2);
    hull.add(pan);
  }
  // Driver's visor on the vertical front plate, left.
  add(hull, new THREE.BoxGeometry(0.32, 0.12, 0.07), M.yellowDark, -0.55, 1.44, -1.98);
  add(hull, new THREE.BoxGeometry(0.2, 0.025, 0.01), M.glass, -0.55, 1.44, -2.018);
  mount(hull, 'driver', -0.55, 1.44, -2.03, 0, MARK.driver, mounts, markers);

  // Roof: commander's cupola left rear (seven periscopes), loader's hatch right with the MG shield ahead of it,
  // gunner's periscope sight through a flap on the left, ventilator at the rear.
  const cup = new THREE.Vector3(-0.42, ROOF, 0.2);
  add(hull, new THREE.CylinderGeometry(0.29, 0.31, 0.2, 16), M.yellowSoft, cup.x, cup.y + 0.05, cup.z);
  add(hull, new THREE.CylinderGeometry(0.25, 0.25, 0.03, 14), M.yellowDark, cup.x, cup.y + 0.16, cup.z);
  for (let i = 0; i < 7; i++) {
    const a = (i - 3) * (2 * Math.PI / 7);
    const head = add(hull, new THREE.BoxGeometry(0.09, 0.05, 0.05), M.steel, cup.x + Math.sin(a) * 0.28, cup.y + 0.1, cup.z - Math.cos(a) * 0.28);
    head.rotation.y = -a;
  }
  mount(hull, 'commander', cup.x, cup.y + 0.45, cup.z, 0, MARK.commander, mounts, markers); // head out of the hatch
  add(hull, new THREE.BoxGeometry(0.5, 0.03, 0.55), M.yellowDark, 0.42, ROOF + 0.005, 0.15);                    // loader's hatch
  add(hull, new THREE.BoxGeometry(0.6, 0.4, 0.015), M.yellow, 0.42, ROOF + 0.22, -0.25).rotation.x = -0.15;     // MG shield
  add(hull, new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8).rotateX(Math.PI / 2), M.steel, 0.42, ROOF + 0.28, -0.45);
  mount(hull, 'roofMgMuzzle', 0.42, ROOF + 0.28, -0.72, 0, MARK.loader, mounts, markers);
  add(hull, new THREE.BoxGeometry(0.28, 0.03, 0.28), M.yellowDark, -0.3, ROOF + 0.005, -0.62);                  // sight flap
  add(hull, new THREE.CylinderGeometry(0.035, 0.035, 0.16, 8), M.steel, -0.3, ROOF + 0.08, -0.67);
  add(hull, new THREE.BoxGeometry(0.1, 0.07, 0.12), M.steel, -0.3, ROOF + 0.18, -0.69);
  mount(hull, 'gunnerSight', -0.3, ROOF + 0.18, -0.76, 0, MARK.gunner, mounts, markers);
  add(hull, new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.yellowDark, 0, ROOF, 0.4);

  // Engine deck: two big hatches, side air intakes, antenna on the left; rear plate with the transverse muffler.
  for (const s of [-1, 1]) {
    add(hull, new THREE.BoxGeometry(0.8, 0.04, 0.95), M.yellowDark, s * 0.45, 1.64, 1.55);
    add(hull, new THREE.BoxGeometry(0.36, 0.08, 0.22), M.grille, s * 0.85, 1.66, 0.95);
  }
  add(hull, new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), M.steel, -0.95, 1.67, 0.85);
  add(hull, new THREE.CylinderGeometry(0.006, 0.01, 2.0, 5), M.steel, -0.95, 2.67, 0.85).name = 'antenna';
  add(hull, new THREE.CylinderGeometry(0.15, 0.15, 1.1, 12).rotateZ(Math.PI / 2), M.steel, 0, 0.95, 2.55);
  add(hull, new THREE.BoxGeometry(0.16, 0.12, 0.16), M.yellowDark, 0, 0.55, 2.46);
  const rearCross = crossDecal(0.36);
  rearCross.position.set(0.6, 1.3, 2.405);
  hull.add(rearCross);

  // Hull Schürzen on a rail level with the pannier tops' edge. Brackets run out from the pannier sides, and fore and aft of
  // them from the hull side across the guard. Foot clear of the road wheels, end plates cut up.
  {
    const SX = 1.65, F = 1.95, B = -2.2, TOP = 1.58, FOOT = TRACK.thick + 2 * TRACK.wheelR + 0.02;
    /** @param {number} f */
    const footAt = (f) => FOOT + Math.max(0, f - 1.2) / (F - 1.2) * 0.3 + Math.max(0, -1.5 - f) / (-1.5 - B) * 0.25;
    const cuts = [F, 1.2, 0.4, -0.4, -1.5, B];
    for (const s of [-1, 1]) {
      add(skirts, new THREE.BoxGeometry(0.04, 0.05, F - B), M.yellowDark, s * (SX - 0.026), TOP - 0.025, -(F + B) / 2);
      for (const f of [1.75, 0.9, 0.0, -0.9, -1.9]) {
        const x0 = f < 1.55 && f > -0.6 ? 1.45 : HW;
        add(skirts, new THREE.BoxGeometry(SX - x0, 0.04, 0.05), M.yellowDark, s * (x0 + (SX - x0) / 2), TOP - 0.06, -f);
      }
      for (let i = 0; i < cuts.length - 1; i++) {
        const f0 = cuts[i] - 0.01, f1 = cuts[i + 1] + 0.01, m = (f0 + f1) / 2;
        /** @type {P2[]} */
        const pts = [[f1, footAt(f1)], [m, footAt(m)], [f0, footAt(f0)], [f0, TOP], [f1, TOP]];
        const p = profileSlab(pts, 0.012, M.yellow);
        p.position.x = s * SX;
        skirts.add(p);
      }
      const cross = crossDecal(0.46);
      cross.position.set(s * (SX + 0.01), 1.1, 0.2);
      cross.rotation.y = s * Math.PI / 2;
      skirts.add(cross);
    }
  }
  hull.add(skirts);

  // 7.5 cm StuK 40 L/48 behind the box mantlet, right of the centre line.
  const gunMount = new THREE.Group();
  gunMount.position.set(GUN_X, 1.62, -1.65);
  hull.add(gunMount);
  const gun = new THREE.Group();
  gunMount.add(gun);
  add(gun, new THREE.BoxGeometry(0.62, 0.52, 0.36), M.yellowSoft, 0, 0, -0.45);                              // box mantlet
  add(gun, new THREE.CylinderGeometry(0.11, 0.12, 0.3, 12).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, -0.78); // recoil sleeve armour
  // Overall length 6.77 m from the back of the track; the 3.615 m barrel puts the breech well inside the casemate.
  const rear = TRACK.idler[0] - TRACK.idlerR - TRACK.thick;
  const muzzleZ = -(rear + 6.77 - 1.65);
  const brake = 0.3, tubeStart = -0.93, tubeLen = -muzzleZ + tubeStart - brake;
  add(gun, new THREE.CylinderGeometry(0.06, 0.075, tubeLen, 14).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, tubeStart - tubeLen / 2);
  const bz = muzzleZ + brake;
  add(gun, new THREE.CylinderGeometry(0.1, 0.1, 0.12, 12).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, bz - 0.06);
  add(gun, new THREE.CylinderGeometry(0.072, 0.072, 0.08, 12).rotateX(Math.PI / 2), M.steel, 0, 0, bz - 0.16);
  add(gun, new THREE.CylinderGeometry(0.1, 0.1, 0.12, 12).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, muzzleZ + 0.06);
  mount(gun, 'gunMuzzle', 0, 0, muzzleZ, 0, MARK.muzzle, mounts, markers);

  return {root, gunMount, gun, skirts, mounts, markers};
}

/** Show or hide the Schürzen. @param {Stug3Rig} rig @param {boolean} on */
export function setSkirts(rig, on) {
  rig.skirts.visible = on;
}
