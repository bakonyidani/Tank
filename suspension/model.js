// Three.js model of the wheel station. Every part is built from closed solids,
// so a clipping plane plus flat-coloured back faces gives clean section cuts.
// Axes: +X vehicle forward, +Y up, +Z outboard. Origin of the hull frame = arm pivot.
import * as THREE from 'three';
import { SHOCK, BUMP, road, shockLength } from './sim.js';

const V2 = THREE.Vector2, TAU = Math.PI * 2;
/** Offset (tank units) of each part when the station is pulled apart. */
const EXPLODE = {
  anchor: [0, 0, 0.3], anchorBolt: [0, 0, 0.5], anchorWasher: [0, 0, -0.12], anchorNut: [0, 0, -0.2], anchorPin: [0, 0, -0.28], bushIn: [0, 0, 0.27], spacer: [0, 0, 0.29], bushOut: [0, 0, 0.31], snapRing: [0, 0, 0.35], armSeal: [0, 0, 0.4], arm: [0, 0, 0.72], retainer: [0, 0, -0.2], retScrew: [0, 0, -0.32],
  bar: [0, 0.42, 0], plug: [0, 0, 0.95], bump: [0, -0.1, 0.1], bumpWasher: [0, 0.07, 0], bumpNut: [0, 0.12, 0], bumpPin: [0, 0.17, 0], bracket: [0, 0.1, 0.12], brWasher: [0, 0.1, 0.2], brScrew: [0, 0.1, 0.26],
  inSeal: [0, 0.1, 0.34], tubes: [0, 0.1, 0.38], shock: [0, 0.1, 0.5], outSeal: [0, 0.1, 0.6], shWasher: [0, 0.1, 0.64], shNut: [0, 0.1, 0.68], shPin: [0, 0.1, 0.74],
  hubSeal: [0, 0, 0.8], brgIn: [0, 0, 0.9], sleeve: [0, 0, 1.0], wheel: [0, 0, 1.22], brgOut: [0, 0, 1.5], washer: [0, 0, 1.6], nut: [0, 0, 1.68], cap: [0, 0, 1.8], capScrew: [0, 0, 1.95],
};

/** Closed (r, z) outline spun about Z, with crisp edges and round-smooth shading. */
function spin(profile, seg = 48) {
  let area = 0;
  profile.forEach(([r, z], i) => { const [r2, z2] = profile[(i + 1) % profile.length]; area += r * z2 - r2 * z; });
  const pts = area > 0 ? profile : profile.slice().reverse();
  const pos = [], nor = [], idx = [];
  pts.forEach(([r, z], i) => {
    const [r2, z2] = pts[(i + 1) % pts.length], len = Math.hypot(r2 - r, z2 - z);
    if (len < 1e-9 || (r === 0 && r2 === 0)) return;
    const nr = (z2 - z) / len, nz = -(r2 - r) / len, base = pos.length / 3;
    for (let k = 0; k <= seg; k++) {
      const a = k / seg * TAU, c = Math.cos(a), s = Math.sin(a);
      pos.push(r * c, r * s, z, r2 * c, r2 * s, z2); nor.push(nr * c, nr * s, nz, nr * c, nr * s, nz);
      if (k < seg) { const b = base + k * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}
const tube = (ri, ro, z0, z1) => [[ri, z0], [ro, z0], [ro, z1], [ri, z1]];

/** Extrude a 2D shape from z0 to z1. */
function slab(shape, z0, z1, bevel = 0) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0 - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 32 });
  g.translate(0, 0, z0 + bevel); return g;
}
/** Slab turned flat, so its thickness runs along Y. */
const flat = (shape, y0, y1, x, z) => { const g = slab(shape, y0, y1); g.rotateX(-Math.PI / 2); g.translate(x, 0, z); return g; };
/** Disc with a centre hole and a ring of six bolt holes. */
function flange(ri, ro, at, hole) {
  const s = new THREE.Shape(); s.absarc(0, 0, ro, 0, TAU, false);
  if (ri) s.holes.push(circlePath(0, 0, ri));
  for (let i = 0; i < 6; i++) s.holes.push(circlePath(at * Math.cos(i * TAU / 6), at * Math.sin(i * TAU / 6), hole));
  return s;
}
/** Move a piece to place i of a ring of six. */
const ring = (g, i, r) => { g.translate(r * Math.cos(i * TAU / 6), r * Math.sin(i * TAU / 6), 0); return g; };
const circlePath = (x, y, r) => { const p = new THREE.Path(); p.absarc(x, y, r, 0, TAU, true); return p; };
function teeth(n, r0, r1) {
  const s = new THREE.Shape();
  for (let i = 0; i < n * 4; i++) {
    const a = (i + 0.5) / (n * 4) * TAU, r = i % 4 < 2 ? r1 : r0;
    i ? s.lineTo(r * Math.cos(a), r * Math.sin(a)) : s.moveTo(r * Math.cos(a), r * Math.sin(a));
  }
  s.closePath(); return s;
}
const hex = r => { const s = new THREE.Shape(); for (let i = 0; i < 6; i++) s[i ? 'lineTo' : 'moveTo'](r * Math.cos(i * TAU / 6), r * Math.sin(i * TAU / 6)); s.closePath(); return s; };

/** Castle nut standing on z = 0: hex base, then six teeth with slots for a split pin. */
function castleNut(bore) {
  const base = hex(0.014); base.holes.push(circlePath(0, 0, bore));
  const out = [slab(base, 0, 0.008)], half = TAU / 12 - 0.21;
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) * TAU / 6, s = new THREE.Shape();
    s.absarc(0, 0, 0.0121, a - half, a + half, false); s.absarc(0, 0, bore, a + half, a - half, true); s.closePath();
    out.push(slab(s, 0.008, 0.0155));
  }
  return out;
}
const PIN_Z = 0.0125; // height of the pin above the nut's seat
/** Split pin along X through the axis of a castle nut, eye on the +X side. Straight before fitting, bent open after. */
function splitPin(bent) {
  const tubeAlong = pts => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, PIN_Z)), false, 'catmullrom', 0.1), 40, 0.0009, 8);
  return [-1, 1].map(s => tubeAlong([[0.0225, 0], [0.021, s * 0.003], [0.018, s * 0.003], [0.0145, s * 0.0009], [-0.0135, s * 0.0009], ...(bent ? [[-0.0155, s * 0.003], [-0.0165, s * 0.009]] : [[-0.018, s * 0.0009], [-0.0225, s * 0.0009]])]));
}
/** Dark cross hole for the pin, showing on both sides of a bolt of radius r. */
const crossHole = r => { const g = new THREE.CylinderGeometry(0.0021, 0.0021, 2 * r + 0.0003, 12); g.rotateZ(Math.PI / 2); g.translate(0, 0, PIN_Z); return g; };

