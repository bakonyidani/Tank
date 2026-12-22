// Driver training course, first cut: a straight dirt track running north from the start, marked with
// posts both sides, a few buildings beside it and a barn across the far end to stop at (or crash into).
// Czech hedgehogs (steel anti-tank obstacles) stand on and around the track: steer round them.
// Three hills cross the track, each steeper than the last, with a board at the foot giving its grade.
// Everything stands on the ground height from terrain.js.
// Trenches come first after the start: some narrow enough to bridge, some too wide (the tank tips in).
// Builds the Three.js meshes and the matching collision boxes (see collide.js).
import * as THREE from 'three';
import {grime, groundDetail} from './textures.js';
import {shadowBlob} from './world.js';
import {createTerrain, heightAt, lengthFor, maxGrade} from './terrain.js';

/** @typedef {import('./collide.js').Obstacle} Obstacle */

/** Where the tank starts: on the track's south end, facing up it (north), with the trenches ahead. */
export const TRAINING_START = {x:0, z:220, heading:0};

/** Track: a straight 10 m wide strip from just behind the start to 620 m north of the old start. */
const TRACK = {width:10, south:235, north:-620, postEvery:20};

/**
 * Trenches across the track: x from x1 to x2, z from the south lip (zs) northwards over `width` metres.
 * The M4 bridges a gap up to about 2.3 m (90 in); wider, it tips in nose first.
 * The two too-wide ones cover half the track each, so there is a way round.
 * @typedef {{x1:number, x2:number, zs:number, width:number, depth:number}} Trench
 * @type {Trench[]}
 */
export const TRENCHES = [
  {x1:-9, x2:9, zs:181, width:1.2, depth:1.8},
  {x1:-9, x2:9, zs:141, width:1.8, depth:1.8},
  {x1:-12, x2:0, zs:102, width:3.2, depth:2.2},
  {x1:0, x2:9, zs:101, width:2.2, depth:1.8},
  {x1:0, x2:12, zs:62, width:3.6, depth:2.2},
  {x1:-9, x2:9, zs:26, width:2, depth:1.8}
];
/** Widest gap the tank bridges, m. */
export const TRENCH_SPAN = 2.3;

/**
 * Hills across the track, by steepest grade: 12 % wants 3rd or lower, 30 % 2nd, 55 % 1st (see gradeTable in drivetrain.js).
 * @type {import('./terrain.js').Hill[]}
 */
const HILLS = [
  {z:-150, height:4, length:lengthFor(4, 0.12), halfWidth:45, fade:40},
  {z:-300, height:7, length:lengthFor(7, 0.30), halfWidth:45, fade:40},
  {z:-460, height:8, length:lengthFor(8, 0.55), halfWidth:45, fade:40}
];
/** Ground of the training area. */
export const TRAINING_TERRAIN = createTerrain(HILLS);
const ground = (/** @type {number} */ x, /** @type {number} */ z) => heightAt(TRAINING_TERRAIN, x, z);

/**
 * Buildings beside the track and the barn across its end. w across, l along the building's own heading.
 * @type {{x:number, z:number, w:number, l:number, h:number, heading:number, name:string}[]}
 */
const BUILDINGS = [
  {x:-16, z:-70, w:8, l:8, h:5, heading:0, name:'house'},
  {x:19, z:-235, w:10, l:16, h:6, heading:0, name:'barn'},
  {x:-15, z:-395, w:8, l:9, h:5, heading:20, name:'house'},
  {x:13, z:-540, w:7, l:7, h:4.5, heading:-10, name:'house'},
  {x:0, z:-645, w:10, l:26, h:7, heading:90, name:'barn'}
];

/**
 * Czech hedgehogs: three steel girders crossed at the middle, about 1.5 m tall and 2 m across.
 * On the track they alternate sides so there is always a lane round them; a few more lie off the track.
 * x, z in metres, turn in degrees.
 * @type {{x:number, z:number, turn:number}[]}
 */
const HEDGEHOGS = [
  {x:-2.5, z:-45, turn:10}, {x:2.5, z:-78, turn:40},
  {x:3, z:-220, turn:20}, {x:-2.5, z:-250, turn:55},
  {x:2, z:-360, turn:65}, {x:-1.5, z:-395, turn:15},
  {x:2.5, z:-510, turn:50}, {x:-2.5, z:-545, turn:35}, {x:1, z:-585, turn:5},
  {x:-11, z:-30, turn:25}, {x:12, z:-60, turn:70}, {x:-9, z:-230, turn:45}, {x:10, z:-380, turn:5}, {x:-10, z:-560, turn:30}
];
/** Girder length (m): standing on three ends, the hedgehog is L/√3 tall. */
const HOG_BEAM = 2.6;

