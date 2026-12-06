// The test field from the gyro periscope experiment: flat ground, haze, distant hills,
// and simple props placed around the origin at 30 m to 1.8 km. North is -Z, east is +X.
// The northern half (in front of the tank's start) is a firing range: at each marked range a tank hulk
// (hard target) and a truck (soft target), with a range board.
import * as THREE from 'three';
import {fbm, groundDetail, grime, rust, canvasCloth, charred, blob} from './textures.js';

const D = Math.PI / 180;

/** @param {number} seed @returns {() => number} deterministic 0..1 */
export function rng(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** @typedef {'house'|'tree'|'silo'|'tower'|'tank'|'rock'} PropKind */
/** @typedef {{kind:PropKind, bearing:number, dist:number, size:number}} Prop */

const GRIME = grime(21), GRIME_SOFT = grime(23, false);
/** @param {number} c @param {THREE.Texture|null} [map] */
const lambert = (c, map = null) => new THREE.MeshLambertMaterial({color:c, map});
const M = {
  wall:lambert(0x9a8f7c, GRIME), roof:lambert(0x7a3e2e, GRIME), leaf:lambert(0x3e5a33, GRIME_SOFT), trunk:lambert(0x4a3a2a, GRIME_SOFT),
  silo:lambert(0xa3a9ac, GRIME), tower:lambert(0x7d8074, GRIME), tank:lambert(0xffffff, rust()), rock:lambert(0x77726a, GRIME_SOFT),
  red:lambert(0xd8392b), white:lambert(0xf0f0ea), hill:lambert(0x6a7a76),
  truck:lambert(0x5e633c, GRIME), canvas:lambert(0x8f8862, canvasCloth()), tyre:lambert(0x1e1e1a), charred:lambert(0xffffff, charred())
};

/** Fake contact shadows: one soft dark blob per object, laid flat on the ground. */
const BLOB = new THREE.MeshBasicMaterial({map:blob(), transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-4});
const BLOB_GEO = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
/** @param {number} w across @param {number} l along (local z) @returns {THREE.Mesh} */
export function shadowBlob(w, l) {
  const m = new THREE.Mesh(BLOB_GEO, BLOB);
  m.scale.set(w, 1, l);
  m.position.y = 0.02;
  m.renderOrder = -1;
  return m;
}
/** @type {Record<string, (s:number) => [number, number]>} blob size per prop kind */
const BLOB_SIZE = {house:(s) => [13 * s, 13 * s], tree:(s) => [5.5 * s, 5.5 * s], silo:(s) => [8.5 * s, 8.5 * s],
  tower:(s) => [6 * s, 6 * s], tank:() => [5, 9], rock:(s) => [7.5 * s, 5 * s]};

/**
 * The ground: a big plane with vertex colours for the large-scale look (fields, damp and dry patches,
 * all fading with distance under the haze), times a fine grain texture that repeats every 6 m.
 * @returns {THREE.Mesh}
 */
function buildGround() {
  const SIZE = 12000, SEG = 300;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2);
  const big = fbm(6, 4, 5), patch = fbm(24, 3, 6), field = rng(9);
  // Fields: a patchwork of 250 m cells on a slightly turned grid, each with its own tint.
  const FIELD = 250, rot = 17 * D, tints = new Map();
  /** @param {number} i @param {number} j */
  const tint = (i, j) => {
    const k = i * 1000 + j;
    if (!tints.has(k)) {
      const r = field();
      tints.set(k, r < 0.4 ? [1, 1, 1] : r < 0.62 ? [1.28, 1.16, 0.72] : r < 0.82 ? [0.76, 0.9, 0.78] : [1.45, 1.16, 0.7]);
    }
    return tints.get(k);
  };
  const pos = geo.getAttribute('position'), col = [];
  const base = new THREE.Color(0x93a062).convertSRGBToLinear();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const u = x / SIZE + 0.5, v = z / SIZE + 0.5;
    const fx = Math.cos(rot) * x - Math.sin(rot) * z, fz = Math.sin(rot) * x + Math.cos(rot) * z;
    const t = tint(Math.floor(fx / FIELD), Math.floor(fz / FIELD));
    const b = 0.75 + 0.5 * big(u, v);
    const p = patch(u, v);
    const damp = p < 0.36 ? 0.8 : 1;   // darker, damp hollows
    const dry = p > 0.68 ? 1.12 : 1;   // pale, dry spots
    col.push(base.r * b * damp * dry * t[0], base.g * b * damp * dry * t[1], base.b * b * damp * (dry > 1 ? 1.2 : 1) * t[2]);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const detail = groundDetail();
  detail.repeat.set(SIZE / 6, SIZE / 6);
  const mat = new THREE.MeshLambertMaterial({map:detail, vertexColors:true});
  // Hide the tiling: sample the same grain three times, at different scales and turned against each
  // other, and multiply. The pattern then only repeats where all three line up, which is kilometres away.
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 uvA = vMapUv;
      vec2 uvB = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.37 + vec2(0.31, 0.17);
      vec2 uvC = mat2(0.28, 0.96, -0.96, 0.28) * vMapUv * 0.061 + vec2(0.53, 0.71);
      vec3 grain = texture2D(map, uvA).rgb * texture2D(map, uvB).rgb * texture2D(map, uvC).rgb;
      diffuseColor.rgb *= grain * 1.12;`);
  };
  return new THREE.Mesh(geo, mat);
}

/**
 * @param {THREE.Group} g @param {THREE.BufferGeometry} geo @param {THREE.Material} mat
 * @param {number} x @param {number} y @param {number} z
 */
function part(g, geo, mat, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  g.add(m);
  return m;
}

/** @param {Prop} p */
function buildProp(p) {
  const g = new THREE.Group();
  const s = p.size;
  if (p.kind === 'house') {
    part(g, new THREE.BoxGeometry(8 * s, 5 * s, 8 * s), M.wall, 0, 2.5 * s, 0);
    part(g, new THREE.ConeGeometry(6 * s, 3.5 * s, 4), M.roof, 0, 6.75 * s, 0).rotation.y = Math.PI / 4;
  } else if (p.kind === 'tree') {
    part(g, new THREE.CylinderGeometry(0.3 * s, 0.4 * s, 3 * s, 6), M.trunk, 0, 1.5 * s, 0);
    part(g, new THREE.ConeGeometry(2.6 * s, 8 * s, 7), M.leaf, 0, 7 * s, 0);
  } else if (p.kind === 'silo') {
    part(g, new THREE.CylinderGeometry(3 * s, 3 * s, 14 * s, 16), M.silo, 0, 7 * s, 0);
    part(g, new THREE.ConeGeometry(3.2 * s, 2.5 * s, 16), M.roof, 0, 15.25 * s, 0);
  } else if (p.kind === 'tower') {
    part(g, new THREE.BoxGeometry(2.4 * s, 22 * s, 2.4 * s), M.tower, 0, 11 * s, 0);
    part(g, new THREE.BoxGeometry(5 * s, 3 * s, 5 * s), M.tower, 0, 23.5 * s, 0);
  } else if (p.kind === 'tank') {
    part(g, new THREE.BoxGeometry(3.6, 1.8, 7), M.tank, 0, 1.3, 0);
    part(g, new THREE.BoxGeometry(3, 1.3, 3.4), M.tank, 0, 2.85, 0.4);
    part(g, new THREE.CylinderGeometry(0.14, 0.14, 5, 8), M.tank, 0, 2.95, -3.6).rotation.x = Math.PI / 2;
  } else {
    part(g, new THREE.DodecahedronGeometry(2.4 * s), M.rock, 0, 0.8 * s, 0).scale.set(1.3, 0.6, 1);
  }
  g.position.set(Math.sin(p.bearing * D) * p.dist, 0, -Math.cos(p.bearing * D) * p.dist);
  g.rotation.y = p.bearing * 7 * D;
  return g;
}

/**
 * Firing range targets: a tank-sized hulk with a range board beside it. Ranges cover the 75 mm's
 * useful direct-fire band. Bearing is degrees from north, facing is the hulk's side-on angle to the gun.
 * @typedef {{dist:number, bearing:number, facing:'side'|'front'}} RangeTarget
 * @type {RangeTarget[]}
 */
export const RANGE_TARGETS = [
  {dist:200, bearing:-32, facing:'front'}, {dist:400, bearing:22, facing:'side'}, {dist:600, bearing:-12, facing:'side'},
  {dist:800, bearing:38, facing:'front'}, {dist:1000, bearing:4, facing:'side'}, {dist:1200, bearing:-40, facing:'side'},
  {dist:1500, bearing:18, facing:'front'}, {dist:2000, bearing:-8, facing:'side'}, {dist:2500, bearing:30, facing:'side'}
];

/** Range board: white board on a post with the range in big black numbers. @param {number} dist */
function rangeBoard(dist) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#f0f0ea'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#111'; g.font = 'bold 96px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(dist), 128, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const b = new THREE.Group();
  const w = 2 + dist / 400; // bigger boards further out so they stay readable in the sights
  part(b, new THREE.BoxGeometry(0.15, 1.6 + w / 2, 0.15), M.trunk, 0, (1.6 + w / 2) / 2, 0);
  part(b, new THREE.PlaneGeometry(w, w / 2), new THREE.MeshBasicMaterial({map:tex, side:THREE.DoubleSide, fog:true}), 0, 1.6 + w / 4, 0.09);
  return b;
}

/**
 * Something on the range that a shot can hit. Hit tests run in the target's own frame against `box`.
 * @typedef {Object} Target
 * @property {'tank'|'truck'} kind   tank = hard (for AP later), truck = soft (HE destroys it)
 * @property {number} dist           the range it stands at, m
 * @property {THREE.Group} group
 * @property {THREE.Box3} box        local bounding box
 * @property {THREE.Matrix4} inv     world → local
 * @property {boolean} alive
 */

/** Soft-skinned cargo truck, about 6.7 m long, cab at -z. @returns {THREE.Group} */
function buildTruck() {
  const g = new THREE.Group();
  part(g, new THREE.BoxGeometry(2.2, 1.0, 1.7), M.truck, 0, 1.25, -2.4);   // bonnet
  part(g, new THREE.BoxGeometry(2.2, 1.3, 1.3), M.truck, 0, 1.75, -0.95);  // cab
  part(g, new THREE.BoxGeometry(2.3, 0.7, 3.8), M.truck, 0, 1.25, 1.35);   // cargo bed
  part(g, new THREE.BoxGeometry(2.3, 1.4, 3.6), M.canvas, 0, 2.3, 1.4);    // canvas cover
  for (const z of [-2.3, 0.9, 2.2]) for (const x of [-1, 1]) {
    part(g, new THREE.CylinderGeometry(0.48, 0.48, 0.35, 12).rotateZ(Math.PI / 2), M.tyre, x, 0.48, z);
  }
  return g;
}

/** Turn a destroyed target into a burnt-out wreck. @param {Target} t */
export function wreck(t) {
  t.alive = false;
  t.group.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material !== M.tyre && !(o.material instanceof THREE.MeshBasicMaterial)) o.material = M.charred;
  });
  // The canvas burns away: drop the cover to a low heap.
  if (t.kind !== 'truck') return;
  const cover = t.group.children.find((o) => o instanceof THREE.Mesh && o.position.y > 2.2);
  if (cover) { cover.scale.y = 0.25; cover.position.y = 1.75; }
}

/** @param {THREE.Group} g @param {'tank'|'truck'} kind @param {number} dist @returns {Target} */
function target(g, kind, dist) {
  return {kind, dist, group:g, box:new THREE.Box3(), inv:new THREE.Matrix4(), alive:true};
}

/**
 * One range station: a tank hulk (hard target) with a range board on its right and a truck (soft target) on its left.
 * @param {RangeTarget} t @param {Target[]} out
 */
function buildTarget(t, out) {
  const g = new THREE.Group();
  const side = t.facing === 'side';
  const hulk = buildProp({kind:'tank', bearing:0, dist:0, size:1});
  hulk.rotation.y = side ? Math.PI / 2 : Math.PI; // 'front': gun pointing at us
  g.add(hulk);
  const board = rangeBoard(t.dist);
  board.position.set(7, 0, 0);
  g.add(board);
  const truck = buildTruck();
  truck.position.set(-14, 0, 0);
  truck.rotation.y = side ? -Math.PI / 2 : 0;
  g.add(truck);
  // Contact shadows sit on the station, not inside the targets, so they stay out of the hit boxes.
  const hs = shadowBlob(5, 9); hs.rotation.y = hulk.rotation.y; g.add(hs);
  const ts = shadowBlob(3.6, 8.5); ts.position.x = -14; ts.rotation.y = truck.rotation.y; g.add(ts);
  // Face the whole station back toward the start.
  g.position.set(Math.sin(t.bearing * D) * t.dist, 0, -Math.cos(t.bearing * D) * t.dist);
  g.rotation.y = -t.bearing * D;
  g.updateMatrixWorld(true);
  for (const [obj, kind] of /** @type {[THREE.Group, 'tank'|'truck'][]} */ ([[hulk, 'tank'], [truck, 'truck']])) {
    const tg = target(obj, kind, t.dist);
    tg.inv.copy(obj.matrixWorld).invert();
    // Local box: the world box of the object as seen in its own frame.
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.computeBoundingBox();
      // One combined transform, mesh → target frame, so the box is not inflated by the station's bearing.
      const toLocal = new THREE.Matrix4().multiplyMatrices(tg.inv, o.matrixWorld);
      const b = /** @type {THREE.Box3} */ (o.geometry.boundingBox).clone().applyMatrix4(toLocal);
      tg.box.union(b);
    });
    out.push(tg);
  }
  return g;
}

/** Same seed and layout as the gyro test. @returns {Prop[]} */
function makeProps() {
  const r = rng(1944);
  /** @type {PropKind[]} */
  const kinds = ['house', 'tree', 'tree', 'silo', 'tower', 'tank', 'tank', 'rock'];
  /** @type {Prop[]} */
  const out = [];
  for (let i = 0; i < 60; i++) {
    out.push({kind:kinds[Math.floor(r() * kinds.length)], bearing:r() * 360, dist:30 * Math.pow(1800 / 30, r()), size:0.8 + r() * 0.6});
  }
  return out;
}

/**
 * @typedef {Object} World
 * @property {THREE.Scene} scene
 * @property {THREE.Group} props  everything solid except the ground
 * @property {THREE.Mesh} ground
 * @property {Target[]} targets  what shots can hit on the range
 * @property {MapData} map        what the commander's map shows
 */

/**
 * @typedef {{kind:PropKind, x:number, z:number, size:number, rot:number}} MapFeature
 * @typedef {Object} MapData
 * @property {MapFeature[]} features
 * @property {{x:number, z:number, r:number, base:number, h:number}[]} hills  cones: base radius r at height base, apex at base + h
 * @property {{dist:number, x:number, z:number, bearing:number}[]} ranges     range stations
 */

/** @returns {World} */
export function createWorld() {
  const scene = new THREE.Scene();
  const HAZE = 0xb4c2c0;
  scene.background = new THREE.Color(HAZE);
  // Exponential haze: light near, thickening with distance (about 13 % at 1 km, 45 % at 2 km, 90 % at 4 km).
  scene.fog = new THREE.FogExp2(HAZE, 0.00038);

  scene.add(new THREE.HemisphereLight(0xe4edff, 0x4d4a30, 1.3));
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.8);
  sun.position.set(400, 600, 250);
  scene.add(sun);

  const ground = buildGround();
  scene.add(ground);

  const props = new THREE.Group();
  /** @type {MapFeature[]} */
  const features = [];
  for (const p of makeProps()) {
    if (p.bearing <= 100 || p.bearing >= 260) continue; // keep the range clear
    const g = buildProp(p);
    const [bw, bl] = BLOB_SIZE[p.kind](p.size);
    g.add(shadowBlob(bw, bl));
    props.add(g);
    features.push({kind:p.kind, x:g.position.x, z:g.position.z, size:p.size, rot:g.rotation.y});
  }
  /** @type {Target[]} */
  const targets = [];
  for (const t of RANGE_TARGETS) props.add(buildTarget(t, targets));
  // Red and white aiming post 50 m due north.
  const post = new THREE.Group();
  for (let i = 0; i < 6; i++) part(post, new THREE.CylinderGeometry(0.12, 0.12, 0.8, 8), i % 2 ? M.white : M.red, 0, 0.4 + i * 0.8, 0);
  post.position.set(0, 0, -50);
  props.add(post);
  scene.add(props);

  /** @type {{x:number, z:number, r:number, base:number, h:number}[]} */
  const hills = [];
  const r = rng(7);
  for (let i = 0; i < 14; i++) {
    const b = r() * 360, d = 2600 + r() * 1200;
    const h = new THREE.Mesh(new THREE.ConeGeometry(300 + r() * 500, 80 + r() * 160, 9), M.hill);
    h.position.set(Math.sin(b * D) * d, 40, -Math.cos(b * D) * d);
    scene.add(h);
    const g = /** @type {THREE.ConeGeometry} */ (h.geometry).parameters;
    hills.push({x:h.position.x, z:h.position.z, r:g.radius, base:40 - g.height / 2, h:g.height});
  }
  const map = {features, hills, ranges:RANGE_TARGETS.map((t) => ({dist:t.dist, x:Math.sin(t.bearing * D) * t.dist, z:-Math.cos(t.bearing * D) * t.dist, bearing:t.bearing}))};
  return {scene, props, ground, targets, map};
}