/** Screw positions on the shock's hull bracket. */
const CORNER = [[0.046, 0.046], [-0.046, 0.046], [-0.046, -0.046], [0.046, -0.046]];

/** Outline round two circles: the arm. */
function link(x1, r1, x2, r2) {
  const s = new THREE.Shape(), d = x2 - x1, k = Math.acos((r1 - r2) / Math.abs(d));
  // x2 lies towards -X.
  s.absarc(x1, 0, r1, Math.PI - k, -(Math.PI - k), true);
  s.absarc(x2, 0, r2, Math.PI + k, Math.PI - k, true);
  s.closePath(); return s;
}

/** @param {THREE.Scene} scene @param {ReturnType<import('./sim.js').makeSetup>} c */
export function buildRig(scene, c) {
  const s = c.s, A = c.a / s, LB = c.L / s, D = c.d / s; // geometry in tank units, then scaled
  const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0), noCut = [], cutList = [cut];
  /** @type {THREE.Material[]} */ const mats = [], clipMats = [];
  const mat = (color, o = {}, flat = undefined) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.35, ...o }); mats.push(m);
    m.userData.cutColor = flat ?? new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.28).getHex(); return m;
  };
  const root = new THREE.Group(); root.scale.setScalar(s); scene.add(root);
  const hullF = new THREE.Group(), armF = new THREE.Group(), wheelF = new THREE.Group();
  root.add(hullF); hullF.add(armF); armF.add(wheelF); wheelF.position.x = -A;

  /** Groups carry userData.slot, the piece they belong to. @type {Record<string, {groups: THREE.Group[], meshes: THREE.Mesh[]}>} */
  const parts = {};
  /** Add a solid to a part. `clip` = sliced in section view, `slot` = which of several equal pieces. */
  function put(id, frame, geo, material, clip = true, slot = 0) {
    const p = parts[id] ??= { groups: [], meshes: [] };
    let gr = p.groups.find(x => x.parent === frame && x.userData.slot === slot);
    if (!gr) { gr = new THREE.Group(); gr.userData.slot = slot; frame.add(gr); p.groups.push(gr); }
    if (clip && material !== primerGhost) {
      // Sliced and whole parts must not share a material, so sliced ones use a twin.
      if (!material.userData.twin) { const tw = material.clone(); tw.userData = { cutColor: material.userData.cutColor }; mats.push(tw); material.userData.twin = tw; }
      material = material.userData.twin;
    }
    const m = new THREE.Mesh(geo, material); m.userData.part = id; m.castShadow = m.receiveShadow = true; gr.add(m); p.meshes.push(m);
    if (clip) {
      const back = new THREE.MeshBasicMaterial({ color: material.userData.cutColor, side: THREE.BackSide, clippingPlanes: cutList });
      const b = new THREE.Mesh(geo, back); b.userData.part = id; b.visible = false; m.add(b); m.userData.cap = b; mats.push(back);
      if (!material.userData.clip) { material.userData.clip = true; clipMats.push(material); }
    }
    return m;
  }

  const primer = mat('#8c4030', { roughness: 0.8, metalness: 0.05 }), primerGhost = mat('#8c4030', { roughness: 0.8, metalness: 0.05 });
  const cast = mat('#6d7470', { roughness: 0.62 }), steel = mat('#b9bdbd', { roughness: 0.3, metalness: 0.6 }), dark = mat('#4b4f50', { roughness: 0.5 });
  const bronze = mat('#c58a3c', { roughness: 0.4, metalness: 0.5 }), rubber = mat('#2c2c2b', { roughness: 0.95, metalness: 0 }, 0x55534f);
  const sealM = mat('#a3352a', { roughness: 0.8, metalness: 0 }), tubeM = mat('#4f93a8', { roughness: 0.4 }), wheelM = mat('#5d6b4c', { roughness: 0.75, metalness: 0.1 });
  const hole = mat('#1c1b1a', { roughness: 1, metalness: 0 });
  const shockM = mat('#d9d6cc', { roughness: 0.45, metalness: 0.2 }), capM = mat('#8c4030', { roughness: 0.6 });

  // Hull: near side plate with the housing, belly plate, far side plate.
  const yHi = A * SHOCK.uy + 0.1, plate = new THREE.Shape();
  plate.moveTo(-0.62, -0.17); plate.lineTo(0.4, -0.17); plate.lineTo(0.4, 0.2); plate.lineTo(0.12, yHi); plate.lineTo(-0.44, yHi); plate.lineTo(-0.62, 0.3); plate.closePath();
  plate.holes.push(circlePath(0, 0, 0.0855));
  for (let i = 0; i < 4; i++) plate.holes.push(circlePath(A * SHOCK.ux + CORNER[i][0], A * SHOCK.uy + CORNER[i][1], 0.0072));
  put('hull', hullF, slab(plate, -0.03, 0), primerGhost);
  put('hull', hullF, spin([[0.0558, -0.22], [0.085, -0.22], [0.085, 0.02], [0.0655, 0.02], [0.0655, 0], [0.0685, 0], [0.0685, -0.0036], [0.0655, -0.0036], [0.0655, -0.2105], [0.0558, -0.2105]]), primer);
  const belly = new THREE.BoxGeometry(1.02, 0.025, LB + 0.09); belly.translate(-0.11, -0.158, -0.03 - (LB + 0.09) / 2);
  put('hull', hullF, belly, primer, false);
  const far = new THREE.Shape(); far.moveTo(-0.62, -0.17); far.lineTo(0.4, -0.17); far.lineTo(0.4, 0.2); far.lineTo(-0.62, 0.2); far.closePath(); 
  for (let i = 0; i < 6; i++) far.holes.push(circlePath(0.09 * Math.cos(i * TAU / 6), 0.09 * Math.sin(i * TAU / 6), 0.0088));
  put('hull', hullF, slab(far, -LB - 0.15, -LB - 0.12), primer, false);

  // Anchor: flanged socket on the inside of the far plate, with its bolts, washers and nuts.
  put('anchor', hullF, slab(flange(0.0395, 0.115, 0.09, 0.0088), -LB - 0.12, -LB - 0.1), cast, false);
  put('anchor', hullF, spin(tube(0.0395, 0.062, -LB - 0.1, -LB - 0.01)), cast, false);
  for (let i = 0; i < 6; i++) {
    put('anchorBolt', hullF, ring(slab(hex(0.014), -LB - 0.0998, -LB - 0.087), i, 0.09), steel, false, i);
    put('anchorBolt', hullF, ring(spin([[0, -LB - 0.175], [0.008, -LB - 0.175], [0.008, -LB - 0.1], [0, -LB - 0.1]], 20), i, 0.09), steel, false, i);
    put('anchorWasher', hullF, ring(spin(tube(0.0085, 0.0165, -LB - 0.1535, -LB - 0.1501), 28), i, 0.09), bronze, false, i);
    const out = g => { g.rotateY(Math.PI); g.rotateZ(i * TAU / 6 + Math.PI); g.translate(0, 0, -LB - 0.1537); return ring(g, i, 0.09); };
    put('anchorBolt', hullF, out(crossHole(0.008)), hole, false, i);
    for (const g of castleNut(0.0081)) put('anchorNut', hullF, out(g), dark, false, i);
    for (const bent of [false, true]) for (const g of splitPin(bent)) put('anchorPin', hullF, out(g), steel, false, i).userData.bent = bent;
  }

  put('bushIn', hullF, spin(tube(0.053, 0.065, -0.21, -0.145)), bronze);
  put('bushOut', hullF, spin(tube(0.053, 0.065, -0.065, -0.0038)), bronze);
  put('spacer', hullF, spin(tube(0.056, 0.0645, -0.143, -0.067)), tubeM);
  // Snap ring: an open spring ring with two eyes for the pliers, sitting in a groove.
  const sr = new THREE.Shape(), gap = 0.2; sr.absarc(0, 0, 0.0675, gap, TAU - gap, false); sr.absarc(0, 0, 0.0595, TAU - gap, gap, true); sr.closePath();
  put('snapRing', hullF, slab(sr, -0.0034, -0.0004), steel);
  for (const e of [-1, 1]) { const s = new THREE.Shape(), x = 0.0595 * Math.cos(gap), y = e * 0.0595 * Math.sin(gap); s.absarc(x, y, 0.0045, 0, TAU, false); s.holes.push(circlePath(x, y, 0.0017)); put('snapRing', hullF, slab(s, -0.0033, -0.0005), steel); }
  put('armSeal', hullF, spin([[0.053, 0.004], [0.065, 0], [0.065, 0.018], [0.058, 0.018], [0.057, 0.008], [0.053, 0.012]]), sealM);

  // Swing arm: pivot tube, web, spindle.
  put('arm', armF, spin(tube(0.0395, 0.0525, -0.2, 0.05)), cast);
  put('arm', armF, slab(flange(0.0395, 0.0525, 0.046, 0.0042), -0.222, -0.2), cast);
  const web = link(0, 0.088, -A, 0.066); web.holes.push(circlePath(0, 0, 0.0395));
  put('arm', armF, slab(web, 0.05, 0.112, 0.006), cast);
  put('arm', wheelF, spin([[0, 0.112], [0.05, 0.112], [0.05, 0.2], [0.0375, 0.2], [0.0375, 0.345], [0.03, 0.345], [0.03, 0.385], [0, 0.385]]), cast);
  put('retainer', armF, slab(flange(0.0395, 0.08, 0.046, 0.0045), -0.23, -0.2222), bronze);
  for (let i = 0; i < 6; i++) {
    put('retScrew', armF, ring(slab(hex(0.0068), -0.2362, -0.2302), i, 0.046), dark, true, i);
    put('retScrew', armF, ring(spin([[0, -0.2302], [0.004, -0.2302], [0.004, -0.204], [0, -0.204]], 16), i, 0.046), steel, true, i);
  }

  // Torsion bar. The vertex shader twists it, painted lines show the twist, red shows the stress.
  const seg = 90, bg = new THREE.CylinderGeometry(D / 2, D / 2, LB, 40, seg, false); bg.rotateX(Math.PI / 2); bg.translate(0, 0, -LB / 2);
  const barU = { uTwist: { value: 0 }, uTurn: { value: 0 }, uHot: { value: 0 }, uLen: { value: LB } };
  const barM = mat('#c9cccb', { roughness: 0.35, metalness: 0.4 });
  barM.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, barU);
    sh.vertexShader = 'uniform float uTwist,uTurn,uLen;varying float vA;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', 'float an=uTurn+uTwist*clamp(1.+position.z/uLen,0.,1.);mat2 rt=mat2(cos(an),sin(an),-sin(an),cos(an));vA=atan(position.y,position.x);\n#include <beginnormal_vertex>\nobjectNormal.xy=rt*objectNormal.xy;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xy=rt*transformed.xy;');
    sh.fragmentShader = 'uniform float uHot;varying float vA;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.05,.02),uHot);float st=abs(fract(vA/6.28318*4.)-.5);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.62,0.),smoothstep(.36,.38,st));');
  };
  put('bar', hullF, bg, barM, false);
  const headNear = put('bar', hullF, slab(teeth(32, 0.0355, 0.039), 0, 0.088), steel, false);
  const headFar = put('bar', hullF, slab(teeth(32, 0.0355, 0.039), -LB - 0.1, -LB), steel, false);

  put('plug', armF, spin([[0, 0.092], [0.0385, 0.092], [0.0385, 0.113], [0.05, 0.113], [0.05, 0.122], [0, 0.122]]), steel);
  put('plug', armF, slab(hex(0.02), 0.1225, 0.136), dark);

  // Bump stop: a steel bracket on the hull, and the rubber that is the part.
  const stopF = new THREE.Group(); stopF.rotation.z = BUMP; hullF.add(stopF);
  const sx = -A * 0.42, hw = 0.079;
  const BZ = 0.06; // centre of the rubber: over the arm, inboard of the shock
  const bs = new THREE.Shape(); bs.moveTo(-0.065, -0.05); bs.lineTo(0.065, -0.05); bs.lineTo(0.065, 0.05); bs.lineTo(-0.065, 0.05); bs.closePath(); bs.holes.push(circlePath(0, -0.01, 0.0078));
  put('hull', stopF, flat(bs, hw + 0.069, hw + 0.085, sx, 0.05), primer);
  for (const dx of [-0.052, 0.052]) { const rib = new THREE.BoxGeometry(0.014, 0.07, 0.09); rib.translate(sx + dx, hw + 0.12, 0.045); put('hull', stopF, rib, primer); }
  const rg = new THREE.CylinderGeometry(0.04, 0.028, 0.066, 28); rg.translate(sx, hw + 0.035, BZ); put('bump', stopF, rg, rubber);
  const disc = r => { const s = new THREE.Shape(); s.absarc(0, 0, r, 0, TAU, false); return s; };
  put('bump', stopF, flat(disc(0.007), hw + 0.06, hw + 0.109, sx, BZ), steel);
  const ws = disc(0.0165); ws.holes.push(circlePath(0, 0, 0.0075)); put('bumpWasher', stopF, flat(ws, hw + 0.0852, hw + 0.0885, sx, BZ), bronze);
  const upright = g => { g.rotateZ(-Math.PI / 2); g.rotateX(-Math.PI / 2); g.translate(sx, hw + 0.0887, BZ); return g; };
  put('bump', stopF, upright(crossHole(0.007)), hole);
  for (const g of castleNut(0.0072)) put('bumpNut', stopF, upright(g), dark);
  for (const bent of [false, true]) for (const g of splitPin(bent)) put('bumpPin', stopF, upright(g), steel).userData.bent = bent;

  // Shock mounts and the shock, drawn along its own Y axis.
  const zS = 0.158, ux = A * SHOCK.ux, uy = A * SHOCK.uy, lx = -A * SHOCK.arm;
  // Pin that carries an eye: shoulder, plain part for the crush tube, thread with a cross hole.
  const NK = 1.35, stub = [[0.013, 0.13], [0.013, 0.1868], [0.0108, 0.1868], [0.0108, 0.2145], [0, 0.2145]];
  const foot = new THREE.Shape(); foot.moveTo(-0.064, -0.064); foot.lineTo(0.064, -0.064); foot.lineTo(0.064, 0.064); foot.lineTo(-0.064, 0.064); foot.closePath();
  for (const [x, y] of CORNER) foot.holes.push(circlePath(x, y, 0.0076));
  const up = g => { g.translate(ux, uy, 0); return g; }, low = g => { g.translate(lx, 0, 0); return g; };
  put('bracket', hullF, up(slab(foot, 0, 0.014)), cast);
  put('bracket', hullF, up(spin([[0, 0.014], [0.046, 0.014], [0.03, 0.05], [0.026, 0.12], [0.026, 0.13], ...stub])), cast);
  put('arm', armF, low(spin([[0, 0.112], [0.036, 0.112], [0.026, 0.122], [0.026, 0.13], ...stub])), cast);
  CORNER.forEach(([x, y], i) => {
    const to = g => { g.translate(x, y, 0); return up(g); };
    const lw = new THREE.Shape(); lw.absarc(0, 0, 0.0122, 0.12, TAU - 0.12, false); lw.absarc(0, 0, 0.0074, TAU - 0.12, 0.12, true); lw.closePath();
    put('brWasher', hullF, to(slab(lw, 0.0141, 0.0171)), bronze, true, i);
    put('brScrew', hullF, to(slab(hex(0.0118), 0.0173, 0.0255)), dark, true, i);
    put('brScrew', hullF, to(spin([[0, -0.022], [0.007, -0.022], [0.007, 0.0173], [0, 0.0173]], 20)), dark, true, i);
  });
  [[up, hullF], [low, armF]].forEach(([to, frame], i) => {
    const onNut = g => { g.scale(NK, NK, NK); g.translate(0, 0, 0.1907); return to(g); };
    put('inSeal', frame, to(spin(tube(0.0192, 0.034, 0.1301, 0.1337))), sealM, true, i);
    put('tubes', frame, to(spin(tube(0.0132, 0.019, 0.1301, 0.1869))), tubeM, true, i);
    put('outSeal', frame, to(spin(tube(0.0192, 0.034, 0.1833, 0.1868))), sealM, true, i);
    put('shWasher', frame, to(spin(tube(0.0111, 0.033, 0.187, 0.1905))), bronze, true, i);
    for (const g of castleNut(0.0109 / NK)) put('shNut', frame, onNut(g), dark, true, i);
    for (const bent of [false, true]) for (const g of splitPin(bent)) put('shPin', frame, onNut(g), steel, true, i).userData.bent = bent;
    put(i ? 'arm' : 'bracket', frame, onNut(crossHole(0.008)), hole);
  });
  const shUp = new THREE.Group(), shLo = new THREE.Group(); hullF.add(shUp, shLo);
  shUp.position.set(ux, uy, 0); shLo.position.set(lx, 0, 0);
  const minLen = shockLength(A, BUMP - 0.18);
  for (const f of [shUp, shLo]) {
    put('shock', f, spin(tube(0.0195, 0.03, 0.134, 0.183)), rubber);
    put('shock', f, spin(tube(0.0305, 0.036, 0.138, 0.179)), dark);
  }
  const body = new THREE.CylinderGeometry(0.038, 0.038, minLen - 0.077, 32); body.translate(0, -0.035 - (minLen - 0.077) / 2, zS); put('shock', shUp, body, shockM);
  const gland = new THREE.CylinderGeometry(0.0405, 0.0405, 0.022, 32); gland.translate(0, -0.035 - (minLen - 0.077) + 0.011, zS); put('shock', shUp, gland, dark);
  const rod = new THREE.CylinderGeometry(0.013, 0.013, minLen - 0.075, 20); rod.translate(0, 0.033 + (minLen - 0.075) / 2, zS); put('shock', shLo, rod, steel);

  // Hub, from inboard to outboard.
  const roll = new THREE.Group(); wheelF.add(roll);
  put('hubSeal', wheelF, spin([[0.0505, 0.182], [0.0695, 0.178], [0.0695, 0.196], [0.062, 0.196], [0.06, 0.186], [0.0505, 0.19]]), sealM);
  for (const [id, z0, z1, ri, ro, dir] of /** @type {const} */ ([['brgIn', 0.201, 0.236, 0.038, 0.07, 1], ['brgOut', 0.314, 0.344, 0.038, 0.07, -1]])) {
    const w = z1 - z0, hi = dir > 0 ? 0.0525 : 0.0465, lo = dir > 0 ? 0.0465 : 0.0525;
    put(id, wheelF, spin([[ri, z0], [hi, z0], [lo, z1], [ri, z1]]), steel);
    put(id, roll, spin([[hi + 0.011, z0 + 0.003], [ro, z0 + 0.003], [ro, z1 - 0.003], [lo + 0.011, z1 - 0.003]]), dark);
    for (let i = 0; i < 16; i++) {
      const r = new THREE.CylinderGeometry(0.0052, 0.0052, w * 0.78, 10); r.rotateX(Math.PI / 2); r.rotateY(Math.atan2(lo - hi, w));
      r.translate((hi + lo) / 2 + 0.0055, 0, (z0 + z1) / 2); r.rotateZ(i / 16 * TAU); put(id, roll, r, steel);
    }
  }
  put('sleeve', wheelF, spin([[0.0385, 0.237], [0.044, 0.237], [0.044, 0.26], [0.05, 0.268], [0.05, 0.282], [0.044, 0.29], [0.044, 0.313], [0.0385, 0.313]]), tubeM);
  const Rw = c.R / s, wr = r => r <= 0.09 ? r : 0.09 + (r - 0.09) * (Rw - 0.09) / 0.24;
  const shape = pts => pts.map(([r, z]) => [wr(r), z]);
  put('wheel', roll, spin(shape([[0.0705, 0.176], [0.086, 0.176], [0.088, 0.29], [0.19, 0.29], [0.25, 0.212], [0.275, 0.212], [0.275, 0.3], [0.255, 0.3], [0.215, 0.318], [0.215, 0.322], [0.255, 0.34], [0.275, 0.34], [0.275, 0.428], [0.25, 0.428], [0.19, 0.35], [0.088, 0.35], [0.0705, 0.35], [0.0705, 0.313], [0.06, 0.313], [0.06, 0.237], [0.0705, 0.237]]), 72), wheelM);
  for (const [z0, z1] of [[0.21, 0.302], [0.338, 0.43]]) put('wheel', roll, spin(shape([[0.2752, z0], [0.322, z0], [0.33, z0 + 0.01], [0.33, z1 - 0.01], [0.322, z1], [0.2752, z1]]), 72), rubber);
  for (let i = 0; i < 10; i++) { const b = slab(hex(0.011), 0.3502, 0.364), a = i / 10 * TAU; b.translate(wr(0.13) * Math.cos(a), wr(0.13) * Math.sin(a), 0); put('wheel', roll, b, steel, false); }
  put('washer', wheelF, spin(tube(0.0305, 0.056, 0.3455, 0.35)), bronze);
  const nutS = hex(0.05); nutS.holes.push(circlePath(0, 0, 0.0303)); put('nut', wheelF, slab(nutS, 0.3505, 0.376), steel);
  put('cap', roll, slab(flange(0.06, 0.0875, 0.0785, 0.0037), 0.3505, 0.3595), capM);
  put('cap', roll, spin([[0.06, 0.3596], [0.067, 0.3596], [0.063, 0.392], [0.045, 0.402], [0, 0.404], [0, 0.398], [0.043, 0.396], [0.057, 0.388]]), capM);
  for (let i = 0; i < 6; i++) {
    put('wheel', roll, ring(slab(disc(0.0036), 0.3501, 0.3503), i, 0.0785), dark, false); // tapped hole
    put('capScrew', roll, ring(slab(hex(0.0066), 0.3597, 0.365), i, 0.0785), steel, true, i);
    put('capScrew', roll, ring(slab(disc(0.0033), 0.3505, 0.3597), i, 0.0785), steel, true, i);
  }

  // Test rig: moving road.
  const nR = 150, x0 = -1.5, x1 = 1.1, roadG = new THREE.BufferGeometry(), rp = new Float32Array((nR + 1) * 4 * 3), rc = new Float32Array((nR + 1) * 4 * 3), ri = [];
  for (let i = 0; i < nR; i++) { const b = i * 4; ri.push(b, b + 1, b + 4, b + 1, b + 5, b + 4, b + 2, b + 6, b + 3, b + 3, b + 6, b + 7); }
  roadG.setIndex(ri); roadG.setAttribute('position', new THREE.BufferAttribute(rp, 3)); roadG.setAttribute('color', new THREE.BufferAttribute(rc, 3));
  const roadMesh = new THREE.Mesh(roadG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, flatShading: true })); roadMesh.receiveShadow = true; roadMesh.frustumCulled = false; root.add(roadMesh);

  const rig = { root, hullF, armF, wheelF, roll, parts, stopF, barU, headNear, headFar, shUp, shLo, roadG, nR, x0, x1, cut, A, LB, s, clipMats, primerGhost, roadMesh, uy, ux, lx, cutList, noCut, mats, /** @type {THREE.Mesh[]} */ targets: [] };
  for (const [id, p] of Object.entries(parts)) for (const gr of p.groups) gr.userData.id = id;
  return rig;
}

