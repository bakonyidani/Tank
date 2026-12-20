// Low-poly Tiger I Ausf. E (Pz.Kpfw. VI, 8.8 cm KwK 36 L/56), mid production (1943: cast cupola, rubber-rimmed wheels,
// no smoke dischargers, no Feifel filters), for the NPC tanks. Same conventions as the other models: metres, faces -Z,
// right is +X, up is +Y, origin on the ground under the hull centre.
//
// Reference data (Wikipedia, US TM-E 30-451 via lonesentry.com, Tank Encyclopedia):
//   8.45 m long with the gun (2.15 m gun overhang), hull 6.316 m, 3.56 m wide on combat tracks, 3.0 m high, 0.47 m ground
//   clearance. Tracks 725 mm. Eight torsion-bar axles a side, three interleaved 800 mm road wheels per axle, front
//   sprocket, 700 mm rear idler, no return rollers. Armour: nose 100 mm at 25°, lower nose 60 mm at 60°, glacis 60 mm at
//   80°, driver's plate 100 mm at 9°, hull and superstructure sides vertical, rear 80 mm at 9°. Turret: one 80 mm plate
//   bent into a vertical horseshoe, 100 mm front, 1.85 m ring, flat mantlet. Gun +16° / -7°.
import * as THREE from 'three';
import {grime} from './textures.js';
import {profileSlab, add, wheelGeo, mount, loft, crossDecal, numberDecal, beltOutline} from './modelkit.js';

export {syncMarkers} from './modelkit.js';

/** @typedef {import('./modelkit.js').P2} P2 */

/**
 * @typedef {Object} TigerRig
 * @property {THREE.Group} root       whole vehicle; move and turn this to drive
 * @property {THREE.Group} turret     rotate .rotation.y to traverse (+ is left)
 * @property {THREE.Group} gun        gun trunnion; rotate .rotation.x to elevate (+ is up)
 * @property {THREE.Group} bowMg      radio operator's ball mount; .rotation.y traverse, .rotation.x elevation
 * @property {Record<string, THREE.Object3D>} mounts  named eye points and muzzles, each looking down its own -Z
 * @property {THREE.Group} markers    small cones that show the mounts; toggle .visible
 */

/** Gun limits, degrees. */
export const TIGER_GUN = {depression:-7, elevation:16};

const COLORS = {
  yellow:0xb39d68, yellowDark:0x968252, track:0x34302b, rubber:0x1f1f1d, steel:0x55554e, glass:0x1d262a, grille:0x2d2a22, light:0xd9d4b8
};
/** Marker colours, as in sherman.js. */
const MARK = {commander:0xffb23e, gunner:0xff5a4a, driver:0x4ad7ff, bowGunner:0x7dff7a, muzzle:0xffffff};

const PLATE = grime(41, true), SOFT = grime(43, false);
/** @param {number} c @param {THREE.Texture|null} [map] */
const mat = (c, map = PLATE) => new THREE.MeshLambertMaterial({color:c, flatShading:true, map});
const M = {
  yellow:mat(COLORS.yellow), yellowSoft:mat(COLORS.yellow, SOFT), yellowDark:mat(COLORS.yellowDark), track:mat(COLORS.track),
  rubber:mat(COLORS.rubber), steel:mat(COLORS.steel), glass:mat(COLORS.glass, null), grille:mat(COLORS.grille), light:mat(COLORS.light, null)
};

const D = Math.PI / 180;

const TRACK = {
  x:1.4175,           // track centre: 3.56 m over 725 mm combat tracks
  width:0.725,
  thick:0.08,
  sprocket:/** @type {P2} */ ([2.72, 0.8]), sprocketR:0.42,
  idler:/** @type {P2} */ ([-2.62, 0.62]), idlerR:0.35,     // 700 mm idler
  wheelR:0.4,         // 800 mm road wheels
  axles:[-1.8, -1.286, -0.771, -0.257, 0.257, 0.771, 1.286, 1.8]   // 3.6 m on the ground
};

/** Circles the track wraps, anticlockwise: end road wheels, sprocket, idler. The top run lies on the wheels. */
function trackCircles() {
  const t = TRACK, wy = t.thick + t.wheelR;
  return [
    {c:/** @type {P2} */ ([t.axles[0], wy]), r:t.wheelR}, {c:/** @type {P2} */ ([t.axles[t.axles.length - 1], wy]), r:t.wheelR},
    {c:t.sprocket, r:t.sprocketR}, {c:t.idler, r:t.idlerR}
  ];
}

