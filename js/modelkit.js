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

/**
 * Decal on a transparent plane. @param {number} w @param {number} h @param {number} px canvas width
 * @param {(g:CanvasRenderingContext2D, W:number, H:number) => void} draw
 */
export function decal(w, h, px, draw) {
  const c = document.createElement('canvas');
  c.width = px; c.height = Math.round(px * h / w);
  draw(/** @type {CanvasRenderingContext2D} */ (c.getContext('2d')), c.width, c.height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshLambertMaterial({map:tex, transparent:true, polygonOffset:true, polygonOffsetFactor:-2});
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

/** Balkenkreuz: black cross with white edges. @param {number} size */
export function crossDecal(size) {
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
export function numberDecal(text) {
  return decal(0.66, 0.3, 256, (g, W, H) => {
    g.font = `bold ${Math.round(H * 0.86)}px sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = H * 0.1; g.strokeStyle = '#e8e4d6'; g.fillStyle = '#8c1c16';
    g.strokeText(text, W / 2, H / 2 + H * 0.04);
    g.fillText(text, W / 2, H / 2 + H * 0.04);
  });
}

/**
 * Convex solid lofted through plan outlines at several heights (turret, cupola). Each ring is a list of [x, z]
 * points in order round the outline; every ring has the same count. Faces are wound outward from the centroid.
 * @param {{y:number, pts:[number, number][]}[]} rings bottom to top @returns {THREE.BufferGeometry}
 */
export function loft(rings) {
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
 * Track outline as a belt: straight runs on the outer tangents between the circles, arcs where it wraps them.
 * Circles go round the run anticlockwise in the side profile (forward along the ground, back along the top).
 * @param {{c:P2, r:number}[]} cs @param {number} grow distance outside the wheels (0 = inner face) @returns {P2[]}
 */
export function beltOutline(cs, grow) {
  const n = cs.length;
  // Outward normal angle of the tangent leaving circle i for circle i+1 (the belt runs anticlockwise, outside on its right).
  const leave = cs.map((a, i) => {
    const b = cs[(i + 1) % n], dx = b.c[0] - a.c[0], dy = b.c[1] - a.c[1];
    return Math.atan2(dy, dx) - Math.acos((a.r - b.r) / Math.hypot(dx, dy));
  });
  /** @type {P2[]} */
  const pts = [];
  for (let i = 0; i < n; i++) {
    const {c, r} = cs[i], R = r + grow;
    let a0 = leave[(i + n - 1) % n], a1 = leave[i];
    while (a1 < a0) a1 += Math.PI * 2;
    const steps = Math.max(1, Math.ceil((a1 - a0) / (Math.PI / 12)));
    for (let k = 0; k <= steps; k++) {
      const a = a0 + (a1 - a0) * k / steps;
      pts.push([c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R]);
    }
  }
  return pts;
}