/** @typedef {ReturnType<typeof buildRig>} Rig */

/** Free all GPU memory of a rig. @param {Rig} rig */
export function dropRig(rig) {
  rig.root.removeFromParent();
  rig.root.traverse(o => { if (/** @type {any} */ (o).geometry) /** @type {any} */ (o).geometry.dispose(); });
  rig.mats.forEach(m => m.dispose());
}

/** Section view on or off, and whether the near side plate is see-through. @param {Rig} rig */
export function setLook(rig, section, ghost) {
  for (const m of rig.clipMats) { m.clippingPlanes = section ? rig.cutList : rig.noCut; m.needsUpdate = true; }
  for (const p of Object.values(rig.parts)) for (const m of p.meshes) if (m.userData.cap) m.userData.cap.visible = section;
  const g = rig.primerGhost; g.transparent = ghost; g.opacity = ghost ? 0.22 : 1; g.depthWrite = !ghost; g.needsUpdate = true;
}

const tmpN = new THREE.Vector3();
/** Pose the rig from the simulation state.
 * @param {Rig} rig @param {any} S @param {any} c
 * @param {{spread: number, springOn: boolean, stress: number}} o */
export function poseRig(rig, S, c, o) {
  const { s, hullF, armF, roll } = rig;
  hullF.position.y = S.z / s; armF.rotation.z = S.th; 
  roll.rotation.z = -S.spin;
  // Bar: far end fixed in the anchor, near end turns with the arm.
  const free = c.free * Math.PI / 180;
  rig.barU.uTwist.value = o.springOn ? S.th - free : 0; rig.barU.uTurn.value = o.springOn ? 0 : S.th - free;
  rig.barU.uHot.value = Math.min(1, Math.max(0, o.stress * 1.05 - 0.12));
  rig.headNear.rotation.z = S.th - free; rig.headFar.rotation.z = o.springOn ? 0 : S.th - free;
  // Shock: both halves point at each other.
  const px = rig.lx * Math.cos(S.th), py = rig.lx * Math.sin(S.th);
  rig.shLo.position.set(px, py, 0);
  const an = Math.atan2(px - rig.ux, -(py - rig.uy)); rig.shUp.rotation.z = an; rig.shLo.rotation.z = an;
  // Pulled-apart offsets.
  for (const id in rig.parts) {
    const e = EXPLODE[id]; if (!e) continue;
    for (const gr of rig.parts[id].groups) gr.position.set(e[0] * o.spread, e[1] * o.spread, e[2] * o.spread);
  }
  // Section plane: contains both axles, keeps the lower half.
  tmpN.set(Math.sin(S.th), -Math.cos(S.th), 0);
  rig.cut.setFromNormalAndCoplanarPoint(tmpN, hullF.getWorldPosition(new THREE.Vector3()));
}

