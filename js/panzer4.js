// Low-poly Panzer IV Ausf. H (7.5 cm KwK 40 L/48) built from Three.js primitives, for the NPC tanks.
// Same conventions as sherman.js: metres, faces -Z, right is +X, up is +Y, origin on the ground under the hull centre.
// buildPanzer4() returns a plain rig object with the movable parts and named eye points / muzzles (for AI sight lines).
//
// Reference sizes (Ausf. H): hull 5.89 m, 7.02 m with the gun forward, 2.88 m wide over the tracks, 3.29 m over the
// side skirts, 2.68 m high to the cupola. Tracks 400 mm, 8 small road wheels a side on 4 leaf-spring bogies,
// 4 return rollers, front sprocket. Turret sits 66 mm left of the centre line. Gun -8° to +20°.
import * as THREE from 'three';
import {grime} from './textures.js';
import {profileSlab, add, wheelGeo, mount} from './modelkit.js';

export {syncMarkers} from './modelkit.js';

/** @typedef {import('./modelkit.js').P2} P2 */

/**
 * @typedef {Object} Panzer4Rig
 * @property {THREE.Group} root       whole vehicle; move and turn this to drive
 * @property {THREE.Group} turret     rotate .rotation.y to traverse (+ is left)
 * @property {THREE.Group} gun        gun trunnion; rotate .rotation.x to elevate (+ is up)
 * @property {THREE.Group} bowMg      radio operator's ball mount; .rotation.y traverse, .rotation.x elevation
 * @property {THREE.Group} skirts     hull Schürzen (side skirts); often lost in the field, see setSkirts()
 * @property {THREE.Group} turretSkirts  spaced plates round the turret, they turn with it
 * @property {Record<string, THREE.Object3D>} mounts  named eye points and muzzles, each looking down its own -Z
 * @property {THREE.Group} markers    small cones that show the mounts; toggle .visible
 */

/** Gun limits, degrees. */
export const PZ4_GUN = {depression:-8, elevation:20};

const COLORS = {
  yellow:0xb8a06a, yellowDark:0x9a8656, track:0x34302b, rubber:0x1f1f1d, steel:0x55554e,
  glass:0x1d262a, grille:0x2d2a22, light:0xd9d4b8
};
/** Marker colours, as in sherman.js. */
const MARK = {commander:0xffb23e, gunner:0xff5a4a, driver:0x4ad7ff, bowGunner:0x7dff7a, muzzle:0xffffff};

// Dunkelgelb over grime. Rolled plate gets dirt along the edges; the Pz IV is all flat plate, cast parts are few.
const PLATE = grime(11, true), SOFT = grime(17, false);
/** @param {number} c @param {THREE.Texture|null} [map] */
const mat = (c, map = PLATE) => new THREE.MeshLambertMaterial({color:c, flatShading:true, map});
const M = {
  yellow:mat(COLORS.yellow), yellowSoft:mat(COLORS.yellow, SOFT), yellowDark:mat(COLORS.yellowDark), track:mat(COLORS.track),
  rubber:mat(COLORS.rubber), steel:mat(COLORS.steel), glass:mat(COLORS.glass, null), grille:mat(COLORS.grille), light:mat(COLORS.light, null)
};

/**
 * Decal on a transparent plane. @param {number} w @param {number} h @param {number} px canvas width
 * @param {(g:CanvasRenderingContext2D, W:number, H:number) => void} draw
 */