const D = Math.PI / 180;
const GRIME = grime(31);
const MAT = {
  wall:new THREE.MeshLambertMaterial({color:0x9a8f7c, map:GRIME}),
  barn:new THREE.MeshLambertMaterial({color:0x7c5a3e, map:GRIME}),
  roof:new THREE.MeshLambertMaterial({color:0x7a3e2e, map:GRIME}),
  post:new THREE.MeshLambertMaterial({color:0xf0f0ea}),
  postTop:new THREE.MeshLambertMaterial({color:0xd8392b}),
  steel:new THREE.MeshLambertMaterial({color:0x4a3f36, map:GRIME})
};

/** One girder per axis, then the whole thing turned so the cube diagonal points up: it stands on three ends. */
const HOG_GEO = [
  new THREE.BoxGeometry(HOG_BEAM, 0.12, 0.12), new THREE.BoxGeometry(0.12, HOG_BEAM, 0.12), new THREE.BoxGeometry(0.12, 0.12, HOG_BEAM)
];
const HOG_TILT = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 1, 1).normalize(), new THREE.Vector3(0, 1, 0));
/** @param {number} turn degrees */
function buildHedgehog(turn) {
  const g = new THREE.Group();
  const core = new THREE.Group();
  for (const geo of HOG_GEO) core.add(new THREE.Mesh(geo, MAT.steel));
  core.quaternion.copy(HOG_TILT);
  core.position.y = HOG_BEAM / 2 / Math.sqrt(3);
  g.add(core, shadowBlob(2.4, 2.4));
  g.rotation.y = -turn * D;
  return g;
}

/** A ground-hugging sheet: a plane with every vertex lifted to the ground height (plus a little). */
function drape(/** @type {THREE.PlaneGeometry} */ geo, /** @type {number} */ cx, /** @type {number} */ cz, /** @type {number} */ lift) {
  geo.rotateX(-Math.PI / 2).translate(cx, 0, cz);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setY(i, ground(pos.getX(i), pos.getZ(i)) + lift);
  geo.computeVertexNormals();
  return geo;
}

/** Dirt track: same grain as the field, worn brown, following the ground. */
function buildTrack() {
  const len = TRACK.south - TRACK.north;
  const tex = groundDetail();
  tex.repeat.set(TRACK.width / 6, len / 6);
  const mat = new THREE.MeshLambertMaterial({color:0x8b7353, map:tex, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2});
  const m = new THREE.Mesh(drape(new THREE.PlaneGeometry(TRACK.width, len, 2, Math.ceil(len / 2)), 0, (TRACK.south + TRACK.north) / 2, 0.02), mat);
  m.renderOrder = -3; // after the field and hills, before the trench openings
  return m;
}

/** The hills: grass sheets over the flat field, 2 m mesh along the track, 4 m across. */
function buildHills() {
  const g = new THREE.Group();
  for (const h of HILLS) {
    const w = 2 * (h.halfWidth + h.fade);
    const tex = groundDetail();
    tex.repeat.set(w / 6, h.length / 6);
    const mat = new THREE.MeshLambertMaterial({color:0x74814b, map:tex}) // about the field's own shade;
    const m = new THREE.Mesh(drape(new THREE.PlaneGeometry(w, h.length, Math.ceil(w / 4), Math.ceil(h.length / 2)), 0, h.z, 0), mat);
    m.renderOrder = -4; // ground layer: drawn before the trench openings
    g.add(m);
  }
  return g;
}

/**
 * A trench is drawn as a real hole although the field under it is a solid plane: the opening is marked in
 * the stencil buffer (drawn after the ground, so anything in front still hides it), then the inside of
 * the trench box is drawn only there, ignoring the ground's depth. Each trench has its own stencil value
 * so one trench's walls never show through another's opening. Needs a renderer made with stencil: true.
 * @param {Trench} t @param {number} ref 1..255
 */
function buildTrench(t, ref) {
  const g = new THREE.Group();
  const w = t.x2 - t.x1, cx = (t.x1 + t.x2) / 2, cz = t.zs - t.width / 2;
  const opening = new THREE.Mesh(new THREE.PlaneGeometry(w, t.width).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    colorWrite:false, depthWrite:false, stencilWrite:true, stencilRef:ref,
    // Must win against the dirt track, which is itself pulled forward to sit on the field: at a distance
    // the track's bias beat a plain 4 cm lift and the opening vanished on the road.
    polygonOffset:true, polygonOffsetFactor:-8, polygonOffsetUnits:-32,
    stencilFunc:THREE.AlwaysStencilFunc, stencilZPass:THREE.ReplaceStencilOp
  }));
  opening.position.set(cx, 0.08, cz);
  opening.renderOrder = -2;
  const inside = new THREE.Mesh(new THREE.BoxGeometry(w, t.depth, t.width), new THREE.MeshLambertMaterial({
    color:0x5a4632, map:MAT.wall.map, side:THREE.BackSide, depthFunc:THREE.AlwaysDepth,
    stencilWrite:true, stencilRef:ref, stencilFunc:THREE.EqualStencilFunc,
    stencilFail:THREE.KeepStencilOp, stencilZFail:THREE.KeepStencilOp, stencilZPass:THREE.KeepStencilOp
  }));
  inside.position.set(cx, -t.depth / 2, cz);
  inside.renderOrder = -1;
  g.add(opening, inside);
  return g;
}