const inv = new THREE.Quaternion();
/** Shift one piece off its seat by a world vector. @param {Rig} rig @param {string} id @param {number} slot @param {THREE.Vector3} off */
export function shiftPiece(rig, id, slot, off) {
  for (const gr of rig.parts[id].groups) if (gr.userData.slot === slot) gr.position.copy(off).applyQuaternion(/** @type {any} */ (gr.parent).getWorldQuaternion(inv).invert());
}

/** World box round one seated piece. Call with the rig posed and nothing shifted. */
export function pieceBox(rig, id, slot) {
  const box = new THREE.Box3(), one = new THREE.Box3();
  for (const m of rig.parts[id].meshes) if (m.parent.userData.slot === slot) { m.updateWorldMatrix(true, false); if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.union(one.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld)); }
  return box;
}

const aim = new THREE.MeshBasicMaterial({ color: '#ffb400', transparent: true, opacity: 0.38, depthTest: false, depthWrite: false });
/** Yellow outlines where the piece in hand can go.
 * @param {Rig} rig @param {string} id @param {number[]} slots */
export function showTargets(rig, id, slots) {
  for (const m of rig.targets) m.removeFromParent();
  rig.targets.length = 0;
  if (id) for (const m of rig.parts[id].meshes) if (m.userData.bent !== true && slots.includes(m.parent.userData.slot)) {
    // Hung on the frame, not on the piece, so it stays put while the piece moves.
    const g = new THREE.Mesh(m.geometry, aim); g.renderOrder = 9; g.raycast = () => {}; m.parent.parent.add(g); rig.targets.push(g);
  }
}