/** Sponson floor, well clear of the top run. */
const FLOOR = 1.22;
const ROOF = 1.85;
/** Superstructure half width: vertical sides out over the tracks; side guards cover the rest. */
const SUPER = 1.58;
/** Lower hull half width, between the tracks. */
const LOWER = TRACK.x - TRACK.width / 2 - 0.03;

/**
 * Track, sprocket, idler and the interleaved Schachtellaufwerk: three wheels per axle on five planes across the track,
 * odd axles on the outer, middle and inner planes, even axles in between. @param {THREE.Group} hull @param {number} side
 */
function buildRunningGear(hull, side) {
  const t = TRACK, x = side * t.x;
  const track = profileSlab(beltOutline(trackCircles(), t.thick), t.width, M.track, beltOutline(trackCircles(), 0));
  track.position.x = x;
  hull.add(track);

  add(hull, wheelGeo(t.sprocketR, 0.55, 18), M.steel, x, t.sprocket[1], -t.sprocket[0]);
  add(hull, wheelGeo(t.sprocketR * 0.55, 0.65, 12), M.yellowDark, x, t.sprocket[1], -t.sprocket[0]);
  add(hull, wheelGeo(0.28, 0.3, 12), M.yellowSoft, side * (LOWER - 0.1), t.sprocket[1], -t.sprocket[0]);   // final drive
  add(hull, wheelGeo(t.idlerR, 0.5, 16), M.steel, x, t.idler[1], -t.idler[0]);
  add(hull, wheelGeo(t.idlerR * 0.45, 0.6, 8), M.yellowDark, x, t.idler[1], -t.idler[0]);
  const wy = t.thick + t.wheelR;
  const planes = [0.29, 0.145, 0, -0.145, -0.29];
  t.axles.forEach((f, i) => {
    for (const p of i % 2 ? [planes[0], planes[2], planes[4]] : [planes[1], planes[3]]) {
      const px = x + side * p;
      add(hull, wheelGeo(t.wheelR, 0.1, 18), M.rubber, px, wy, -f);
      add(hull, wheelGeo(t.wheelR - 0.05, 0.11, 18), M.yellowSoft, px, wy, -f);
      if (p === planes[0]) add(hull, wheelGeo(0.1, 0.13, 8), M.steel, px + side * 0.01, wy, -f);
    }
  });

  // Side guard along the superstructure over the outer part of the track, and the hinged front guard sloping down.
  const gw = t.x + t.width / 2 + 0.02 - SUPER;
  add(hull, new THREE.BoxGeometry(gw, 0.02, 4.9), M.yellowDark, side * (SUPER + gw / 2), FLOOR + 0.01, 0.1);
  const g0 = 2.35, g1 = 3.3, y1 = 1.12;
  const len = Math.hypot(g1 - g0, FLOOR - y1);
  add(hull, new THREE.BoxGeometry(t.width + 0.04, 0.02, len), M.yellowDark, x, (FLOOR + y1) / 2, -(g0 + g1) / 2).rotation.x = -Math.atan2(FLOOR - y1, g1 - g0);
  const web = profileSlab([[g0, FLOOR], [g0 + 0.05, FLOOR - 0.18], [g1, y1 - 0.12], [g1, y1]], 0.012, M.yellowDark);
  web.position.x = side * (t.x - t.width / 2);
  hull.add(web);
}

/** Horseshoe turret plan: straight front plate, straight sides, semicircular rear. [x, z], z forward negative. */
function turretPlan() {
  const hw = 1.1, front = -0.95, c = 0.25;
  /** @type {[number, number][]} */
  const pts = [[-hw, front], [hw, front]];
  for (let i = 0; i <= 12; i++) {
    const a = i / 12 * Math.PI;
    pts.push([Math.cos(a) * hw, c + Math.sin(a) * hw]);
  }
  return pts;
}

