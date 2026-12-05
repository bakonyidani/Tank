// The test field from the gyro periscope experiment: flat ground, haze, distant hills,
// and simple props placed around the origin at 30 m to 1.8 km. North is -Z, east is +X.
import * as THREE from 'three';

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

/** @param {number} c */
const lambert = (c) => new THREE.MeshLambertMaterial({color:c});
const M = {
  ground:lambert(0x707a4c), wall:lambert(0x9a8f7c), roof:lambert(0x7a3e2e), leaf:lambert(0x3e5a33), trunk:lambert(0x4a3a2a),
  silo:lambert(0xa3a9ac), tower:lambert(0x7d8074), tank:lambert(0x575c37), rock:lambert(0x77726a),
  red:lambert(0xd8392b), white:lambert(0xf0f0ea), hill:lambert(0x66704c)
};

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
 */

/** @returns {World} */
export function createWorld() {
  const scene = new THREE.Scene();
  const HAZE = 0xb4c2c0;
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 250, 4200);

  scene.add(new THREE.HemisphereLight(0xe4edff, 0x4d4a30, 1.3));
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.8);
  sun.position.set(400, 600, 250);
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), M.ground);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const grid = new THREE.GridHelper(6000, 150, 0x3e4528, 0x3e4528);
  grid.position.y = 0.02;
  const gm = /** @type {THREE.LineBasicMaterial} */ (grid.material);
  gm.transparent = true;
  gm.opacity = 0.35;
  scene.add(grid);

  const props = new THREE.Group();
  for (const p of makeProps()) props.add(buildProp(p));
  // Red and white aiming post 50 m due north.
  const post = new THREE.Group();
  for (let i = 0; i < 6; i++) part(post, new THREE.CylinderGeometry(0.12, 0.12, 0.8, 8), i % 2 ? M.white : M.red, 0, 0.4 + i * 0.8, 0);
  post.position.set(0, 0, -50);
  props.add(post);
  scene.add(props);

  const r = rng(7);
  for (let i = 0; i < 14; i++) {
    const b = r() * 360, d = 2600 + r() * 1200;
    const h = new THREE.Mesh(new THREE.ConeGeometry(300 + r() * 500, 80 + r() * 160, 9), M.hill);
    h.position.set(Math.sin(b * D) * d, 40, -Math.cos(b * D) * d);
    scene.add(h);
  }
  return {scene, props, ground};
}
