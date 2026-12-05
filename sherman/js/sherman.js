// Low-poly M4A3 (75) Sherman built from Three.js primitives.
// Units are metres. The tank faces -Z, right is +X, up is +Y, and the origin is on the ground under the hull centre.
// Plain functions and plain objects only: buildSherman() returns a rig object with the movable parts and the crew view mounts.
import * as THREE from 'three';

/** @typedef {[number, number]} P2 side-profile point: [forward metres, height metres] */

/**
 * @typedef {Object} ShermanRig
 * @property {THREE.Group} root       whole vehicle; move and turn this to drive
 * @property {THREE.Group} turret     rotate .rotation.y to traverse (+ is left)
 * @property {THREE.Group} gun        gun trunnion; rotate .rotation.x to elevate (+ is up)
 * @property {THREE.Group} bowMg      ball mount; .rotation.y traverse, .rotation.x elevation
 * @property {Record<string, THREE.Object3D>} mounts  named eye points and muzzles, each looking down its own -Z
 * @property {THREE.Group} markers    small cones that show the mounts; toggle .visible
 */

const COLORS = {
  olive:0x5a6234, oliveDark:0x464d28, track:0x2e2b27, rubber:0x1f1f1d, steel:0x4c4f47,
  glass:0x23343b, grille:0x2a2d22, light:0xd9d4b8
};

/** @param {number} c */
const mat = (c) => new THREE.MeshLambertMaterial({color:c, flatShading:true});
const M = {
  olive:mat(COLORS.olive), oliveDark:mat(COLORS.oliveDark), track:mat(COLORS.track), rubber:mat(COLORS.rubber),
  steel:mat(COLORS.steel), glass:mat(COLORS.glass), grille:mat(COLORS.grille), light:mat(COLORS.light)
};

/** Marker colour per crew station. */
export const STATION_COLORS = {commander:0xffb23e, gunner:0xff5a4a, driver:0x4ad7ff, bowGunner:0x7dff7a, muzzle:0xffffff};

/**
 * Extrude a side profile across the vehicle's width. Profile x is "forward", which ends up as -Z.
 * @param {P2[]} pts @param {number} width @param {THREE.Material} m @param {P2[]} [hole]
 */
function profileSlab(pts, width, m, hole) {
  const shape = new THREE.Shape(pts.map(([f, y]) => new THREE.Vector2(f, y)));
  if (hole) shape.holes.push(new THREE.Path(hole.map(([f, y]) => new THREE.Vector2(f, y))));
  const geo = new THREE.ExtrudeGeometry(shape, {depth:width, bevelEnabled:false});
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2); // profile forward (+x) -> -Z, extrusion depth -> X
  return new THREE.Mesh(geo, m);
}

/**
 * @param {THREE.Object3D} parent @param {THREE.BufferGeometry} geo @param {THREE.Material} m
 * @param {number} x @param {number} y @param {number} z
 */
function add(parent, geo, m, x, y, z) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** A wheel whose axle runs along X. @param {number} r @param {number} w @param {number} [sides] */
function wheelGeo(r, w, sides = 14) {
  const g = new THREE.CylinderGeometry(r, r, w, sides);
  g.rotateZ(Math.PI / 2);
  return g;
}

/** White US star in a circle, as a decal plane. @param {number} size */
function starDecal(size) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.strokeStyle = g.fillStyle = '#e9e6da';
  g.lineWidth = 7;
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.stroke();
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 22 : 54, a = -Math.PI / 2 + i * Math.PI / 5;
    g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshLambertMaterial({map:tex, transparent:true, polygonOffset:true, polygonOffsetFactor:-2});
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
}

/**
 * Named eye point / muzzle. It looks down its local -Z, like a camera.
 * @param {THREE.Object3D} parent @param {string} name @param {number} x @param {number} y @param {number} z
 * @param {number} yaw radians, + turns left @param {number} color @param {Record<string, THREE.Object3D>} mounts @param {THREE.Group} markers
 */
function mount(parent, name, x, y, z, yaw, color, mounts, markers) {
  const o = new THREE.Object3D();
  o.name = name;
  o.position.set(x, y, z);
  o.rotation.y = yaw;
  parent.add(o);
  mounts[name] = o;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.11),
    new THREE.MeshBasicMaterial({color, depthTest:false, transparent:true, opacity:0.9}));
  cone.renderOrder = 10;
  cone.userData.target = o;
  markers.add(cone);
  return o;
}

