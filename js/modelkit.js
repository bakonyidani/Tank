// Shared building blocks for the low-poly vehicle models (sherman.js, panzer4.js).
// Units are metres. A vehicle faces -Z, right is +X, up is +Y. Plain functions only.
import * as THREE from 'three';

/** @typedef {[number, number]} P2 side-profile point: [forward metres, height metres] */

/**
 * Extrude a side profile across the vehicle's width. Profile x is "forward", which ends up as -Z.
 * @param {P2[]} pts @param {number} width @param {THREE.Material} m @param {P2[]} [hole]
 */
export function profileSlab(pts, width, m, hole) {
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
export function add(parent, geo, m, x, y, z) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** A wheel whose axle runs along X. @param {number} r @param {number} w @param {number} [sides] */
export function wheelGeo(r, w, sides = 14) {
  const g = new THREE.CylinderGeometry(r, r, w, sides);
  g.rotateZ(Math.PI / 2);
  return g;
}

/**
 * Named eye point / muzzle. It looks down its local -Z, like a camera.
 * @param {THREE.Object3D} parent @param {string} name @param {number} x @param {number} y @param {number} z
 * @param {number} yaw radians, + turns left @param {number} color @param {Record<string, THREE.Object3D>} mounts @param {THREE.Group} markers
 */
export function mount(parent, name, x, y, z, yaw, color, mounts, markers) {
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

/** Keep marker cones on their mounts. Call after moving the tank, before rendering. @param {{root:THREE.Object3D, markers:THREE.Group}} rig */
export function syncMarkers(rig) {
  if (!rig.markers.visible) return;
  rig.root.updateMatrixWorld(true);
  for (const m of rig.markers.children) {
    const t = /** @type {THREE.Object3D} */ (m.userData.target);
    t.getWorldPosition(m.position);
    t.getWorldQuaternion(m.quaternion);
  }
}
