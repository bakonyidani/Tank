// Bow machine-gun range: builds the road, the pop-up soldiers and the scenery, and moves them.
// The rules (road shape, when and where targets rise, hits) are in popups.js.
import * as THREE from 'three';
import {groundDetail, rng} from './textures.js';
import {buildProp, shadowBlob} from './world.js';
import {planPopups, stepPopups, hitPopup, roadX, roadHeading, ROAD_END, POPUPS} from './popups.js';

const D = Math.PI / 180;
const ROAD_WIDTH = 6;
/** The figure's plate: 0.5 m across the shoulders, 1.75 m tall. */
const FIGURE = {w:0.5, h:1.75, thick:0.04};

const MAT = {
  figure:new THREE.MeshLambertMaterial({color:0x2c3230}),
  red:new THREE.MeshLambertMaterial({color:0xd8392b}), white:new THREE.MeshLambertMaterial({color:0xf0f0ea}),
  mound:new THREE.MeshLambertMaterial({color:0x7d6b4a})
};

/** Outline of a standing soldier in a helmet, cut from flat plate, feet at y = 0. */
function figureGeometry() {
  const s = new THREE.Shape();
  const half = [[0.13, 0], [0.15, 0.8], [0.2, 0.95], [0.25, 1.15], [0.25, 1.36], [0.19, 1.45], [0.07, 1.48], [0.08, 1.54], [0.15, 1.58], [0.14, 1.67], [0.08, 1.74]];
  s.moveTo(-half[0][0], 0);
  for (const [x, y] of half) s.lineTo(x, y);
  for (const [x, y] of [...half].reverse()) s.lineTo(-x, y);
  return new THREE.ExtrudeGeometry(s, {depth:FIGURE.thick, bevelEnabled:false}).translate(0, 0, -FIGURE.thick / 2);
}

/** The road: a strip that follows the bends, laid just over the field. */
function buildRoad() {
  const from = -30, to = ROAD_END + 260, step = 4, n = Math.ceil((to - from) / step);
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const u = from + i * step, h = roadHeading(u) * D, x = roadX(u);
    for (const side of [-1, 1]) {
      pos.push(x + side * Math.cos(h) * ROAD_WIDTH / 2, 0.02, -u + side * Math.sin(h) * ROAD_WIDTH / 2);
      uv.push(side * ROAD_WIDTH / 12, u / 6);
    }
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({color:0xa08a66, map:groundDetail(), polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2}));
}

/** A red and white pole either side of the road at the finish. */
function buildFinish() {
  const g = new THREE.Group(), geo = new THREE.CylinderGeometry(0.12, 0.12, 0.7, 8), h = roadHeading(ROAD_END) * D;
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(geo, i % 2 ? MAT.white : MAT.red);
    m.position.set(roadX(ROAD_END) + side * Math.cos(h) * 4, 0.35 + i * 0.7, -ROAD_END + side * Math.sin(h) * 4);
    g.add(m);
  }
  return g;
}

/** Trees, rocks and a few houses, behind the targets so nothing stands in the line of fire. */
function buildScenery() {
  const g = new THREE.Group(), r = rng(1943);
  for (let i = 0; i < 44; i++) {
    const u = -20 + r() * (ROAD_END + 300), side = r() < 0.5 ? -1 : 1, k = r();
    const kind = k < 0.75 ? 'tree' : k < 0.9 ? 'rock' : 'house';
    const p = buildProp({kind, bearing:r() * 360, dist:0, size:0.7 + r() * 0.5});
    p.position.set(roadX(u) + side * (32 + r() * 60), 0, -u);
    p.add(shadowBlob(kind === 'house' ? 12 : 5, kind === 'house' ? 12 : 5));
    g.add(p);
  }
  return g;
}

/**
 * @typedef {Object} BowRange
 * @property {THREE.Group} group
 * @property {import('./popups.js').Popup[]} popups
 * @property {import('./world.js').Target[]} targets  one per pop-up, same order
 * @property {THREE.Object3D[]} hinges                the figures, tipped back while down
 * @property {number} startHeading
 * @property {number} rounds   fired this run
 * @property {boolean} finished
 */

/** @returns {BowRange} */
export function buildBowRange() {
  const group = new THREE.Group();
  group.add(buildRoad(), buildScenery(), buildFinish());
  const geo = figureGeometry(), moundGeo = new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  /** @type {import('./world.js').Target[]} */
  const targets = [];
  /** @type {THREE.Object3D[]} */
  const hinges = [];
  for (let i = 0; i < POPUPS; i++) {
    const g = new THREE.Group(), hinge = new THREE.Group();
    hinge.add(new THREE.Mesh(geo, MAT.figure));
    // A low bank of earth in front hides the hinge.
    const mound = new THREE.Mesh(moundGeo, MAT.mound);
    mound.scale.set(0.8, 0.14, 0.35);
    mound.position.z = 0.35;
    g.add(hinge, mound);
    group.add(g);
    hinges.push(hinge);
    const w = FIGURE.w / 2;
    targets.push({kind:'soldier', dist:0, group:g, alive:true, inv:new THREE.Matrix4(),
      box:new THREE.Box3(new THREE.Vector3(-w, 0, -0.05), new THREE.Vector3(w, FIGURE.h, 0.05))});
  }
  /** @type {BowRange} */
  const b = {group, popups:[], targets, hinges, startHeading:roadHeading(0), rounds:0, finished:false};
  resetBowRange(b);
  return b;
}

/** Tip each figure to match its state; one lying flat is out of sight. @param {BowRange} b */
function pose(b) {
  for (let i = 0; i < b.popups.length; i++) {
    const r = b.popups[i].raise;
    b.hinges[i].visible = r > 0;
    b.hinges[i].rotation.x = -(1 - r) * Math.PI / 2;
  }
}

/** A new run: fresh random targets, nothing fired yet. @param {BowRange} b */
export function resetBowRange(b) {
  b.popups = planPopups();
  b.rounds = 0;
  b.finished = false;
  b.popups.forEach((p, i) => {
    const g = b.targets[i].group;
    g.position.set(p.x, 0, p.z);
    g.rotation.y = Math.atan2(roadX(p.popAt) - p.x, -p.popAt - p.z); // faces the tank as it rises
    g.updateWorldMatrix(true, false);
    b.targets[i].inv.copy(g.matrixWorld).invert();
  });
  pose(b);
}

/**
 * Work the targets as the tank comes up the road. Returns true when which targets stand has changed.
 * @param {BowRange} b @param {number} u how far north the tank is, m @param {number} dt
 */
export function updateBowRange(b, u, dt) {
  const changed = stepPopups(b.popups, u, dt);
  pose(b);
  return changed;
}

/** A bullet struck this target. False if it was already falling. @param {BowRange} b @param {import('./world.js').Target} t */
export function strikeBowTarget(b, t) {
  const i = b.targets.indexOf(t);
  return i >= 0 && hitPopup(b.popups[i]);
}
