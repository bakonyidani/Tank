// Low-poly M4A3 (75) Sherman built from Three.js primitives.
// Units are metres. The tank faces -Z, right is +X, up is +Y, and the origin is on the ground under the hull centre.
// Plain functions and plain objects only: buildSherman() returns a rig object with the movable parts and the crew view mounts.
import * as THREE from 'three';
import {grime} from './textures.js';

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

// Grime textures, shared: rolled plate gets dirt along every face's edges, cast parts (nose, turret, gun) do not.
const PLATE = grime(3, true), CAST = grime(5, false);
/** @param {number} c @param {THREE.Texture|null} [map] */
const mat = (c, map = PLATE) => new THREE.MeshLambertMaterial({color:c, flatShading:true, map});
const M = {
  olive:mat(COLORS.olive), turret:mat(COLORS.olive, CAST), oliveSmooth:new THREE.MeshLambertMaterial({color:COLORS.olive, map:CAST}), oliveDark:mat(COLORS.oliveDark), track:mat(COLORS.track), rubber:mat(COLORS.rubber),
  steel:mat(COLORS.steel), glass:mat(COLORS.glass, null), grille:mat(COLORS.grille), light:mat(COLORS.light, null)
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
  // The extruder's UVs are in metres; squeeze them into 0..1 so the grime texture covers the slab once.
  const uv = /** @type {THREE.BufferAttribute} */ (geo.getAttribute('uv'));
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < uv.count * 2; i++) { lo = Math.min(lo, uv.array[i]); hi = Math.max(hi, uv.array[i]); }
  for (let i = 0; i < uv.count * 2; i++) uv.array[i] = (uv.array[i] - lo) / (hi - lo || 1);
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

/** Track run geometry (side profile). Sprocket at the front, idler at the rear, as [forward, height] centres. */
const TRACK = {
  x:1.055,            // track centre, half of the 83" (2.11 m) tread
  width:0.42,         // 16.56" shoes
  thick:0.07,
  sprocket:/** @type {P2} */ ([2.48, 0.68]), sprocketR:0.3,
  idler:/** @type {P2} */ ([-2.66, 0.6]), idlerR:0.27,
  groundRear:-1.95, groundFront:1.95,
  wheelR:0.255
};

/**
 * Track outline: ground run, round the sprocket, top run, round the idler.
 * @param {number} grow how far outside the sprocket/idler/ground surface the line runs
 * @returns {P2[]}
 */
function trackOutline(grow) {
  const t = TRACK, n = 12, D = Math.PI / 180;
  const y0 = t.thick - grow, inset = t.thick - grow;
  /** @type {P2[]} */
  const pts = [[t.groundRear + inset, y0], [t.groundFront - inset, y0]];
  for (let i = 0; i <= n; i++) {
    const a = (-60 + 160 * i / n) * D, r = t.sprocketR + grow;
    pts.push([t.sprocket[0] + Math.cos(a) * r, t.sprocket[1] + Math.sin(a) * r]);
  }
  for (let i = 0; i <= n; i++) {
    const a = (80 + 160 * i / n) * D, r = t.idlerR + grow;
    pts.push([t.idler[0] + Math.cos(a) * r, t.idler[1] + Math.sin(a) * r]);
  }
  return pts;
}

/** Height of the inside of the top run at a given forward position. @param {number} f */
function topRunInner(f) {
  const t = TRACK;
  const f0 = t.idler[0], y0 = t.idler[1] + t.idlerR, f1 = t.sprocket[0], y1 = t.sprocket[1] + t.sprocketR;
  return y0 + (f - f0) / (f1 - f0) * (y1 - y0);
}