function decal(w, h, px, draw) {
  const c = document.createElement('canvas');
  c.width = px; c.height = Math.round(px * h / w);
  draw(/** @type {CanvasRenderingContext2D} */ (c.getContext('2d')), c.width, c.height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshLambertMaterial({map:tex, transparent:true, polygonOffset:true, polygonOffsetFactor:-2});
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

/** Balkenkreuz: black cross with white edges. @param {number} size */
function crossDecal(size) {
  return decal(size, size, 128, (g, W) => {
    const arm = W * 0.22, edge = W * 0.06;
    g.fillStyle = '#e8e4d6';
    g.fillRect(W / 2 - arm / 2 - edge, 0, arm + 2 * edge, W);
    g.fillRect(0, W / 2 - arm / 2 - edge, W, arm + 2 * edge);
    g.fillStyle = '#151515';
    g.fillRect(W / 2 - arm / 2, edge, arm, W - 2 * edge);
    g.fillRect(edge, W / 2 - arm / 2, W - 2 * edge, arm);
  });
}

/** Turret number, red with a white outline, as painted on the turret skirts. @param {string} text */
function numberDecal(text) {
  return decal(0.66, 0.3, 256, (g, W, H) => {
    g.font = `bold ${Math.round(H * 0.86)}px sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = H * 0.1; g.strokeStyle = '#e8e4d6'; g.fillStyle = '#8c1c16';
    g.strokeText(text, W / 2, H / 2 + H * 0.04);
    g.fillText(text, W / 2, H / 2 + H * 0.04);
  });
}

/** Track run geometry (side profile). Sprocket at the front, idler at the rear, as [forward, height] centres. */
const TRACK = {
  x:1.24,             // track centre: 2.88 m over the tracks, 400 mm shoes
  width:0.4,
  thick:0.06,
  sprocket:/** @type {P2} */ ([2.52, 0.72]), sprocketR:0.35,
  idler:/** @type {P2} */ ([-2.56, 0.7]), idlerR:0.32,
  groundRear:-2.02, groundFront:2.02,
  wheelR:0.235,       // 470 mm road wheels
  bogies:[-1.5, -0.5, 0.5, 1.5], pair:0.26,
  rollers:[-1.55, -0.55, 0.45, 1.45]
};

/**
 * Track outline: ground run, round the sprocket, top run, round the idler.
 * @param {number} grow how far outside the sprocket/idler/ground surface the line runs @returns {P2[]}
 */
function trackOutline(grow) {
  const t = TRACK, n = 12, D = Math.PI / 180;
  const y0 = t.thick - grow, inset = t.thick - grow;
  /** @type {P2[]} */
  const pts = [[t.groundRear + inset, y0], [t.groundFront - inset, y0]];
  for (let i = 0; i <= n; i++) {
    const a = (-55 + 150 * i / n) * D, r = t.sprocketR + grow;
    pts.push([t.sprocket[0] + Math.cos(a) * r, t.sprocket[1] + Math.sin(a) * r]);
  }
  for (let i = 0; i <= n; i++) {
    const a = (85 + 150 * i / n) * D, r = t.idlerR + grow;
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

/** Track, sprocket, idler, 4 leaf-spring bogies of paired road wheels, 4 return rollers. @param {THREE.Group} hull @param {number} side */
function buildRunningGear(hull, side) {
  const t = TRACK, x = side * t.x;
  const track = profileSlab(trackOutline(t.thick), t.width, M.track, trackOutline(0));
  track.position.x = x;
  hull.add(track);

  add(hull, wheelGeo(t.sprocketR, 0.34, 15), M.steel, x, t.sprocket[1], -t.sprocket[0]);
  add(hull, wheelGeo(t.sprocketR * 0.5, 0.42, 10), M.yellowDark, x, t.sprocket[1], -t.sprocket[0]);
  add(hull, wheelGeo(t.idlerR, 0.3, 14), M.steel, x, t.idler[1], -t.idler[0]);
  add(hull, wheelGeo(t.idlerR * 0.45, 0.36, 8), M.yellowDark, x, t.idler[1], -t.idler[0]);
  const wy = t.thick + t.wheelR;
  for (const bf of t.bogies) {
    for (const d of [-t.pair, t.pair]) {
      add(hull, wheelGeo(t.wheelR, 0.3), M.rubber, x, wy, -(bf + d));
      add(hull, wheelGeo(0.18, 0.32, 10), M.yellowSoft, x, wy, -(bf + d));
      add(hull, wheelGeo(0.06, 0.36, 8), M.steel, x, wy, -(bf + d));           // hub cap
    }
    // Bogie: swing arms from a bracket bolted to the hull, quarter-elliptic leaf spring on top.
    add(hull, new THREE.BoxGeometry(0.12, 0.2, 0.56), M.yellowDark, x - side * 0.22, wy + 0.06, -bf);
    add(hull, new THREE.BoxGeometry(0.1, 0.06, 0.5), M.steel, x - side * 0.22, wy + 0.2, -bf);
  }
  for (const rf of t.rollers) add(hull, wheelGeo(0.1, 0.2, 10), M.rubber, x, topRunInner(rf) - 0.1, -rf);
  // Track guard along the full length, above the top run.
  add(hull, new THREE.BoxGeometry(0.44, 0.02, 5.95), M.yellowDark, x, 1.15, -0.03);
}

/**
 * Convex solid lofted through plan outlines at several heights (turret, cupola). Each ring is a list of [x, z]
 * points in order round the outline; every ring has the same count. Faces are wound outward from the centroid.
 * @param {{y:number, pts:[number, number][]}[]} rings bottom to top @returns {THREE.BufferGeometry}
 */
function loft(rings) {
  const n = rings[0].pts.length;
  const V = rings.map((r) => r.pts.map(([x, z]) => new THREE.Vector3(x, r.y, z)));
  const c = new THREE.Vector3();
  for (const ring of V) for (const v of ring) c.add(v);
  c.divideScalar(n * V.length);
  /** @type {number[]} */
  const pos = [], uv = [];
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), mid = new THREE.Vector3();
  /** @param {THREE.Vector3} a @param {THREE.Vector3} b @param {THREE.Vector3} d @param {number[]} uvs */
  const tri = (a, b, d, uvs) => {
    ab.subVectors(b, a); ac.subVectors(d, a);
    mid.copy(a).add(b).add(d).divideScalar(3).sub(c);
    const out = ab.cross(ac).dot(mid) > 0;
    const vs = out ? [a, b, d] : [a, d, b];
    const us = out ? uvs : [uvs[0], uvs[1], uvs[4], uvs[5], uvs[2], uvs[3]];
    for (const v of vs) pos.push(v.x, v.y, v.z);
    uv.push(...us);
  };
  const top = rings[rings.length - 1].y;
  for (let l = 0; l < V.length - 1; l++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const u0 = i / n, u1 = (i + 1) / n, v0 = rings[l].y / top, v1 = rings[l + 1].y / top;
      tri(V[l][i], V[l][j], V[l + 1][j], [u0, v0, u1, v0, u1, v1]);
      tri(V[l][i], V[l + 1][j], V[l + 1][i], [u0, v0, u1, v1, u0, v1]);
    }
  }
  for (const ring of [V[0], V[V.length - 1]]) {
    for (let i = 1; i < n - 1; i++) {
      const p = [ring[0], ring[i], ring[i + 1]];
      tri(p[0], p[1], p[2], p.flatMap((v) => [0.5 + v.x * 0.4, 0.5 + v.z * 0.4]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * Turret plan outline at a given inset: narrow front plate, angled cheeks, straight sides, angled rear corners.
 * [x, z] in turret space, z forward is negative. Side walls lean in 25°, front and rear plates about 10°.
 * @param {number} side inset of the side walls @param {number} end inset of the front and rear plates @returns {[number, number][]}
 */
function turretPlan(side, end) {
  const fr = 0.98 - end, rr = 0.95 - end, hw = 0.92 - side;
  return [
    [-0.66 + end * 0.6, -fr], [0.66 - end * 0.6, -fr], [hw, -0.48], [hw, 0.62], [0.6 - side * 0.4, rr], [-0.6 + side * 0.4, rr], [-hw, 0.62], [-hw, -0.48]
  ];
}

/** @param {{number?:string}} [opts] number: turret number painted on the skirts (default '823') @returns {Panzer4Rig} */
export function buildPanzer4(opts = {}) {
  /** @type {Record<string, THREE.Object3D>} */
  const mounts = {};
  const markers = new THREE.Group();
  markers.visible = false;
  const skirts = new THREE.Group();

  const root = new THREE.Group();
  root.name = 'panzer4';
  const hull = new THREE.Group();
  root.add(hull);

  // Lower hull between the tracks: belly, lower nose plate leaning back, shallow transmission glacis up to the driver's plate.
  hull.add(profileSlab([[-2.72, 0.42], [2.5, 0.42], [2.74, 0.52], [2.93, 1.08], [2.0, 1.42], [-2.9, 1.3], [-2.9, 0.62]], 1.9, M.yellow));
  // Final drive housings at the front corners, on the sprocket axis.
  for (const s of [-1, 1]) add(hull, wheelGeo(0.2, 0.2, 12), M.yellowSoft, s * 0.98, TRACK.sprocket[1], -TRACK.sprocket[0]);
  // Superstructure over the tracks: near-vertical 80 mm driver's plate, flat roof, short slope down at the rear.
  hull.add(profileSlab([[-2.88, 1.14], [2.0, 1.14], [1.93, 1.76], [-2.72, 1.76], [-2.88, 1.62]], 2.6, M.yellow));
  buildRunningGear(hull, -1);
  buildRunningGear(hull, 1);

  // Transmission access hatches and brake vents on the glacis.
  const glacis = Math.atan2(1.42 - 1.08, 2.93 - 2.0);
  for (const s of [-1, 1]) {
    add(hull, new THREE.BoxGeometry(0.62, 0.03, 0.5), M.yellowDark, s * 0.45, 1.28, -2.42).rotation.x = -glacis;
    add(hull, new THREE.BoxGeometry(0.22, 0.06, 0.14), M.yellowDark, s * 0.45, 1.4, -2.12).rotation.x = -glacis;
  }
  // Spare track links across the nose plate.
  for (let i = 0; i < 7; i++) {
    const l = add(hull, new THREE.BoxGeometry(0.36, 0.12, 0.04), M.track, -0.75 + i * 0.25, 0.8, -2.86);
    l.rotation.x = -0.4; l.rotation.z = Math.PI / 2;
  }
  // Driver's visor (left) with its vision slit, and the radio operator's ball-mounted MG 34 (right).
  add(hull, new THREE.BoxGeometry(0.34, 0.14, 0.08), M.yellowDark, -0.55, 1.6, -1.98);
  add(hull, new THREE.BoxGeometry(0.2, 0.025, 0.01), M.glass, -0.55, 1.6, -2.025);
  mount(hull, 'driver', -0.55, 1.6, -2.04, 0, MARK.driver, mounts, markers);
  const bowMg = new THREE.Group();
  bowMg.position.set(0.55, 1.6, -1.97);
  hull.add(bowMg);
  add(bowMg, new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), M.yellowDark, 0, 0, 0);
  add(bowMg, new THREE.CylinderGeometry(0.028, 0.028, 0.3, 8).rotateX(Math.PI / 2), M.steel, 0, 0, -0.26);   // perforated jacket
  add(bowMg, new THREE.CylinderGeometry(0.012, 0.012, 0.1, 6).rotateX(Math.PI / 2), M.steel, 0, 0, -0.45);
  mount(bowMg, 'bowMgMuzzle', 0, 0, -0.5, 0, MARK.bowGunner, mounts, markers);
  // Driver's and radio operator's roof hatches, up front, and a single headlight on the left guard.
  for (const s of [-1, 1]) add(hull, new THREE.BoxGeometry(0.5, 0.04, 0.44), M.yellowDark, s * 0.62, 1.78, -1.5);
  add(hull, new THREE.CylinderGeometry(0.08, 0.08, 0.12, 10).rotateX(Math.PI / 2), M.light, -1.12, 1.28, -2.35);
  add(hull, new THREE.CylinderGeometry(0.09, 0.09, 0.13, 10).rotateX(Math.PI / 2), M.yellowDark, -1.12, 1.28, -2.29);

  // Engine deck: two big access hatches with raised air cowls, intake louvres on the sides.
  for (const s of [-1, 1]) {
    add(hull, new THREE.BoxGeometry(0.9, 0.04, 1.1), M.yellowDark, s * 0.5, 1.78, 1.75);
    add(hull, new THREE.BoxGeometry(0.4, 0.1, 0.24), M.yellowDark, s * 0.5, 1.84, 1.35);
    add(hull, new THREE.BoxGeometry(0.02, 0.22, 0.6), M.grille, s * 1.305, 1.5, 1.9);
  }
  add(hull, new THREE.BoxGeometry(2.2, 0.03, 0.18), M.grille, 0, 1.775, 2.55);
  // Radio antenna on the right rear of the superstructure.
  add(hull, new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), M.steel, 1.15, 1.81, 1.05);
  add(hull, new THREE.CylinderGeometry(0.006, 0.01, 2.0, 5), M.steel, 1.15, 2.8, 1.05).name = 'antenna';
  // Rear plate: the big transverse muffler and the two small auxiliary mufflers, tow pintle.
  add(hull, new THREE.CylinderGeometry(0.16, 0.16, 0.95, 12).rotateZ(Math.PI / 2), M.steel, 0.2, 0.98, 2.98);
  for (const s of [-1, 1]) add(hull, new THREE.CylinderGeometry(0.07, 0.07, 0.3, 10), M.steel, -0.6 + s * 0.16, 0.7, 2.96);
  add(hull, new THREE.BoxGeometry(0.16, 0.12, 0.16), M.yellowDark, 0, 0.55, 2.96);

  // Hull Schürzen: 5 mm plates hung from a rail on brackets off the superstructure side, clear of the track.
  {
    const SX = 1.6, top = 1.68, h = 1.0, panels = [[1.95, 1.08], [1.08, 0.18], [0.18, -0.72], [-0.72, -1.62], [-1.62, -2.5]];
    for (const s of [-1, 1]) {
      add(skirts, new THREE.BoxGeometry(0.04, 0.05, 4.5), M.yellowDark, s * (SX - 0.03), top - 0.02, 0.27);   // rail
      for (const f of [1.7, 0.6, -0.5, -1.6, -2.4]) add(skirts, new THREE.BoxGeometry(SX - 1.3, 0.04, 0.05), M.yellowDark, s * (1.3 + (SX - 1.3) / 2), top - 0.02, -f);
      for (const [f0, f1] of panels) {
        const p = add(skirts, new THREE.BoxGeometry(0.012, h, f0 - f1 - 0.02), M.yellow, s * SX, top - h / 2, -(f0 + f1) / 2);
        p.rotation.z = s * 0.03; // hangs a touch outward at the foot
      }
      const cross = crossDecal(0.5);
      cross.position.set(s * (SX + 0.02), top - 0.42, 0.25);
      cross.rotation.y = s * Math.PI / 2;
      skirts.add(cross);
    }
  }
  hull.add(skirts);
  const rearCross = crossDecal(0.36);
  rearCross.position.set(-0.75, 1.48, 2.885);
  hull.add(rearCross);

  // Turret: ring centre just ahead of the hull centre, 66 mm left of the centre line.
  const turret = new THREE.Group();
  turret.position.set(-0.066, 1.76, -0.25);
  hull.add(turret);
  const TOP = 0.68;
  add(turret, loft([
    {y:0, pts:turretPlan(0, 0)}, {y:0.04, pts:turretPlan(0, 0)}, {y:TOP, pts:turretPlan(TOP * Math.tan(25 * Math.PI / 180), TOP * 0.18)}
  ]), M.yellow, 0, 0, 0);
  add(turret, new THREE.CylinderGeometry(0.8, 0.8, 0.04, 28), M.yellowDark, 0, 0, 0);                  // turret ring
  // Two-piece side hatches in the cheeks, vision ports either side of the mantlet.
  for (const s of [-1, 1]) {
    const hatch = add(turret, new THREE.BoxGeometry(0.03, 0.5, 0.52), M.yellowDark, s * 0.8, 0.3, 0.05);
    hatch.rotation.z = s * 25 * Math.PI / 180;
    add(turret, new THREE.BoxGeometry(0.18, 0.08, 0.05), M.yellowDark, s * 0.5, 0.42, -0.96);
  }
  // Stowage bin on the turret rear.
  add(turret, new THREE.BoxGeometry(1.0, 0.36, 0.34), M.yellow, 0, 0.3, 1.1);
  // Ventilator and signal port on the roof.
  add(turret, new THREE.CylinderGeometry(0.1, 0.12, 0.06, 10), M.yellowDark, 0.12, TOP + 0.03, -0.35);
  add(turret, new THREE.CylinderGeometry(0.05, 0.05, 0.08, 8), M.yellowDark, 0.35, TOP + 0.04, -0.1);

  // Commander's cupola at the turret rear: armoured drum with five vision slits under a two-piece hatch.
  const cup = new THREE.Vector3(0, TOP, 0.42);
  add(turret, new THREE.CylinderGeometry(0.33, 0.35, 0.24, 18), M.yellowSoft, cup.x, cup.y + 0.1, cup.z);   // reaches down onto the roof
  for (const s of [-1, 1]) {
    add(turret, new THREE.CylinderGeometry(0.3, 0.3, 0.035, 12, 1, false, s < 0 ? 0 : Math.PI, Math.PI), M.yellowDark, cup.x, cup.y + 0.235, cup.z);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 72 * Math.PI / 180; // centred on straight ahead, clockwise seen from above
    const slit = add(turret, new THREE.BoxGeometry(0.13, 0.035, 0.02), M.glass, cup.x + Math.sin(a) * 0.335, cup.y + 0.15, cup.z - Math.cos(a) * 0.335);
    slit.rotation.y = -a;
  }
  mount(turret, 'commander', cup.x, cup.y + 0.4, cup.z, 0, MARK.commander, mounts, markers); // head out of the hatch, as usual

  // Turret Schürzen: spaced plates round the sides and rear, clear of the walls, with doors over the side hatches.
  const turretSkirts = new THREE.Group();
  turret.add(turretSkirts);
  {
    const ty = 0.06, h = 0.62;
    /** @type {[number, number][]} */
    const ring = [[-1.12, -0.5], [-1.15, 0.85], [-0.82, 1.38], [0.82, 1.38], [1.15, 0.85], [1.12, -0.5]];
    for (let i = 0; i < ring.length - 1; i++) {
      const [x0, z0] = ring[i], [x1, z1] = ring[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const p = add(turretSkirts, new THREE.BoxGeometry(len, h, 0.012), M.yellow, (x0 + x1) / 2, ty + h / 2, (z0 + z1) / 2);
      p.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    }
    for (const s of [-1, 1]) {
      for (const z of [-0.3, 0.75]) add(turretSkirts, new THREE.BoxGeometry(0.3, 0.04, 0.04), M.yellowDark, s * 0.98, ty + h - 0.05, z); // brackets
      add(turretSkirts, new THREE.BoxGeometry(0.008, 0.4, 0.02), M.yellowDark, s * 1.135, ty + h / 2, 0.15);                          // door seam
      const num = numberDecal(opts.number ?? '823');
      num.position.set(s * 1.145, ty + h / 2 + 0.06, 0.55);
      num.rotation.y = s * Math.PI / 2;
      turretSkirts.add(num);
    }
  }

  // 7.5 cm KwK 40 L/48 on its trunnions behind the external mantlet. The muzzle brake ends 1.13 m ahead of the nose.
  const gun = new THREE.Group();
  gun.position.set(0, 0.36, -0.82);
  turret.add(gun);
  add(gun, new THREE.BoxGeometry(0.78, 0.46, 0.18), M.yellowSoft, 0, 0, -0.22);                              // mantlet
  add(gun, new THREE.CylinderGeometry(0.11, 0.12, 0.42, 12).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, -0.5); // recoil sleeve
  // The trunnion is 1.07 m ahead of the hull centre and the track runs to 2.95 m, so the muzzle is 2.95 + 1.13 - 1.07 out.
  const muzzleZ = -(2.95 + 1.13 - 1.07);
  const brake = 0.34, tubeStart = -0.7, tubeLen = -muzzleZ + tubeStart - brake;
  add(gun, new THREE.CylinderGeometry(0.06, 0.075, tubeLen, 14).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, tubeStart - tubeLen / 2);
  // Double-baffle muzzle brake: two chambers with a waist between.
  const bz = muzzleZ + brake;
  add(gun, new THREE.CylinderGeometry(0.105, 0.105, 0.13, 12).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, bz - 0.065);
  add(gun, new THREE.CylinderGeometry(0.075, 0.075, 0.08, 12).rotateX(Math.PI / 2), M.steel, 0, 0, bz - 0.17);
  add(gun, new THREE.CylinderGeometry(0.105, 0.105, 0.13, 12).rotateX(Math.PI / 2), M.yellowSoft, 0, 0, muzzleZ + 0.065);
  add(gun, new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8).rotateX(Math.PI / 2), M.steel, 0.22, -0.04, -0.36);   // coax MG 34
  add(gun, new THREE.CylinderGeometry(0.03, 0.03, 0.04, 8).rotateX(Math.PI / 2), M.glass, -0.22, 0.04, -0.32);   // TZF 5f sight
  mount(gun, 'gunMuzzle', 0, 0, muzzleZ, 0, MARK.muzzle, mounts, markers);
  mount(gun, 'coaxMuzzle', 0.22, -0.04, -0.43, 0, MARK.muzzle, mounts, markers);
  mount(gun, 'gunnerSight', -0.22, 0.04, -0.35, 0, MARK.gunner, mounts, markers);

  return {root, turret, gun, bowMg, skirts, turretSkirts, mounts, markers};
}

/** Show or hide all the Schürzen, hull and turret. @param {Panzer4Rig} rig @param {boolean} on */
export function setSkirts(rig, on) {
  rig.skirts.visible = rig.turretSkirts.visible = on;
}