/** Board at the foot of a hill with its grade, on a post, facing the way in (south). @param {number} grade fraction */
function gradeBoard(grade) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#f2d23c'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#111'; g.lineWidth = 10; g.strokeRect(5, 5, 246, 118);
  g.fillStyle = '#111'; g.font = 'bold 84px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(`${Math.round(grade * 100)} %`, 128, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const b = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.4, 0.12), MAT.post);
  post.position.y = 1.2;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), new THREE.MeshBasicMaterial({map:tex}));
  board.position.set(0, 2.4, 0.07);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), MAT.steel);
  back.position.set(0, 2.4, 0.06);
  back.rotation.y = Math.PI;
  b.add(post, board, back);
  return b;
}


/** A building: walls and a pitched roof along its length. @param {typeof BUILDINGS[number]} b */
function buildBuilding(b) {
  const g = new THREE.Group();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.l), b.name === 'barn' ? MAT.barn : MAT.wall);
  walls.position.y = b.h / 2;
  g.add(walls);
  // Pitched roof: a triangular prism along the building.
  const shape = new THREE.Shape([new THREE.Vector2(-b.w / 2 - 0.4, 0), new THREE.Vector2(b.w / 2 + 0.4, 0), new THREE.Vector2(0, b.w * 0.4)]);
  const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {depth:b.l + 0.8, bevelEnabled:false}), MAT.roof);
  roof.position.set(0, b.h, -b.l / 2 - 0.4);
  g.add(roof);
  g.add(shadowBlob(b.w + 4, b.l + 4));
  g.position.set(b.x, ground(b.x, b.z), b.z);
  g.rotation.y = -b.heading * D;
  return g;
}

/** Marker post: white stake with a red top, 1.2 m. */
const POST_GEO = new THREE.CylinderGeometry(0.06, 0.07, 1, 6).translate(0, 0.5, 0);
const POST_TOP = new THREE.CylinderGeometry(0.065, 0.065, 0.2, 6).translate(0, 1.1, 0);
function buildPost() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(POST_GEO, MAT.post), new THREE.Mesh(POST_TOP, MAT.postTop));
  return g;
}

/**
 * @typedef {Object} Course
 * @property {THREE.Group} group
 * @property {Obstacle[]} obstacles
 * @property {Map<Obstacle, THREE.Object3D>} meshes  what to flatten when the tank rolls over a 'crush' obstacle
 */

/** @returns {Course} */
export function buildTrainingCourse() {
  const group = new THREE.Group();
  /** @type {Obstacle[]} */
  const obstacles = [];
  /** @type {Map<Obstacle, THREE.Object3D>} */
  const meshes = new Map();
  group.add(buildTrack(), buildHills());
  TRENCHES.forEach((t, i) => group.add(buildTrench(t, i + 1)));
  for (const h of HILLS) {
    const b = gradeBoard(maxGrade(h));
    b.position.set(TRACK.width / 2 + 2, 0, h.z + h.length / 2 + 4);
    group.add(b);
  }
  for (let z = TRACK.south - 5; z >= TRACK.north; z -= TRACK.postEvery) {
    for (const side of [-1, 1]) {
      const p = buildPost();
      p.position.set(side * (TRACK.width / 2 + 0.6), ground(side * (TRACK.width / 2 + 0.6), z), z);
      group.add(p);
      /** @type {Obstacle} */
      const o = {kind:'crush', name:'marker post', x:p.position.x, z, hw:0.1, hl:0.1, heading:0};
      obstacles.push(o);
      meshes.set(o, p);
    }
  }
  for (const h of HEDGEHOGS) {
    const m = buildHedgehog(h.turn);
    m.position.set(h.x, ground(h.x, h.z), h.z);
    group.add(m);
    // The girder ends spread about 1.06 m from the centre; the box covers the steel the tracks would meet.
    obstacles.push({kind:'trap', name:'tank trap', x:h.x, z:h.z, hw:0.9, hl:0.9, heading:h.turn});
  }
  for (const b of BUILDINGS) {
    group.add(buildBuilding(b));
    obstacles.push({kind:'solid', name:b.name, x:b.x, z:b.z, hw:b.w / 2, hl:b.l / 2, heading:b.heading});
  }
  return {group, obstacles, meshes};
}

/**
 * Knock a post flat, falling the way the tank was going.
 * @param {THREE.Object3D} m @param {number} heading tank heading, degrees @param {number} speed m/s (sign = direction)
 */
export function flatten(m, heading, speed) {
  m.rotation.set(0, -heading * D, 0, 'YXZ');
  m.rotation.x = (speed >= 0 ? -1 : 1) * 88 * D; // tips over away from the tank's motion
}

/** Put every flattened post back up. @param {Course} c */
export function resetCourse(c) {
  for (const [o, m] of c.meshes) { o.hit = false; m.rotation.set(0, 0, 0); }
}