/** Track run with sprocket, idler, VVSS bogies and return rollers. @param {THREE.Group} hull @param {number} side -1 left, +1 right */
function buildRunningGear(hull, side) {
  const t = TRACK, x = side * t.x;
  // The track wraps the sprocket and idler exactly, so nothing pokes through.
  const track = profileSlab(trackOutline(t.thick), t.width, M.track, trackOutline(0));
  track.position.x = x;
  hull.add(track);

  add(hull, wheelGeo(t.sprocketR, 0.34, 13), M.steel, x, t.sprocket[1], -t.sprocket[0]);
  add(hull, wheelGeo(t.sprocketR * 0.55, 0.4, 10), M.oliveDark, x, t.sprocket[1], -t.sprocket[0]); // final drive hub
  add(hull, wheelGeo(t.idlerR, 0.32, 14), M.steel, x, t.idler[1], -t.idler[0]);
  const wy = t.thick + t.wheelR; // road wheels sit on the inside of the ground run
  for (const bf of [-1.55, 0, 1.55]) {
    for (const d of [-0.29, 0.29]) {
      add(hull, wheelGeo(t.wheelR, 0.3), M.rubber, x, wy, -(bf + d));
      add(hull, wheelGeo(0.17, 0.32, 10), M.steel, x, wy, -(bf + d));
    }
    add(hull, new THREE.BoxGeometry(0.22, 0.34, 0.62), M.oliveDark, x - side * 0.2, wy + 0.17, -bf); // bogie housing
    const rf = bf - 0.08;
    add(hull, wheelGeo(0.1, 0.22, 10), M.rubber, x, topRunInner(rf) - 0.1, -rf);                     // return roller
  }
}

/**
 * Side profile of the lower hull: belly, rounded transmission cover, up to the foot of the glacis.
 * @param {number} grow push the nose curve outward (for flanges)
 * @returns {P2[]}
 */
function noseProfile(grow) {
  const c = /** @type {P2} */ ([2.3, 0.8]), r = 0.4 + grow, n = 18, D = Math.PI / 180;
  /** @type {P2[]} */
  const pts = [[-2.72, 0.42]];
  for (let i = 0; i <= n; i++) {
    const a = (-95 + 150 * i / n) * D; // from under the belly, round the nose, to the glacis foot
    pts.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
  }
  pts.push([2.55, 1.14], [-2.85, 1.12]);
  return pts;
}

