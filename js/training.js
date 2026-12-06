// Driver training course, first cut: a straight dirt track running north from the start, marked with
// posts both sides, a few buildings beside it and a barn across the far end to stop at (or crash into).
// Czech hedgehogs (steel anti-tank obstacles) stand on and around the track: steer round them.
// Builds the Three.js meshes and the matching collision boxes (see collide.js).
import * as THREE from 'three';
import {grime, groundDetail} from './textures.js';
import {shadowBlob} from './world.js';

/** @typedef {import('./collide.js').Obstacle} Obstacle */

/** Where the tank starts: on the track's south end, facing up it (north). */
export const TRAINING_START = {x:0, z:0, heading:0};

/** Track: a straight 10 m wide strip from just behind the start to 420 m north. */
const TRACK = {width:10, south:15, north:-420, postEvery:20};

/**
 * Buildings beside the track and the barn across its end. w across, l along the building's own heading.
 * @type {{x:number, z:number, w:number, l:number, h:number, heading:number, name:string}[]}
 */
const BUILDINGS = [
  {x:-16, z:-90, w:8, l:8, h:5, heading:0, name:'house'},
  {x:19, z:-170, w:10, l:16, h:6, heading:0, name:'barn'},
  {x:-15, z:-250, w:8, l:9, h:5, heading:20, name:'house'},
  {x:13, z:-320, w:7, l:7, h:4.5, heading:-10, name:'house'},
  {x:0, z:-445, w:10, l:26, h:7, heading:90, name:'barn'}
];

/**
 * Czech hedgehogs: three steel girders crossed at the middle, about 1.5 m tall and 2 m across.
 * On the track they alternate sides so there is always a lane round them; a few more lie off the track.
 * x, z in metres, turn in degrees.
 * @type {{x:number, z:number, turn:number}[]}
 */
const HEDGEHOGS = [
  {x:-2.5, z:-45, turn:10}, {x:2.5, z:-80, turn:40}, {x:-1.5, z:-115, turn:75},
  {x:3, z:-150, turn:20}, {x:-3, z:-185, turn:55}, {x:0.5, z:-220, turn:5},
  {x:-2.5, z:-260, turn:35}, {x:2, z:-295, turn:65}, {x:-1, z:-335, turn:15},
  {x:2.5, z:-370, turn:50},
  {x:-11, z:-30, turn:25}, {x:12, z:-60, turn:70}, {x:-9, z:-200, turn:45}, {x:10, z:-240, turn:5}, {x:-10, z:-390, turn:30}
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

/** Dirt track: same grain as the field, worn brown, drawn just above the ground. */
function buildTrack() {
  const len = TRACK.south - TRACK.north;
  const tex = groundDetail();
  tex.repeat.set(TRACK.width / 6, len / 6);
  const mat = new THREE.MeshLambertMaterial({color:0x8b7353, map:tex, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2});
  const m = new THREE.Mesh(new THREE.PlaneGeometry(TRACK.width, len).rotateX(-Math.PI / 2), mat);
  m.position.set(0, 0.01, (TRACK.south + TRACK.north) / 2);
  return m;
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
  g.position.set(b.x, 0, b.z);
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
  group.add(buildTrack());
  for (let z = TRACK.south - 5; z >= TRACK.north; z -= TRACK.postEvery) {
    for (const side of [-1, 1]) {
      const p = buildPost();
      p.position.set(side * (TRACK.width / 2 + 0.6), 0, z);
      group.add(p);
      /** @type {Obstacle} */
      const o = {kind:'crush', name:'marker post', x:p.position.x, z, hw:0.1, hl:0.1, heading:0};
      obstacles.push(o);
      meshes.set(o, p);
    }
  }
  for (const h of HEDGEHOGS) {
    const m = buildHedgehog(h.turn);
    m.position.set(h.x, 0, h.z);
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