/** Track run with sprocket, idler, VVSS bogies and return rollers. @param {THREE.Group} hull @param {number} side -1 left, +1 right */
function buildRunningGear(hull, side) {
  const x = side * 1.08;
  /** @type {P2[]} */
  const outer = [[-1.95, 0], [1.95, 0], [2.5, 0.42], [2.72, 0.78], [2.58, 1.02], [2.25, 1.06], [-2.5, 0.96], [-2.88, 0.62], [-2.62, 0.24]];
  /** @type {P2[]} */
  const inner = [[-1.86, 0.1], [1.88, 0.1], [2.4, 0.45], [2.58, 0.76], [2.48, 0.93], [2.25, 0.96], [-2.45, 0.86], [-2.76, 0.6], [-2.55, 0.3]];
  const track = profileSlab(outer, 0.42, M.track, inner);
  track.position.x = x;
  hull.add(track);

  add(hull, wheelGeo(0.32, 0.36, 13), M.steel, x, 0.74, -2.48);   // drive sprocket, front
  add(hull, wheelGeo(0.27, 0.34, 14), M.steel, x, 0.6, 2.68);     // idler, rear
  for (const bf of [-1.55, 0, 1.55]) {
    for (const d of [-0.29, 0.29]) {
      add(hull, wheelGeo(0.255, 0.3), M.rubber, x, 0.355, -(bf + d));
      add(hull, wheelGeo(0.17, 0.32, 10), M.steel, x, 0.355, -(bf + d));
    }
    add(hull, new THREE.BoxGeometry(0.22, 0.34, 0.62), M.oliveDark, x - side * 0.2, 0.52, -bf); // bogie housing
    add(hull, wheelGeo(0.1, 0.22, 10), M.rubber, x, 0.86, -(bf - 0.08));                        // return roller
  }
}