const glow = new THREE.MeshStandardMaterial({ color: '#ffc21a', emissive: '#b87a00', roughness: 0.6, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
/** Show one part in yellow through everything in front of it. Pass '' for none.
 * @param {Rig} rig @param {string} id */
export function highlight(rig, id) {
  for (const p of Object.values(rig.parts)) for (const m of p.meshes) if (m.userData.glow) { m.userData.glow.removeFromParent(); m.userData.glow = null; }
  if (id) for (const m of rig.parts[id].meshes) if (m.userData.bent !== false) {
    const h = new THREE.Mesh(m.geometry, glow); h.renderOrder = 10; h.raycast = () => {}; m.add(h); m.userData.glow = h;
  }
}

/** Redraw the moving road. @param {Rig} rig @param {any} S @param {any} c */
export function poseRoad(rig, S, c) {
  const p = rig.roadG.attributes.position.array, col = rig.roadG.attributes.color.array, xw = -rig.A * Math.cos(S.th);
  for (let i = 0; i <= rig.nR; i++) {
    const X = rig.x0 + (rig.x1 - rig.x0) * i / rig.nR, d = S.x + (X - xw) * rig.s;
    const y = road(c.road, d, c.height) / rig.s, m = Math.floor(d / 0.5) & 1 ? 0.33 : 0.4, b = i * 12;
    p[b] = p[b + 3] = p[b + 6] = p[b + 9] = X; p[b + 1] = p[b + 4] = p[b + 7] = y; p[b + 10] = -0.62;
    p[b + 2] = 0.16; p[b + 5] = p[b + 8] = p[b + 11] = 0.48;
    for (let k = 0; k < 4; k++) { const q = k < 2 ? m : 0.2; col[b + k * 3] = q * 1.02; col[b + k * 3 + 1] = q * 0.95; col[b + k * 3 + 2] = q * 0.82; }
  }
  rig.roadG.attributes.position.needsUpdate = rig.roadG.attributes.color.needsUpdate = true;
}
