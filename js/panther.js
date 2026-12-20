// Low-poly Panther Ausf. G (Pz.Kpfw. V, 7.5 cm KwK 42 L/70) built from Three.js primitives, for the NPC tanks.
// Same conventions as the other models: metres, faces -Z, right is +X, up is +Y, origin on the ground under the hull
// centre. buildPanther() returns a plain rig object with the movable parts and named eye points / muzzles.
//
// Reference data (Ausf. G; armedconflicts.com, Tank Encyclopedia, Wikipedia):
//   8.66 m long with the gun, hull 6.87 m, 3.27 m wide (3.42 m over the skirts), 2.995 m high, 0.56 m ground clearance.
//   Tracks 660 mm (Kgs 64/660/150), 3.92 m on the ground, 8 axles of interleaved 860 mm double road wheels, front sprocket,
//   rear idler, no return rollers (the top run rides on the wheels). Glacis 80 mm at 55°, lower nose 50 mm at 55°,
//   pannier sides 50 mm at 29° (Ausf. G one-piece sides, straight pannier floor), lower hull sides vertical.
//   Turret front 100 mm at 12°, sides and rear 45 mm at 25°, rounded cast mantlet. Barrel 5.535 m with the muzzle brake.
//   Gun -8° to +20°. No driver's visor on the G: a rotating periscope in the roof. Bow MG in a ball mount.
import * as THREE from 'three';
import {grime} from './textures.js';
import {profileSlab, add, wheelGeo, mount, loft, crossDecal, numberDecal, beltOutline} from './modelkit.js';

export {syncMarkers} from './modelkit.js';

/** @typedef {import('./modelkit.js').P2} P2 */

/**
 * @typedef {Object} PantherRig
 * @property {THREE.Group} root       whole vehicle; move and turn this to drive
 * @property {THREE.Group} turret     rotate .rotation.y to traverse (+ is left)
 * @property {THREE.Group} gun        gun trunnion; rotate .rotation.x to elevate (+ is up)
 * @property {THREE.Group} bowMg      radio operator's ball mount; .rotation.y traverse, .rotation.x elevation
 * @property {THREE.Group} skirts     hull Schürzen; often lost in the field, see setSkirts()
 * @property {Record<string, THREE.Object3D>} mounts  named eye points and muzzles, each looking down its own -Z
 * @property {THREE.Group} markers    small cones that show the mounts; toggle .visible
 */

/** Gun limits, degrees. */
export const PANTHER_GUN = {depression:-8, elevation:20};

const COLORS = {
  yellow:0xb7a16b, yellowDark:0x998554, track:0x34302b, rubber:0x1f1f1d, steel:0x55554e, glass:0x1d262a, grille:0x2d2a22
};
/** Marker colours, as in sherman.js. */
const MARK = {commander:0xffb23e, gunner:0xff5a4a, driver:0x4ad7ff, bowGunner:0x7dff7a, muzzle:0xffffff};

const PLATE = grime(31, true), SOFT = grime(37, false);
/** @param {number} c @param {THREE.Texture|null} [map] */
const mat = (c, map = PLATE) => new THREE.MeshLambertMaterial({color:c, flatShading:true, map});
const M = {
  yellow:mat(COLORS.yellow), yellowSoft:mat(COLORS.yellow, SOFT), yellowDark:mat(COLORS.yellowDark), track:mat(COLORS.track),
  rubber:mat(COLORS.rubber), steel:mat(COLORS.steel), glass:mat(COLORS.glass, null), grille:mat(COLORS.grille)
};

const D = Math.PI / 180;

/** Running gear (side profile, [forward, height]). */
const TRACK = {
  x:1.305,            // track centre: 3.27 m over 660 mm tracks
  width:0.66,
  thick:0.07,
  sprocket:/** @type {P2} */ ([2.92, 0.76]), sprocketR:0.42,
  idler:/** @type {P2} */ ([-2.8, 0.63]), idlerR:0.33,
  wheelR:0.43,        // 860 mm road wheels
  axles:[-1.96, -1.4, -0.84, -0.28, 0.28, 0.84, 1.4, 1.96],   // 3.92 m on the ground
  // Small return roller just behind the sprocket; behind it the top run lies on the road wheels.
  roller:/** @type {P2} */ ([2.32, 0.88]), rollerR:0.1
};