/** @returns {ShermanRig} */
export function buildSherman() {
  /** @type {Record<string, THREE.Object3D>} */
  const mounts = {};
  const markers = new THREE.Group();
  markers.visible = false;

  const root = new THREE.Group();
  root.name = 'sherman';
  const hull = new THREE.Group();
  root.add(hull);

  // Lower hull between the tracks, with the rounded transmission cover at the nose.
  hull.add(profileSlab([[-2.72, 0.42], [2.35, 0.42], [2.72, 0.52], [2.9, 0.78], [2.86, 1.02], [2.62, 1.12], [-2.85, 1.12]], 1.76, M.olive));
  // Upper hull over the tracks: 56° glacis, flat roof, sloped rear.
  hull.add(profileSlab([[-2.88, 1.02], [2.55, 1.02], [2.68, 1.1], [1.55, 1.9], [-2.72, 1.9], [-2.9, 1.7]], 2.56, M.olive));
  buildRunningGear(hull, -1);
  buildRunningGear(hull, 1);

  // Engine deck grilles and fuel caps.
  add(hull, new THREE.BoxGeometry(1.5, 0.03, 0.9), M.grille, 0, 1.915, 2.05);
  add(hull, new THREE.BoxGeometry(1.5, 0.03, 0.5), M.grille, 0, 1.915, 1.3);
  for (const s of [-1, 1]) add(hull, new THREE.CylinderGeometry(0.07, 0.07, 0.04, 10), M.steel, s * 1.0, 1.92, 1.7);
  // Headlights with brush guards on the glacis corners.
  for (const s of [-1, 1]) {
    add(hull, new THREE.CylinderGeometry(0.09, 0.09, 0.1, 10).rotateX(Math.PI / 2), M.light, s * 1.0, 1.22, -2.6);
    add(hull, new THREE.TorusGeometry(0.13, 0.015, 4, 10, Math.PI).rotateX(-Math.PI / 2), M.steel, s * 1.0, 1.22, -2.62);
  }
  // Front fenders.
  for (const s of [-1, 1]) add(hull, new THREE.BoxGeometry(0.44, 0.02, 0.5), M.oliveDark, s * 1.08, 1.12, -2.55);
  // Driver (left) and bow gunner (right) hatches, each with a fixed periscope head in front.
  for (const s of [-1, 1]) {
    add(hull, new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), M.oliveDark, s * 0.52, 1.92, -1.12);
    add(hull, new THREE.BoxGeometry(0.2, 0.1, 0.14), M.steel, s * 0.52, 1.97, -1.33);
    add(hull, new THREE.BoxGeometry(0.17, 0.05, 0.01), M.glass, s * 0.52, 1.97, -1.405);
  }
  mount(hull, 'driver', -0.52, 1.97, -1.42, 0, STATION_COLORS.driver, mounts, markers);
  mount(hull, 'bowGunner', 0.52, 1.97, -1.42, 0, STATION_COLORS.bowGunner, mounts, markers);
  add(hull, new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.olive, 0, 1.9, -1.3); // ventilator dome

  // Bow MG ball mount on the right of the glacis.
  const bowMg = new THREE.Group();
  bowMg.position.set(0.5, 1.55, -2.05);
  hull.add(bowMg);
  add(bowMg, new THREE.SphereGeometry(0.15, 12, 8), M.oliveDark, 0, 0, 0);
  add(bowMg, new THREE.CylinderGeometry(0.035, 0.035, 0.38, 8).rotateX(Math.PI / 2), M.steel, 0, 0, -0.3);
  mount(bowMg, 'bowMgMuzzle', 0, 0, -0.5, 0, STATION_COLORS.bowGunner, mounts, markers);

  // Stars on the hull sides.
  for (const s of [-1, 1]) {
    const star = starDecal(0.7);
    star.position.set(s * 1.282, 1.48, 0.35);
    star.rotation.y = s * Math.PI / 2;
    hull.add(star);
  }

  // Turret: ring centre slightly ahead of hull centre.
  const turret = new THREE.Group();
  turret.position.set(0, 1.9, 0.05);
  hull.add(turret);
  add(turret, new THREE.CylinderGeometry(0.82, 0.97, 0.68, 22), M.olive, 0, 0.34, 0).scale.set(1, 1, 1.15);
  add(turret, new THREE.BoxGeometry(1.25, 0.46, 0.52), M.olive, 0, 0.3, 0.98);        // bustle
  add(turret, new THREE.CylinderGeometry(0.08, 0.1, 0.12, 10), M.oliveDark, -0.55, 0.62, 0.95); // radio antenna base
  add(turret, new THREE.CylinderGeometry(0.31, 0.31, 0.03, 16), M.oliveDark, -0.4, 0.69, 0.25);  // loader hatch
  for (const s of [-1, 1]) {
    const star = starDecal(0.48);
    star.position.set(s * 0.93, 0.36, 0.15);
    star.rotation.y = s * Math.PI / 2;
    star.rotation.z = s * -0.17;
    turret.add(star);
  }

  // Commander's vision cupola, right rear, with six blocks every 60°.
  const cup = new THREE.Vector3(0.4, 0.68, 0.3);
  add(turret, new THREE.CylinderGeometry(0.36, 0.38, 0.26, 18), M.olive, cup.x, cup.y + 0.13, cup.z);
  add(turret, new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), M.oliveDark, cup.x, cup.y + 0.28, cup.z);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3; // 0 = straight ahead, clockwise seen from above
    const dx = Math.sin(a), dz = -Math.cos(a);
    const block = add(turret, new THREE.BoxGeometry(0.15, 0.09, 0.04), M.glass, cup.x + dx * 0.37, cup.y + 0.15, cup.z + dz * 0.37);
    block.rotation.y = -a;
    mount(turret, 'commander' + i, cup.x + dx * 0.4, cup.y + 0.15, cup.z + dz * 0.4, -a, STATION_COLORS.commander, mounts, markers);
  }

  // Gunner's M4 periscope head on the roof, front right.
  add(turret, new THREE.BoxGeometry(0.16, 0.14, 0.2), M.steel, 0.42, 0.75, -0.55);
  add(turret, new THREE.BoxGeometry(0.13, 0.08, 0.01), M.glass, 0.42, 0.76, -0.655);
  mount(turret, 'gunnerPeriscope', 0.42, 0.76, -0.67, 0, STATION_COLORS.gunner, mounts, markers);

  // Gun on its trunnions, behind the M34A1 mantlet.
  const gun = new THREE.Group();
  gun.position.set(0, 0.33, -0.95);
  turret.add(gun);
  add(gun, new THREE.BoxGeometry(0.95, 0.58, 0.28), M.olive, 0, 0, -0.12);
  add(gun, new THREE.CylinderGeometry(0.13, 0.15, 0.4, 12).rotateX(Math.PI / 2), M.olive, 0, 0, -0.42);
  add(gun, new THREE.CylinderGeometry(0.058, 0.066, 2.5, 12).rotateX(Math.PI / 2), M.olive, 0, 0, -1.6);
  add(gun, new THREE.CylinderGeometry(0.075, 0.075, 0.14, 12).rotateX(Math.PI / 2), M.oliveDark, 0, 0, -2.8);
  add(gun, new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8).rotateX(Math.PI / 2), M.steel, -0.26, -0.05, -0.36); // coax .30
  add(gun, new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8).rotateX(Math.PI / 2), M.glass, 0.25, 0.08, -0.29);     // telescope port
  mount(gun, 'gunMuzzle', 0, 0, -2.88, 0, STATION_COLORS.muzzle, mounts, markers);
  mount(gun, 'coaxMuzzle', -0.26, -0.05, -0.48, 0, STATION_COLORS.muzzle, mounts, markers);
  mount(gun, 'gunnerTelescope', 0.25, 0.08, -0.33, 0, STATION_COLORS.gunner, mounts, markers);

  return {root, turret, gun, bowMg, mounts, markers};
}

/** Keep marker cones on their mounts. Call after moving the tank, before rendering. @param {ShermanRig} rig */
export function syncMarkers(rig) {
  if (!rig.markers.visible) return;
  rig.root.updateMatrixWorld(true);
  for (const m of rig.markers.children) {
    const t = /** @type {THREE.Object3D} */ (m.userData.target);
    t.getWorldPosition(m.position);
    t.getWorldQuaternion(m.quaternion);
  }
}