/** Final drive housing profile, centred on the sprocket axle. @returns {P2[]} */
function finalDriveProfile() {
  const [cf, cy] = TRACK.sprocket, r = 0.32, n = 14, D = Math.PI / 180;
  /** @type {P2[]} */
  const pts = [[2.05, cy - r]];
  for (let i = 0; i <= n; i++) {
    const a = (-90 + 180 * i / n) * D;
    pts.push([cf + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  pts.push([2.05, cy + r]);
  return pts;
}

/**
 * Turret shell as a low-poly loft. Walls stand nearly vertical all round, roll over to the roof in a few facets,
 * the front face leans back behind the mantlet, and the base steps in above the turret ring.
 * Plan outline: a squarish superellipse, longer to the rear for the bustle. Angle 0 is straight ahead (-Z), clockwise from above.
 * @returns {THREE.BufferGeometry}
 */
function turretShell() {
  const SEG = 32;
  const half = 0.95, front = 1.0, rear = 1.08, n = 2.6;
  /** @type {{y:number, inset:number}[]} levels from the ring up to the roof edge */
  const levels = [
    {y:0, inset:0.1}, {y:0.07, inset:0.01}, {y:0.47, inset:0}, {y:0.56, inset:0.05}, {y:0.62, inset:0.13}, {y:0.66, inset:0.26}
  ];
  const TOP = 0.66, LEAN = 0.34; // front face sets back this far over the wall height
  /** @param {number} a */
  const pw = (a) => Math.sign(a) * Math.pow(Math.abs(a), 2 / n);
  /** @type {number[]} */
  const pos = [];
  for (const lv of levels) {
    for (let i = 0; i < SEG; i++) {
      const a = i / SEG * Math.PI * 2;
      const sx = Math.sin(a), cz = Math.cos(a);
      const ox = pw(sx) * half, oz = cz > 0 ? -pw(cz) * front : -pw(cz) * rear;
      const len = Math.hypot(ox, oz), k = (len - lv.inset) / len;
      // weight of the sloped front face: full straight ahead, gone by about ±55°
      const w = cz > 0.55 ? Math.min(1, (cz - 0.55) / 0.3) : 0;
      const lean = w * LEAN * Math.max(0, lv.y - 0.07) / (TOP - 0.07);
      pos.push(ox * k, lv.y, oz * k + lean);
    }
  }
  const topCentre = pos.length / 3;
  pos.push(0, TOP + 0.02, 0.05);
  const bottomCentre = topCentre + 1;
  pos.push(0, 0, 0);
  /** @type {number[]} */
  const idx = [];
  for (let l = 0; l < levels.length - 1; l++) {
    for (let i = 0; i < SEG; i++) {
      const a = l * SEG + i, b = l * SEG + (i + 1) % SEG, c = a + SEG, d = b + SEG;
      idx.push(a, c, b, b, c, d);
    }
  }
  const last = (levels.length - 1) * SEG;
  for (let i = 0; i < SEG; i++) {
    idx.push(last + i, topCentre, last + (i + 1) % SEG);
    idx.push(i, (i + 1) % SEG, bottomCentre);
  }
  // UVs for the grime texture: u runs round the shell (mirrored, so there is no seam), v up the wall.
  /** @type {number[]} */
  const uv = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(Math.abs(Math.atan2(pos[i], -pos[i + 2])) / Math.PI * 1.5, pos[i + 1] / TOP * 0.5);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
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

  // Lower hull between the tracks. The transmission cover rounds over at the nose and sweeps back down to the belly.
  hull.add(profileSlab(noseProfile(0), 1.76, M.oliveSmooth));
  // Bolted flanges where the three-piece cover joins, just inboard of the final drives.
  for (const s of [-1, 1]) {
    const flange = profileSlab(noseProfile(0.025).filter(([f]) => f > 1.9), 0.04, M.oliveDark);
    flange.position.x = s * 0.56;
    hull.add(flange);
  }
  // Final drive housings: rounded pods on the sprocket axis, standing proud of the cover at each front corner.
  for (const s of [-1, 1]) {
    const pod = profileSlab(finalDriveProfile(), 0.3, M.oliveSmooth);
    pod.position.x = s * 0.73;
    hull.add(pod);
    add(hull, wheelGeo(0.2, 0.06, 16), M.oliveDark, s * 0.9, TRACK.sprocket[1], -TRACK.sprocket[0]); // outer flange to the sprocket
  }
  // Upper hull over the tracks: 56° glacis, flat roof up to the turret, engine deck sloping down to the rear.
  hull.add(profileSlab([[-2.88, 1.08], [2.5, 1.08], [2.6, 1.13], [1.55, 1.82], [-1.25, 1.82], [-2.72, 1.7], [-2.88, 1.36]], 2.58, M.olive));
  buildRunningGear(hull, -1);
  buildRunningGear(hull, 1);

  // Engine deck grilles and fuel caps.
  const deckTilt = Math.atan2(1.82 - 1.7, 2.72 - 1.25);
  /** @param {number} z */
  const deckY = (z) => 1.82 - (z - 1.25) * Math.tan(deckTilt);
  add(hull, new THREE.BoxGeometry(1.5, 0.03, 0.8), M.grille, 0, deckY(2.25) + 0.01, 2.25).rotation.x = deckTilt;
  add(hull, new THREE.BoxGeometry(1.5, 0.03, 0.4), M.grille, 0, deckY(1.55) + 0.01, 1.55).rotation.x = deckTilt;
  for (const s of [-1, 1]) add(hull, new THREE.CylinderGeometry(0.07, 0.07, 0.04, 10), M.steel, s * 1.0, deckY(1.75) + 0.01, 1.75).rotation.x = deckTilt;
  // Headlights with brush guards on the glacis corners.
  for (const s of [-1, 1]) {
    add(hull, new THREE.CylinderGeometry(0.09, 0.09, 0.1, 10).rotateX(Math.PI / 2), M.light, s * 1.0, 1.26, -2.5);
    add(hull, new THREE.TorusGeometry(0.13, 0.015, 4, 10, Math.PI).rotateX(-Math.PI / 2), M.steel, s * 1.0, 1.26, -2.52);
  }
  // Front fenders.
  for (const s of [-1, 1]) add(hull, new THREE.BoxGeometry(0.44, 0.02, 0.5), M.oliveDark, s * TRACK.x, 1.12, -2.55);
  // Driver (left) and bow gunner (right) hatches, each with a fixed periscope head in front.
  for (const s of [-1, 1]) {
    add(hull, new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), M.oliveDark, s * 0.52, 1.84, -1.12);
    add(hull, new THREE.BoxGeometry(0.2, 0.1, 0.14), M.steel, s * 0.52, 1.89, -1.33);
    add(hull, new THREE.BoxGeometry(0.17, 0.05, 0.01), M.glass, s * 0.52, 1.89, -1.405);
  }
  mount(hull, 'driver', -0.52, 1.89, -1.42, 0, STATION_COLORS.driver, mounts, markers);
  mount(hull, 'bowGunner', 0.52, 1.89, -1.42, 0, STATION_COLORS.bowGunner, mounts, markers);
  add(hull, new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.olive, 0, 1.82, -1.3); // ventilator dome

  // Bow MG ball mount on the right of the glacis.
  const bowMg = new THREE.Group();
  bowMg.position.set(0.5, 1.5, -2.05);
  hull.add(bowMg);
  add(bowMg, new THREE.SphereGeometry(0.15, 12, 8), M.oliveDark, 0, 0, 0);
  add(bowMg, new THREE.CylinderGeometry(0.035, 0.035, 0.38, 8).rotateX(Math.PI / 2), M.steel, 0, 0, -0.3);
  mount(bowMg, 'bowMgMuzzle', 0, 0, -0.5, 0, STATION_COLORS.bowGunner, mounts, markers);

  // Stars on the hull sides.
  for (const s of [-1, 1]) {
    const star = starDecal(0.7);
    star.position.set(s * 1.292, 1.45, 0.35);
    star.rotation.y = s * Math.PI / 2;
    hull.add(star);
  }

  // Turret: ring centre slightly ahead of hull centre.
  const turret = new THREE.Group();
  turret.position.set(0, 1.82, 0.05);
  hull.add(turret);
  add(turret, turretShell(), M.turret, 0, 0, 0);
  add(turret, new THREE.CylinderGeometry(0.86, 0.86, 0.04, 28), M.oliveDark, 0, 0.0, 0.02);     // turret ring, seen under the recess
  // Bustle: overhangs the engine deck at the rear, lower than the roof, with a chamfered top edge.
  {
    const bustle = profileSlab([[-0.6, 0.1], [-1.3, 0.14], [-1.43, 0.28], [-1.4, 0.48], [-1.27, 0.6], [-0.6, 0.64]], 1.3, M.olive);
    // Taper in plan: full 1.3 m width where it leaves the turret, about 1.05 m at the rear plate.
    const p = bustle.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - 0.2 * Math.max(0, p.getZ(i) - 0.6) / 0.83));
    bustle.geometry.computeVertexNormals();
    turret.add(bustle);
  }
  // Fixed gun shield that the mantlet rocks against, filling the gap to the sloped front face.
  add(turret, new THREE.BoxGeometry(1.05, 0.62, 0.4), M.olive, 0, 0.33, -0.66);
  add(turret, new THREE.CylinderGeometry(0.08, 0.1, 0.12, 10), M.oliveDark, -0.45, 0.66, 1.1);  // radio antenna base
  add(turret, new THREE.CylinderGeometry(0.31, 0.31, 0.03, 16), M.oliveDark, -0.4, 0.69, 0.25);  // loader hatch
  for (const s of [-1, 1]) {
    const star = starDecal(0.48);
    star.position.set(s * 0.957, 0.3, 0.2);
    star.rotation.y = s * Math.PI / 2;
    turret.add(star);
  }

  // Commander's vision cupola, right rear, with six blocks every 60°.
  const cup = new THREE.Vector3(0.4, 0.68, 0.3);
  add(turret, new THREE.CylinderGeometry(0.36, 0.38, 0.28, 18), M.olive, cup.x, cup.y + 0.02, cup.z); // reaches down onto the curved roof edge
  add(turret, new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), M.oliveDark, cup.x, cup.y + 0.175, cup.z);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3; // 0 = straight ahead, clockwise seen from above
    const dx = Math.sin(a), dz = -Math.cos(a);
    const block = add(turret, new THREE.BoxGeometry(0.15, 0.09, 0.04), M.glass, cup.x + dx * 0.37, cup.y + 0.09, cup.z + dz * 0.37);
    block.rotation.y = -a;
    mount(turret, 'commander' + i, cup.x + dx * 0.4, cup.y + 0.09, cup.z + dz * 0.4, -a, STATION_COLORS.commander, mounts, markers);
  }

  // Gunner's M4 periscope head, front right on the roof, outboard and level with the front of the vane sight.
  // Low and far out to the side, so it only shows as a small corner in the commander's front block,
  // and its window sits above the mantlet so the gunner sees over the gun.
  add(turret, new THREE.BoxGeometry(0.16, 0.18, 0.2), M.steel, 0.8, 0.57, -0.6);
  add(turret, new THREE.BoxGeometry(0.13, 0.07, 0.01), M.glass, 0.8, 0.62, -0.705);
  mount(turret, 'gunnerPeriscope', 0.8, 0.62, -0.72, 0, STATION_COLORS.gunner, mounts, markers);

  // Commander's vane sight: a single blade on a post, dead ahead of the front vision block and parallel to the bore.
  // Its tip sits just under the block's line of sight, so laying the blade on a target points the gun at it.
  add(turret, new THREE.CylinderGeometry(0.012, 0.016, 0.12, 6), M.steel, 0.4, 0.6, -0.62);
  add(turret, new THREE.BoxGeometry(0.006, 0.1, 0.07), M.steel, 0.4, 0.705, -0.62);

  // Gun on its trunnions, behind the M34A1 mantlet.
  const gun = new THREE.Group();
  gun.position.set(0, 0.33, -0.86);
  turret.add(gun);
  add(gun, new THREE.BoxGeometry(0.95, 0.58, 0.28), M.olive, 0, 0, -0.12);
  add(gun, new THREE.CylinderGeometry(0.13, 0.15, 0.4, 12).rotateX(Math.PI / 2), M.olive, 0, 0, -0.42);
  // 75 mm M3, L/40, 3.0 m overall. Its muzzle ends level with the hull nose (zero overhang with the turret forward).
  // Tube tapers from about 150 mm across at the mantlet to about 105 mm at the muzzle. No muzzle device.
  add(gun, new THREE.CylinderGeometry(0.075, 0.052, 1.69, 16).rotateX(Math.PI / 2), M.oliveSmooth, 0, 0, -1.195);
  add(gun, new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8).rotateX(Math.PI / 2), M.steel, -0.26, -0.05, -0.36); // coax .30
  add(gun, new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8).rotateX(Math.PI / 2), M.glass, 0.25, 0.08, -0.29);     // telescope port
  mount(gun, 'gunMuzzle', 0, 0, -2.04, 0, STATION_COLORS.muzzle, mounts, markers);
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