/** Circles the track wraps, anticlockwise: end road wheels, sprocket, return roller, idler. */
function trackCircles() {
  const t = TRACK, wy = t.thick + t.wheelR;
  return [
    {c:/** @type {P2} */ ([t.axles[0], wy]), r:t.wheelR}, {c:/** @type {P2} */ ([t.axles[t.axles.length - 1], wy]), r:t.wheelR},
    {c:t.sprocket, r:t.sprocketR}, {c:t.roller, r:t.rollerR}, {c:t.idler, r:t.idlerR}
  ];
}

/**
 * Pannier: floor well clear of the top run at the front, angling down toward the rear. The side leans in 29° from
 * the slope line up to the roof; below that line, where the floor has dropped at the rear, the side is vertical.
 */
const FLOOR = 1.35, FLOOR_REAR = 1.12;
const PANNIER = {bottom:1.6, slope:Math.tan(29 * D), from:FLOOR};
const ROOF = 1.95;
/** Rear plate: leans in 30° toward the bottom. Forward position of the rear plate at height y. @param {number} y */
const rearAt = (y) => -3.44 + (ROOF - y) * Math.tan(30 * D);
/** Half width of the upper hull at height y. @param {number} y */
const halfAt = (y) => PANNIER.bottom - Math.max(0, y - PANNIER.from) * PANNIER.slope;

/**
 * Track, sprocket, idler, interleaved road wheels: each axle carries a pair, alternate axles on alternate planes
 * across the track, so the wheels overlap like a Schachtellaufwerk. @param {THREE.Group} hull @param {number} side
 */
function buildRunningGear(hull, side) {
  const t = TRACK, x = side * t.x;
  const track = profileSlab(beltOutline(trackCircles(), t.thick), t.width, M.track, beltOutline(trackCircles(), 0));
  track.position.x = x;
  hull.add(track);

  add(hull, wheelGeo(t.sprocketR, 0.5, 17), M.steel, x, t.sprocket[1], -t.sprocket[0]);
  add(hull, wheelGeo(t.sprocketR * 0.55, 0.6, 12), M.yellowDark, x, t.sprocket[1], -t.sprocket[0]);
  add(hull, wheelGeo(0.26, 0.3, 12), M.yellowSoft, side * 0.95, t.sprocket[1], -t.sprocket[0]);   // final drive housing
  add(hull, wheelGeo(t.idlerR, 0.46, 15), M.steel, x, t.idler[1], -t.idler[0]);
  add(hull, wheelGeo(t.idlerR * 0.45, 0.56, 8), M.yellowDark, x, t.idler[1], -t.idler[0]);
  add(hull, wheelGeo(t.rollerR, 0.24, 10), M.rubber, x - side * 0.08, t.roller[1], -t.roller[0]);
  const wy = t.thick + t.wheelR;
  // Four wheel planes across the track, outside to inside. Odd axles use planes 0 and 2, even ones 1 and 3.
  const planes = [0.24, 0.08, -0.08, -0.24];
  t.axles.forEach((f, i) => {
    for (const p of i % 2 ? [planes[0], planes[2]] : [planes[1], planes[3]]) {
      const px = x + side * p;
      add(hull, wheelGeo(t.wheelR, 0.11, 18), M.rubber, px, wy, -f);
      add(hull, wheelGeo(t.wheelR - 0.05, 0.12, 18), M.yellowSoft, px, wy, -f);
      if (p === planes[0]) add(hull, wheelGeo(0.1, 0.14, 8), M.steel, px + side * 0.01, wy, -f);  // hub cap on the outer wheels
    }
  });

  // Front guard: hinged plate over the sprocket, sloping down ahead of the glacis, held by an inner web plate.
  // Rear guard over the idler.
  const g0 = 2.93, g1 = 3.62, y0 = FLOOR, y1 = 1.12;
  const len = Math.hypot(g1 - g0, y0 - y1);
  add(hull, new THREE.BoxGeometry(t.width + 0.02, 0.02, len), M.yellowDark, x, (y0 + y1) / 2, -(g0 + g1) / 2).rotation.x = -Math.atan2(y0 - y1, g1 - g0);
  const web = profileSlab([[g0, y0], [g0, y0 - 0.2], [g1, y1 - 0.12], [g1, y1]], 0.012, M.yellowDark);
  web.position.x = side * (t.x - t.width / 2);
  hull.add(web);
  add(hull, new THREE.BoxGeometry(t.width + 0.02, 0.02, 0.5), M.yellowDark, x, 1.05, 3.3).rotation.x = -0.25;
}