/** @param {{number?:string}} [opts] number: turret number on the turret sides (default '131') @returns {TigerRig} */
export function buildTiger(opts = {}) {
  /** @type {Record<string, THREE.Object3D>} */
  const mounts = {};
  const markers = new THREE.Group();
  markers.visible = false;

  const root = new THREE.Group();
  root.name = 'tiger';
  const hull = new THREE.Group();
  root.add(hull);

  // Lower hull between the tracks: belly at the ground clearance, lower nose 60°, nose plate 25°, nearly flat 80°
  // glacis back to the driver's plate. Below the sponson floor all of this stays between the tracks.
  /** @type {P2} */
  const nose = [3.05, 0.67], noseTop = /** @type {P2} */ ([3.05 - 0.58 * Math.tan(25 * D), 1.25]);
  const glacisBack = /** @type {P2} */ ([noseTop[0] - 0.56, noseTop[1] + 0.56 * Math.tan(10 * D)]);
  hull.add(profileSlab([[-2.85, 0.47], [2.7, 0.47], nose, noseTop, glacisBack, [-3.1, glacisBack[1]], [-3.1, 0.7]], 2 * LOWER, M.yellow));
  // Superstructure: driver's plate at 9°, vertical sides out over the tracks, flat roof, rear plate at 9°.
  // At the front it reaches out over the tracks above the glacis, so the glacis and nose are cut away round the tracks.
  const drvTop = /** @type {P2} */ ([glacisBack[0] - (ROOF - glacisBack[1]) * Math.tan(9 * D), ROOF]);
  hull.add(profileSlab([[-3.12, FLOOR], [glacisBack[0], FLOOR], [glacisBack[0], glacisBack[1]], drvTop, [-3.15, ROOF], [-3.15 + (ROOF - FLOOR) * Math.tan(9 * D), FLOOR]], 2 * SUPER, M.yellow));
  // Outer parts of the glacis, over the tracks, from the nose plate's top back to the driver's plate.
  for (const s of [-1, 1]) {
    const w = SUPER - LOWER;
    const g = profileSlab([[glacisBack[0], FLOOR], [noseTop[0], FLOOR + 0.02], noseTop, glacisBack], w, M.yellow);
    g.position.x = s * (LOWER + w / 2);
    hull.add(g);
  }
  buildRunningGear(hull, -1);
  buildRunningGear(hull, 1);

  // Driver's plate: visor on the left, bow MG 34 ball mount on the right, headlights on top.
  const plateF = (/** @type {number} */ y) => glacisBack[0] - (y - glacisBack[1]) * Math.tan(9 * D);
  add(hull, new THREE.BoxGeometry(0.36, 0.14, 0.09), M.yellowDark, -0.62, 1.6, -plateF(1.6) - 0.04);
  add(hull, new THREE.BoxGeometry(0.22, 0.025, 0.01), M.glass, -0.62, 1.6, -plateF(1.6) - 0.09);
  mount(hull, 'driver', -0.62, 1.6, -plateF(1.6) - 0.1, 0, MARK.driver, mounts, markers);
  const bowMg = new THREE.Group();
  bowMg.position.set(0.62, 1.55, -plateF(1.55) - 0.03);
  hull.add(bowMg);
  add(bowMg, new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), M.yellowSoft, 0, 0, 0);
  add(bowMg, new THREE.CylinderGeometry(0.026, 0.026, 0.28, 8).rotateX(Math.PI / 2), M.steel, 0, 0, -0.26);
  mount(bowMg, 'bowMgMuzzle', 0, 0, -0.42, 0, MARK.bowGunner, mounts, markers);
  for (const s of [-1, 1]) {
    add(hull, new THREE.CylinderGeometry(0.09, 0.09, 0.14, 10).rotateX(Math.PI / 2), M.yellowDark, s * 1.2, ROOF + 0.1, -drvTop[0] + 0.05);
    add(hull, new THREE.CylinderGeometry(0.07, 0.07, 0.01, 10).rotateX(Math.PI / 2), M.light, s * 1.2, ROOF + 0.1, -drvTop[0] - 0.03);
  }
  // Spare track links on the nose plate, towing eyes.
  const noseLean = 25 * D;
  for (let i = 0; i < 5; i++) {
    add(hull, new THREE.BoxGeometry(0.15, 0.5, 0.05), M.track, -0.75 + i * 0.17, 1.0, -(nose[0] - 0.33 * Math.tan(noseLean)) - 0.03).rotation.x = noseLean;
  }
  for (const s of [-1, 1]) add(hull, new THREE.BoxGeometry(0.08, 0.2, 0.22), M.yellowDark, s * 0.85, 0.65, -nose[0] + 0.05);

  // Roof: driver's and radio operator's hatches with periscopes, ventilator; engine deck with the central hatch,
  // four round fan covers and side intake grilles.
  for (const s of [-1, 1]) {
    add(hull, new THREE.CylinderGeometry(0.28, 0.28, 0.04, 14), M.yellowDark, s * 0.62, ROOF + 0.02, -1.55);
    add(hull, new THREE.BoxGeometry(0.14, 0.08, 0.12), M.steel, s * 0.62, ROOF + 0.06, -1.86);
  }
  mount(hull, 'bowGunner', 0.62, ROOF + 0.08, -1.95, 0, MARK.bowGunner, mounts, markers);
  add(hull, new THREE.BoxGeometry(0.9, 0.05, 1.0), M.yellowDark, 0, ROOF + 0.025, 2.0);
  for (const s of [-1, 1]) {
    for (const z of [1.6, 2.5]) add(hull, new THREE.CylinderGeometry(0.27, 0.29, 0.07, 16), M.yellowDark, s * 0.95, ROOF + 0.035, z);
    add(hull, new THREE.BoxGeometry(0.4, 0.03, 0.6), M.grille, s * 1.25, ROOF + 0.015, 2.05);
  }
  // Tow cables and tools along the sides, antenna on the rear deck.
  for (const s of [-1, 1]) add(hull, new THREE.CylinderGeometry(0.03, 0.03, 3.6, 6).rotateX(Math.PI / 2), M.steel, s * (SUPER + 0.04), 1.55, 0.2);
  add(hull, new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), M.steel, 1.2, ROOF + 0.05, 1.0);
  add(hull, new THREE.CylinderGeometry(0.006, 0.01, 2.0, 5), M.steel, 1.2, ROOF + 1.05, 1.0).name = 'antenna';
  // Rear plate: two exhausts under sheet-metal covers, cross.
  for (const s of [-1, 1]) {
    add(hull, new THREE.CylinderGeometry(0.09, 0.09, 0.7, 10), M.steel, s * 0.55, 1.7, 3.22);
    add(hull, new THREE.BoxGeometry(0.34, 0.5, 0.2), M.yellowDark, s * 0.55, 1.55, 3.25);
  }
  const rearCross = crossDecal(0.4);
  rearCross.position.set(1.15, 1.45, 3.14);
  rearCross.rotation.x = 9 * D;
  hull.add(rearCross);
  for (const s of [-1, 1]) {
    const c = crossDecal(0.55);
    c.position.set(s * (SUPER + 0.08), 1.55, 0.9);
    c.rotation.y = s * Math.PI / 2;
    hull.add(c);
  }

  // Turret: one vertical 80 mm horseshoe plate, 100 mm front plate, flat roof.
  const turret = new THREE.Group();
  turret.position.set(0, ROOF, -0.15);
  hull.add(turret);
  const TH = 0.82, plan = turretPlan();
  add(turret, loft([{y:0, pts:plan}, {y:TH, pts:plan}]), M.yellow, 0, 0, 0);
  add(turret, new THREE.CylinderGeometry(0.98, 0.98, 0.04, 28), M.yellowDark, 0, 0, 0);                  // 1.85 m ring
  // Rear stowage bin (Rommelkiste) on the horseshoe, escape hatch and pistol port on the right.
  add(turret, new THREE.BoxGeometry(1.35, 0.45, 0.42), M.yellow, 0, 0.42, 1.52);
  add(turret, new THREE.CylinderGeometry(0.24, 0.24, 0.04, 14).rotateX(Math.PI / 2).rotateY(-0.9), M.yellowDark, 0.8, 0.42, 1.0);
  add(turret, new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8).rotateZ(Math.PI / 2), M.yellowDark, 1.11, 0.42, 0.0);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) add(turret, new THREE.BoxGeometry(0.05, 0.6, 0.15), M.track, s * 1.13, 0.42, -0.5 + i * 0.17);   // spare links
    const num = numberDecal(opts.number ?? '131');
    num.position.set(s * 1.11, 0.42, 0.45);
    num.rotation.y = s * Math.PI / 2;
    turret.add(num);
  }
  // Roof: loader's hatch right front, ventilator, cast cupola at the left rear (inside the walls).
  add(turret, new THREE.CylinderGeometry(0.28, 0.28, 0.04, 14), M.yellowDark, 0.45, TH + 0.02, -0.2);
  add(turret, new THREE.CylinderGeometry(0.1, 0.12, 0.08, 10), M.yellowDark, 0, TH + 0.04, -0.55);
  const cup = new THREE.Vector3(-0.5, TH, 0.55);
  add(turret, new THREE.CylinderGeometry(0.33, 0.35, 0.18, 18), M.yellowSoft, cup.x, cup.y + 0.09, cup.z);
  add(turret, new THREE.CylinderGeometry(0.3, 0.33, 0.05, 18), M.yellowDark, cup.x, cup.y + 0.205, cup.z);
  for (let i = 0; i < 7; i++) {
    const a = (i - 3) * (2 * Math.PI / 7);
    const head = add(turret, new THREE.BoxGeometry(0.1, 0.06, 0.04), M.glass, cup.x + Math.sin(a) * 0.345, cup.y + 0.1, cup.z - Math.cos(a) * 0.345);
    head.rotation.y = -a;
  }
  mount(turret, 'commander', cup.x, cup.y + 0.6, cup.z, 0, MARK.commander, mounts, markers);

  // 8.8 cm KwK 36 L/56 in the flat mantlet, which sits flush on the turret front plate. Gun overhang 2.15 m: the muzzle
  // brake ends 8.45 m from the rear plate.
  const gun = new THREE.Group();
  gun.position.set(0, 0.42, -0.85);
  turret.add(gun);
  add(gun, new THREE.BoxGeometry(1.6, 0.78, 0.2), M.yellowSoft, 0, 0, -0.2);                                      // mantlet
  add(gun, new THREE.CylinderGeometry(0.39, 0.39, 0.2, 14, 1, false, Math.PI, Math.PI).rotateX(Math.PI / 2), M.yellowSoft, -0.8, 0, -0.2);
  add(gun, new THREE.CylinderGeometry(0.39, 0.39, 0.2, 14, 1, false, 0, Math.PI).rotateX(Math.PI / 2), M.yellowSoft, 0.8, 0, -0.2);
  add(gun, new THREE.CylinderGeometry(0.19, 0.2, 0.42, 14).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, -0.5);        // gun boss
  add(gun, new THREE.BoxGeometry(0.34, 0.24, 0.16), M.yellowSoft, -0.42, 0.18, -0.36);                             // sight block
  for (const dx of [-0.48, -0.36]) add(gun, new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8).rotateX(Math.PI / 2), M.glass, dx, 0.18, -0.45);
  add(gun, new THREE.CylinderGeometry(0.022, 0.022, 0.08, 8).rotateX(Math.PI / 2), M.steel, 0.48, 0.08, -0.33);   // coax MG 34
  const gunHullF = 0.15 + 0.85;                  // trunnion, forward of the hull centre
  const muzzleZ = -(-3.15 + 8.45 - gunHullF);
  const brake = 0.42, tubeStart = -0.71, tubeLen = -muzzleZ + tubeStart - brake;
  add(gun, new THREE.CylinderGeometry(0.075, 0.1, tubeLen, 14).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, tubeStart - tubeLen / 2);
  const bz = muzzleZ + brake;
  add(gun, new THREE.CylinderGeometry(0.16, 0.16, 0.16, 12).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, bz - 0.08);
  add(gun, new THREE.CylinderGeometry(0.1, 0.1, 0.1, 12).rotateX(Math.PI / 2), M.steel, 0, 0, bz - 0.21);
  add(gun, new THREE.CylinderGeometry(0.16, 0.16, 0.16, 12).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, muzzleZ + 0.08);
  mount(gun, 'gunMuzzle', 0, 0, muzzleZ, 0, MARK.muzzle, mounts, markers);
  mount(gun, 'coaxMuzzle', 0.48, 0.08, -0.38, 0, MARK.muzzle, mounts, markers);
  mount(gun, 'gunnerSight', -0.42, 0.18, -0.47, 0, MARK.gunner, mounts, markers);

  return {root, turret, gun, bowMg, mounts, markers};
}