/**
 * Turret outlines in plan, [x, z] with z forward negative: narrow front plate, sides converging slightly forward,
 * rear rounded. Base at the hull roof, top at the turret roof (walls lean in 25°, front plate 12°).
 */
const TURRET = {
  h:0.78,
  base:/** @type {[number, number][]} */ ([[-1.0, -1.0], [1.0, -1.0], [1.14, 0.7], [0.98, 1.06], [0.52, 1.22], [-0.52, 1.22], [-0.98, 1.06], [-1.14, 0.7]]),
  top:/** @type {[number, number][]} */ ([[-0.64, -0.83], [0.64, -0.83], [0.78, 0.56], [0.65, 0.8], [0.35, 0.9], [-0.35, 0.9], [-0.65, 0.8], [-0.78, 0.56]])
};

/** @param {{number?:string}} [opts] number: turret number on the turret sides (default '412') @returns {PantherRig} */
export function buildPanther(opts = {}) {
  /** @type {Record<string, THREE.Object3D>} */
  const mounts = {};
  const markers = new THREE.Group();
  markers.visible = false;
  const skirts = new THREE.Group();

  const root = new THREE.Group();
  root.name = 'panther';
  const hull = new THREE.Group();
  root.add(hull);

  // Lower hull between the tracks: vertical sides, belly at the ground clearance, lower nose plate at 55°. Below the
  // pannier floor the glacis only runs between the tracks, cut away round the tracks and sprockets.
  const NOSE = /** @type {P2} */ ([3.43, 1.0]);
  /** @param {number} y */
  const glacisAt = (y) => NOSE[0] - (y - NOSE[1]) * Math.tan(55 * D);
  hull.add(profileSlab([[rearAt(0.7) + 0.15, 0.56], [2.8, 0.56], NOSE, [glacisAt(FLOOR + 0.02), FLOOR + 0.02], [rearAt(FLOOR + 0.02), FLOOR + 0.02], [rearAt(0.7), 0.7]],
    2 * (TRACK.x - TRACK.width / 2) - 0.04, M.yellow));
  // Upper hull: 55° glacis up to the roof, panniers out over the tracks, flat engine deck, rear plate leaning in.
  const glacisTop = glacisAt(ROOF), glacisFloor = glacisAt(FLOOR);
  {
    const up = profileSlab([[rearAt(FLOOR_REAR), FLOOR_REAR], [0, FLOOR], [glacisFloor, FLOOR], [glacisTop, ROOF], [rearAt(ROOF), ROOF]], 2 * PANNIER.bottom, M.yellow);
    const p = up.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, Math.sign(p.getX(i)) * halfAt(p.getY(i)));
    up.geometry.computeVertexNormals();
    hull.add(up);
  }
  buildRunningGear(hull, -1);
  buildRunningGear(hull, 1);

  // Glacis fittings. Points on the glacis at a given height: forward position and the slope's rotation.
  const glacisF = glacisAt;
  const lean = 55 * D; // a vertical plate turned by this about X lies flat on the glacis
  // Bow MG 34 in the Kugelblende 100 on the right, with the Ausf. G splash step round it.
  const bowMg = new THREE.Group();
  {
    const y = 1.55, f = glacisF(y);
    add(hull, new THREE.CylinderGeometry(0.2, 0.2, 0.05, 14).rotateX(Math.PI / 2), M.yellowDark, 0.6, y, -f - 0.02).rotation.x = lean;
    bowMg.position.set(0.6, y, -f - 0.04);
    hull.add(bowMg);
    add(bowMg, new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), M.yellowSoft, 0, 0, 0);
    add(bowMg, new THREE.CylinderGeometry(0.026, 0.026, 0.28, 8).rotateX(Math.PI / 2), M.steel, 0, 0, -0.24);
    mount(bowMg, 'bowMgMuzzle', 0, 0, -0.4, 0, MARK.bowGunner, mounts, markers);
  }
  // Spare track links across the lower glacis, towing shackles at the nose.
  for (let i = 0; i < 4; i++) {
    const y = 1.18 + i * 0.09;
    add(hull, new THREE.BoxGeometry(0.62, 0.14, 0.05), M.track, -0.6, y, -glacisF(y) - 0.03).rotation.x = lean;
  }
  for (const s of [-1, 1]) add(hull, new THREE.BoxGeometry(0.06, 0.14, 0.22), M.yellowDark, s * 0.75, 0.9, -NOSE[0] - 0.02);

  // Hull roof front: driver's rotating periscope (left) and the radio operator's (right), their hatches behind.
  for (const s of [-1, 1]) {
    add(hull, new THREE.CylinderGeometry(0.28, 0.28, 0.04, 14), M.yellowDark, s * 0.62, ROOF + 0.02, -1.55);
    add(hull, new THREE.BoxGeometry(0.16, 0.12, 0.2), M.steel, s * 0.62, ROOF + 0.06, -1.95);
    add(hull, new THREE.BoxGeometry(0.22, 0.02, 0.26), M.yellowDark, s * 0.62, ROOF + 0.13, -1.97);              // rain shield
    add(hull, new THREE.BoxGeometry(0.13, 0.05, 0.01), M.glass, s * 0.62, ROOF + 0.07, -2.055);
  }
  mount(hull, 'driver', -0.62, ROOF + 0.07, -2.07, 0, MARK.driver, mounts, markers);
  mount(hull, 'bowGunner', 0.62, ROOF + 0.07, -2.07, 0, MARK.bowGunner, mounts, markers);

  // Engine deck: big central access hatch, two round fan covers and four grilles, lifting hooks.
  add(hull, new THREE.BoxGeometry(0.9, 0.05, 1.1), M.yellowDark, 0, ROOF + 0.025, 2.15);
  for (const s of [-1, 1]) {
    add(hull, new THREE.CylinderGeometry(0.28, 0.3, 0.07, 16), M.yellowDark, s * 0.72, ROOF + 0.035, 2.75);
    for (const z of [1.55, 2.05]) add(hull, new THREE.BoxGeometry(0.5, 0.03, 0.42), M.grille, s * 0.75, ROOF + 0.015, z);
  }
  // Radio antenna on the rear deck, right.
  add(hull, new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), M.steel, 1.0, ROOF + 0.05, 3.1);
  add(hull, new THREE.CylinderGeometry(0.006, 0.01, 2.0, 5), M.steel, 1.0, ROOF + 1.05, 3.1).name = 'antenna';
  // Cleaning-rod tube along the right pannier, tow cable on the left.
  add(hull, new THREE.CylinderGeometry(0.05, 0.05, 3.6, 8).rotateX(Math.PI / 2), M.yellowDark, halfAt(1.5) + 0.06, 1.5, 0.2);
  add(hull, new THREE.CylinderGeometry(0.03, 0.03, 3.2, 6).rotateX(Math.PI / 2), M.steel, -halfAt(1.45) - 0.04, 1.45, 0.4);
  // Rear plate: two exhaust stacks with cast guards, stowage boxes either side, and a cross.
  for (const s of [-1, 1]) {
    add(hull, new THREE.CylinderGeometry(0.08, 0.08, 0.6, 10), M.steel, s * 0.28, 2.05, -rearAt(1.85) + 0.06);
    add(hull, new THREE.CylinderGeometry(0.12, 0.13, 0.26, 10), M.yellowDark, s * 0.28, 1.82, -rearAt(1.82) + 0.08);
    add(hull, new THREE.BoxGeometry(0.55, 0.42, 0.32), M.yellow, s * 0.95, 1.5, -rearAt(1.5) + 0.17);
  }
  const rearCross = crossDecal(0.36);
  rearCross.position.set(0, 1.45, -rearAt(1.45) + 0.01);
  rearCross.rotation.x = 30 * D; // on the leaning rear plate
  hull.add(rearCross);

  // Schürzen: 4 mm plates on a rail along the foot of the pannier side, covering the top of the road wheels.
  {
    const SX = 1.71, F = 2.75, B = -2.7, TOP = 1.4, FOOT = 0.58;
    const cuts = [F, 1.65, 0.55, -0.55, -1.65, B];
    for (const s of [-1, 1]) {
      add(skirts, new THREE.BoxGeometry(0.04, 0.05, F - B), M.yellowDark, s * (SX - 0.026), TOP - 0.03, -(F + B) / 2);
      for (const f of [2.5, 1.1, 0, -1.1, -2.4]) {
        const x0 = halfAt(TOP - 0.04);
        add(skirts, new THREE.BoxGeometry(SX - x0, 0.04, 0.05), M.yellowDark, s * (x0 + (SX - x0) / 2), TOP - 0.04, -f);
      }
      for (let i = 0; i < cuts.length - 1; i++) {
        const f0 = cuts[i] - 0.01, f1 = cuts[i + 1] + 0.01;
        /** @type {P2[]} */
        const pts = [[f1, FOOT], [f0, FOOT + (i === 0 ? 0.18 : 0)], [f0, TOP], [f1, TOP]];
        const p = profileSlab(pts, 0.01, M.yellow);
        p.position.x = s * SX;
        skirts.add(p);
      }
      const cross = crossDecal(0.42);
      cross.position.set(s * (SX + 0.01), 0.88, 0.3);
      cross.rotation.y = s * Math.PI / 2;
      skirts.add(cross);
    }
  }
  hull.add(skirts);

  // Turret: ring centre just ahead of the hull centre.
  const TURRET_Z = 0.2;
  const turret = new THREE.Group();
  turret.position.set(0, ROOF, TURRET_Z);
  hull.add(turret);
  add(turret, loft([{y:0, pts:TURRET.base}, {y:TURRET.h, pts:TURRET.top}]), M.yellow, 0, 0, 0);
  add(turret, new THREE.CylinderGeometry(0.86, 0.86, 0.04, 28), M.yellowDark, 0, 0, 0);                     // turret ring
  // Rear escape hatch, pistol port; spare track links on the sides; turret numbers.
  add(turret, new THREE.CylinderGeometry(0.25, 0.25, 0.04, 14).rotateX(Math.PI / 2), M.yellowDark, 0, 0.38, 1.06).rotation.x = -25 * D;
  /** Half width of the turret side wall at height y, about mid-length. @param {number} y */
  const wallAt = (y) => 1.12 - y * Math.tan(25 * D);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      add(turret, new THREE.BoxGeometry(0.03, 0.5, 0.14), M.track, s * (wallAt(0.34) + 0.02), 0.34, -0.5 + i * 0.16).rotation.z = s * 25 * D;
    }
    const num = numberDecal(opts.number ?? '412');
    num.position.set(s * (wallAt(0.4) + 0.02), 0.4, 0.4);
    num.rotation.order = 'YXZ';
    num.rotation.set(-25 * D, s * Math.PI / 2, 0); // face out and a little up, on the leaning wall
    turret.add(num);
  }
  // Roof: ventilator, close-defence launcher, loader's periscope.
  add(turret, new THREE.CylinderGeometry(0.1, 0.12, 0.06, 10), M.yellowDark, 0.2, TURRET.h + 0.03, -0.35);
  add(turret, new THREE.CylinderGeometry(0.07, 0.07, 0.1, 8), M.yellowDark, 0.35, TURRET.h + 0.05, 0.45);
  add(turret, new THREE.BoxGeometry(0.12, 0.08, 0.16), M.steel, 0.38, TURRET.h + 0.04, -0.55);

  // Commander's cast cupola on the left, overhanging the side wall: seven periscopes, AA MG ring on top.
  const cup = new THREE.Vector3(-0.42, TURRET.h, 0.32);
  add(turret, new THREE.CylinderGeometry(0.32, 0.34, 0.18, 18), M.yellowSoft, cup.x, cup.y + 0.09, cup.z);    // sits on the roof, inside the walls
  add(turret, new THREE.CylinderGeometry(0.29, 0.32, 0.05, 18), M.yellowDark, cup.x, cup.y + 0.205, cup.z);
  add(turret, new THREE.TorusGeometry(0.3, 0.015, 4, 18).rotateX(Math.PI / 2), M.steel, cup.x, cup.y + 0.25, cup.z);
  for (let i = 0; i < 7; i++) {
    const a = (i - 3) * (2 * Math.PI / 7);
    const head = add(turret, new THREE.BoxGeometry(0.1, 0.06, 0.04), M.glass, cup.x + Math.sin(a) * 0.335, cup.y + 0.11, cup.z - Math.cos(a) * 0.335);
    head.rotation.y = -a;
  }
  mount(turret, 'commander', cup.x, cup.y + 0.6, cup.z, 0, MARK.commander, mounts, markers); // head out of the hatch

  // Fixed half-cylinder on the turret front under the mantlet, closing the gap down to the hull roof.
  add(turret, new THREE.CylinderGeometry(0.26, 0.26, 1.15, 18, 1, false, Math.PI / 2, Math.PI).rotateZ(Math.PI / 2), M.yellowSoft, 0, 0.26, -0.96);

  // 7.5 cm KwK 42 L/70 behind the rounded cast mantlet. The muzzle is 1.79 m ahead of the hull nose (8.66 - 6.87).
  const gun = new THREE.Group();
  gun.position.set(0, 0.38, -0.88);
  turret.add(gun);
  add(gun, new THREE.CylinderGeometry(0.38, 0.38, 1.25, 20, 1, false, Math.PI / 2, Math.PI).rotateZ(Math.PI / 2), M.yellowSoft, 0, 0, -0.05); // rounded mantlet
  // Ausf. G "chin": the lower half of the mantlet thickened into a flat-faced block that fills the gap down to the roof.
  add(gun, new THREE.BoxGeometry(1.25, 0.3, 0.42), M.yellowSoft, 0, -0.2, -0.22);
  // Back of the mantlet carried into the turret face, so no gap shows behind it from the side.
  add(gun, new THREE.BoxGeometry(1.25, 0.74, 0.2), M.yellowSoft, 0, 0, 0.03);
  add(gun, new THREE.CylinderGeometry(0.15, 0.16, 0.3, 14).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, -0.55);                          // barrel collar
  const turretZ = TURRET_Z - 0.88;             // gun origin's hull z (forward is negative)
  const muzzleZ = -(NOSE[0] + 1.79 + turretZ);  // local z of the muzzle
  const brake = 0.31, tubeStart = -0.7, tubeLen = -muzzleZ + tubeStart - brake;
  add(gun, new THREE.CylinderGeometry(0.065, 0.085, tubeLen, 14).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, tubeStart - tubeLen / 2);
  const bz = muzzleZ + brake;
  add(gun, new THREE.CylinderGeometry(0.115, 0.115, 0.13, 12).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, bz - 0.065);
  add(gun, new THREE.CylinderGeometry(0.08, 0.08, 0.05, 12).rotateX(Math.PI / 2), M.steel, 0, 0, bz - 0.155);
  add(gun, new THREE.CylinderGeometry(0.115, 0.115, 0.13, 12).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, muzzleZ + 0.065);
  add(gun, new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8).rotateX(Math.PI / 2), M.steel, 0.3, -0.05, -0.42);       // coax MG 34
  for (const dx of [-0.3, -0.21]) add(gun, new THREE.CylinderGeometry(0.03, 0.03, 0.04, 8).rotateX(Math.PI / 2), M.glass, dx, 0.08, -0.4); // TZF 12a ports
  mount(gun, 'gunMuzzle', 0, 0, muzzleZ, 0, MARK.muzzle, mounts, markers);
  mount(gun, 'coaxMuzzle', 0.3, -0.05, -0.48, 0, MARK.muzzle, mounts, markers);
  mount(gun, 'gunnerSight', -0.3, 0.08, -0.43, 0, MARK.gunner, mounts, markers);

  return {root, turret, gun, bowMg, skirts, mounts, markers};
}

/** Show or hide the Schürzen. @param {PantherRig} rig @param {boolean} on */
export function setSkirts(rig, on) {
  rig.skirts.visible = on;
}
