// Torsion bar bench: wires the simulation, the model and the panel together.
// Two modes: Assembled (run the complete station) and Assembly (build it from the hull up).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PARTS, PIECES, partById, offered, validOrder, freeSlots, countOf } from './parts.js';
import { ROADS, TAU_BREAK, TRACE, DT, makeSetup, makeSim, placeSim, statics, step } from './sim.js';
import { buildRig, setLook, highlight, poseRig, poseRoad, shiftPiece, pieceBox, showTargets } from './model.js';

const $ = id => /** @type {any} */ (document.getElementById(id));
const KEY = 'torsion-bench-3';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const c = makeSetup('tank'), S = makeSim(), still = makeSim();
/** @type {'run'|'build'} */ let mode = 'run';
let running = !calm, slow = false, section = false, ghost = true, spreadOn = false, spread = 0;
/** Part shown in Assembled mode, '' for none. */ let shownPart = '';
/** Pieces fitted so far in Assembly mode, in order. */ let built = ['hull:0'];
/** Part in hand, or a fitted part being looked at, in Assembly mode. */ let held = '', inspect = '';

// Saved in this browser only.
try {
  const d = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (d) {
    built = validOrder(d.built);
    if (d.road in ROADS) c.road = d.road;
    if (d.speed >= 0 && d.speed <= 70) c.speed = d.speed;
    if (d.height >= 0.02 && d.height <= 0.4) c.height = d.height;
  }
} catch { /* private mode: start fresh */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ built, road: c.road, speed: c.speed, height: c.height })); } catch { /* fine */ } };

// ---------- 3D ----------
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
view.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40);
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;
const sun = new THREE.DirectionalLight('#fff4e2', 2.4); sun.position.set(1.6, 4, 2.6); sun.target.position.set(-0.2, 0.3, -0.4); scene.add(sun, sun.target);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.normalBias = 0.01;
Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 9 });
// Soft light for the side of the hull that faces away from the sun.
const fill = new THREE.DirectionalLight('#e8eefc', 1.5); fill.position.set(-1.2, 1.6, -4); fill.target.position.set(0, 0.4, -1); scene.add(fill, fill.target);
const orbit = new OrbitControls(camera, renderer.domElement); orbit.enableDamping = true; orbit.minDistance = 0.3; orbit.maxDistance = 9;

const q = statics(c), rig = buildRig(scene, c);
/** Where the hull stands in Assembly mode. */
still.th = c.free * Math.PI / 180; still.z = c.R + c.a * Math.sin(still.th) + 0.04;

/** Camera goal while a view is easing in. */
const goal = { on: false, pos: new THREE.Vector3(), at: new THREE.Vector3() };
const HUB = ['hubSeal', 'brgIn', 'sleeve', 'wheel', 'brgOut', 'washer', 'nut', 'cap'];
/** Views that frame a part being fitted or looked at. */
const VIEW = { anchor: 'anchor', anchorBolt: 'flange', anchorWasher: 'outside', anchorNut: 'outside', anchorPin: 'outside', retainer: 'inside', retScrew: 'inside', arm: 'arm', bar: 'slide',
  shock: 'side', tubes: 'side', pins: 'side', bump: 'stop', bumpWasher: 'stop', bumpNut: 'stop', bumpPin: 'stop', wheel: 'wheel', capScrew: 'cap' };
const viewOf = id => HUB.includes(id) ? 'hub' : VIEW[id] ?? 'housing';
function look(name) {
  const P = mode === 'run' ? S : still, wide = Math.max(1, 1.25 / camera.aspect), z = P.z, wx = -c.a * Math.cos(P.th), wy = z - c.a * Math.sin(P.th);
  const set = (x, y, w, dx, dy, dz, dist) => { goal.at.set(x, y, w); goal.pos.set(dx, dy, dz).normalize().multiplyScalar(dist * wide).add(goal.at); goal.on = true; };
  if (name === 'all') set(-0.18, z - 0.02, -0.25, 0.75, 0.62, 1, 3.1);
  if (name === 'spread') set(-0.3, z, 0.25, 1, 0.45, 0.6, 5.4);
  if (name === 'bar') set(-0.05, z, -c.L * 0.5, 0.95, 0.75, 0.35, 2.9);
  if (name === 'hub') set(wx, wy, 0.35, 0.6, 0.4, 1, 1.6);
  if (name === 'cut') set(wx * 0.5, z - c.a * 0.5 * Math.sin(P.th), 0.1, -Math.sin(P.th), Math.cos(P.th), 0.28, 1.75);
  if (name === 'anchor') set(0, z, -c.L + 0.15, 0.7, 0.55, 0.9, 1.5);
  if (name === 'flange') set(0, z, -c.L - 0.08, 0.5, 0.35, 0.9, 0.95);
  if (name === 'outside') set(0, z, -c.L - 0.14, -0.45, 0.35, -1, 0.68);
  if (name === 'arm') set(-0.2, z - 0.1, 0.15, 0.75, 0.4, 1, 2.5);
  if (name === 'wheel') set(wx, wy, 0.4, 0.8, 0.4, 0.9, 2.9);
  if (name === 'cap') set(wx, wy, 0.35, 0.35, 0.3, 1, 0.8);
  if (name === 'stop') set(-0.21, z + 0.16, 0.08, 0.35, 0.55, 1, 1);
  if (name === 'housing') set(-0.05, z, 0.12, 0.75, 0.4, 1, 1.6);
  if (name === 'inside') set(0, z, -0.24, 0.5, 0.45, -1, 0.9);
  if (name === 'slide') set(-0.1, z - 0.05, 0.3, 1, 0.45, 0.45, 5);
  if (name === 'side') set(-0.25, z + 0.1, 0.15, 0.65, 0.35, 1, 1.9);
}
orbit.addEventListener('start', () => { goal.on = false; });
let sized = false;
new ResizeObserver(() => {
  const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (!sized) { sized = true; look('all'); camera.position.copy(goal.pos); orbit.target.copy(goal.at); }
}).observe(view);

// Tap a part in the picture to read about it.
const ray = new THREE.Raycaster(), pt = new THREE.Vector2(); let downAt = [0, 0], wasDrag = false;
const visibleUp = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (wasDrag || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  const r = renderer.domElement.getBoundingClientRect();
  pt.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(pt, camera);
  for (const h of ray.intersectObject(rig.root, true)) {
    const id = h.object.userData.part;
    if (!id || !h.object.visible || (mode === 'build' && !visibleUp(h.object))) continue;
    if (mode === 'run' && ghost && /** @type {any} */ (h.object).material === rig.primerGhost) continue;
    if (mode === 'run' && section && h.object.userData.cap && rig.cut.distanceToPoint(h.point) < 0) continue;
    if (mode === 'run') showPart(id); else { inspect = id === held ? '' : id; drawBuild(); }
    return;
  }
});

// ---------- modes ----------
const press = (id, on) => $(id).setAttribute('aria-pressed', String(on));
/** The camera of the mode that is not showing. */
const camOf = { run: null, build: null };
function setMode(m) {
  if (m === mode) return;
  camOf[mode] = { p: camera.position.clone(), t: orbit.target.clone() };
  mode = m;
  for (const x of ['run', 'build']) { $(`t-${x}`).setAttribute('aria-selected', String(x === m)); $(`p-${x}`).hidden = x !== m; }
  for (const x of ['v-bar', 'v-hub', 'v-cut', 'v-ghost', 'v-spread']) $(x).hidden = m === 'build';
  spread = m === 'run' && spreadOn ? 1 : 0;
  drop(); going = null;
  applyLook();
  const k = camOf[m]; goal.on = false;
  if (k) { camera.position.copy(k.p); orbit.target.copy(k.t); }
  if (m === 'run') showTargets(rig, '', []);
  if (m === 'build') { drawBuild(); if (!k) look(held ? viewOf(held) : 'all'); }
}
$('t-run').onclick = () => setMode('run');
$('t-build').onclick = () => setMode('build');
/** Assembly mode always shows a solid, uncut hull. */
function applyLook() { setLook(rig, mode === 'run' && section, mode === 'run' && ghost); highlight(rig, mode === 'run' ? shownPart : inspect); }

// ---------- Assembled: views and parts ----------
function setSpread(on) { spreadOn = on; press('v-spread', on); if (on) setSection(false); look(on ? 'spread' : 'all'); }
function setSection(on) { section = on; press('v-cut', on); applyLook(); }
$('v-all').onclick = () => look(mode === 'run' && spreadOn ? 'spread' : 'all');
$('v-bar').onclick = () => look('bar');
$('v-hub').onclick = () => look('hub');
$('v-cut').onclick = () => { if (spreadOn) setSpread(false); setSection(!section); look(section ? 'cut' : 'all'); };
$('v-ghost').onclick = () => { ghost = !ghost; press('v-ghost', ghost); applyLook(); };
$('v-spread').onclick = () => setSpread(!spreadOn);

const infoHtml = p => `<h2>${p.name}${p.n > 1 ? ` (${p.n})` : ''}</h2><p>${p.does}</p><p>Without it: ${p.without}</p>`;
function showPart(id) {
  shownPart = id; highlight(rig, id); $('info').hidden = !id;
  $('cur').textContent = id ? `${PARTS.findIndex(p => p.id === id) + 1} of ${PARTS.length}. Close` : 'Go through the parts';
  if (id) $('info').innerHTML = infoHtml(partById(id));
}
const stepPart = d => { const i = PARTS.findIndex(p => p.id === shownPart); showPart(PARTS[i < 0 ? (d > 0 ? 0 : PARTS.length - 1) : (i + d + PARTS.length) % PARTS.length].id); };
$('prev').onclick = () => stepPart(-1);
$('foll').onclick = () => stepPart(1);
$('cur').onclick = () => shownPart ? showPart('') : stepPart(1);

// ---------- Assembly: the panel ----------
function pickUp(id) { held = id; inspect = ''; at.copy(REST[id] ?? REST.any); drawBuild(); if (id && mode === 'build') look(viewOf(id)); }
const firstOffer = () => offered(built)[0]?.id ?? '';
function drawBuild() {
  const next = offered(built), done = built.length - 1, p1 = next[0];
  if (!next.some(p => p.id === held)) held = p1?.id ?? '';
  const tip = next.length > 1 ? 'Pick either one, then drag it to its yellow outline.' : p1?.n > 1 ? `Drag it to any yellow outline: ${countOf(built, p1.id)} of ${p1.n} on.` : 'Drag it to its yellow outline.';
  $('count').textContent = p1 ? `${done} of ${PIECES} pieces fitted. ${tip}` : 'All pieces are on.';
  $('tray').innerHTML = next.map(p => `<button id="n-${p.id}" aria-pressed="${p.id === held && !inspect}">${p.name}</button>`).join('');
  for (const p of next) $(`n-${p.id}`).onclick = () => pickUp(p.id);
  const about = inspect || held; $('binfo').hidden = !about; if (about) $('binfo').innerHTML = infoHtml(partById(about));
  $('ready').hidden = !!held;
  $('undo').disabled = $('again').disabled = !done;
  const on = PARTS.filter(p => countOf(built, p.id)).sort((a, b) => built.findIndex(x => x.startsWith(a.id + ':')) - built.findIndex(x => x.startsWith(b.id + ':')));
  $('done').innerHTML = on.map(p => `<li><button id="d-${p.id}">${p.name}${p.n > 1 ? `, ${countOf(built, p.id)} of ${p.n}` : ''}</button></li>`).join('');
  for (const p of on) $(`d-${p.id}`).onclick = () => { inspect = inspect === p.id ? '' : p.id; drawBuild(); };
  if (mode === 'build') { highlight(rig, inspect); showTargets(rig, going ? '' : held, held ? freeSlots(built, held) : []); }
}
$('fit').onclick = () => setMode('run');
$('undo').onclick = () => { if (built.length < 2) return; going = null; const id = /** @type {string} */ (built.pop()).split(':')[0]; save(); pickUp(id); };
$('again').onclick = () => { going = null; built = ['hull:0']; save(); pickUp(firstOffer()); };

// ---------- Assembly: moving pieces by hand ----------
/** Direction and distance a piece travels to get home, in metres. Y follows the tilted bump stop bracket. */
const APPROACH = { anchor: [0, 0, 0.3], anchorBolt: [0, 0, 0.13], anchorWasher: [0, 0, -0.07], anchorNut: [0, 0, -0.08], anchorPin: [0.045, 0, 0], retainer: [0, 0, -0.12], retScrew: [0, 0, -0.07],
  bushIn: [0, 0, 0.35], spacer: [0, 0, 0.28], bushOut: [0, 0, 0.2], snapRing: [0, 0, 0.15], armSeal: [0, 0, 0.12], arm: [0, 0, 0.36], bar: [0, 0, c.L + 0.25], plug: [0, 0, 0.12],
  bump: [0, -0.09, 0], bumpWasher: [0, 0.08, 0], bumpNut: [0, 0.09, 0], bumpPin: [0, 0, 0.06], shock: [0, 0, 0.18], tubes: [0, 0, 0.12], pins: [0, 0, 0.2],
  hubSeal: [0, 0, 0.27], brgIn: [0, 0, 0.25], sleeve: [0, 0, 0.22], wheel: [0, 0, 0.35], brgOut: [0, 0, 0.12], washer: [0, 0, 0.09], nut: [0, 0, 0.09], cap: [0, 0, 0.12], capScrew: [0, 0, 0.06] };
/** Where a loose piece waits, as a share of the picture from its centre. */
const REST = { any: new THREE.Vector2(-0.52, -0.3), anchor: new THREE.Vector2(-0.5, 0.2), bar: new THREE.Vector2(-0.2, -0.5), wheel: new THREE.Vector2(-0.5, -0.05) };
const INSIDE = ['anchor', 'anchorBolt', 'retainer', 'retScrew'];
/** Seat and entry point of the grip of every piece, in the Assembly pose. @type {Record<string, {seat: THREE.Vector3, entry: THREE.Vector3, low: number}[]>} */
const SPOT = {};
poseRig(rig, still, c, { spread: 0, springOn: true, stress: 0 });
for (const p of PARTS) SPOT[p.id] = Array.from({ length: p.n }, (_, i) => {
  const b = pieceBox(rig, p.id, i), seat = b.getCenter(new THREE.Vector3()), a = new THREE.Vector3(...(APPROACH[p.id] ?? [0, 0, 0]));
  if (p.id === 'bar') seat.z = b.min.z; // you hold the bar by the end that goes in
  if (p.id === 'anchorPin') a.applyAxisAngle(new THREE.Vector3(0, 0, 1), i * Math.PI / 3); // slides in towards the bar axis
  if (a.y && p.of === 'bump' || p.id === 'bump') a.applyQuaternion(rig.stopF.getWorldQuaternion(new THREE.Quaternion()));
  // Parts handled inside the hull must not sink through its floor.
  const low = INSIDE.includes(p.id) ? still.z - 0.142 + (b.max.y - b.min.y) / 2 : -1;
  return { seat, entry: seat.clone().add(a), low };
});
/** Screen place of the piece in hand, -1..1. */ const at = REST.any.clone();
/** World place of its grip. */ const grip = new THREE.Vector3();
/** Active drag. @type {{pid:number, dx:number, dy:number}|null} */ let drag = null;
/** Piece sliding home. @type {{id:string, slot:number, t:number, from:THREE.Vector3}|null} */ let going = null;
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const px = (v, out) => { out.copy(v).project(camera); out.x = (out.x + 1) / 2 * view.clientWidth; out.y = (1 - out.y) / 2 * view.clientHeight; return out; };

/** Free place nearest to the piece in hand on screen, and how far off it is in pixels. */
function nearest() {
  let slot = -1, far = 1e9; px(grip, v1);
  for (const i of freeSlots(built, held)) {
    const s = SPOT[held][i]; px(s.entry, v2); px(s.seat, v3);
    // Distance to the line from entry to seat.
    const ex = v3.x - v2.x, ey = v3.y - v2.y, k = Math.max(0, Math.min(1, ((v1.x - v2.x) * ex + (v1.y - v2.y) * ey) / (ex * ex + ey * ey || 1)));
    // The bar's line runs the whole width of the hull, so only its entry counts.
    const d = Math.hypot(v1.x - v2.x - (held === 'bar' ? 0 : k * ex), v1.y - v2.y - (held === 'bar' ? 0 : k * ey));
    if (d < far) { far = d; slot = i; }
  }
  return { slot, far };
}
/** Keep the piece under its screen place, as deep in the picture as the entry it is heading for. */
function holdPiece() {
  const free = freeSlots(built, held); v1.set(0, 0, 0);
  for (const i of free) v1.add(SPOT[held][i].entry); v1.divideScalar(free.length);
  const depth = v1.project(camera).z; grip.set(at.x, at.y, depth).unproject(camera);
  grip.y = Math.max(grip.y, SPOT[held][0].low);
}
const canvas = renderer.domElement;
/** End the drag. */
function drop() { if (drag && canvas.hasPointerCapture(drag.pid)) canvas.releasePointerCapture(drag.pid); drag = null; orbit.enabled = true; view.style.cursor = ''; }
// Capture phase, so that a grab is decided before the orbit control sees the finger.
view.addEventListener('pointerdown', e => {
  wasDrag = false;
  if (mode !== 'build' || !held || going || drag || e.target !== canvas) return;
  const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  px(grip, v1); let hit = Math.hypot(x - v1.x, y - v1.y) < 48;
  if (!hit) {
    pt.set(x / r.width * 2 - 1, 1 - y / r.height * 2); ray.setFromCamera(pt, camera);
    hit = ray.intersectObjects(rig.parts[held].meshes.filter(visibleUp), false).length > 0;
  }
  if (!hit) return;
  orbit.enabled = false; goal.on = false; wasDrag = true; inspect = ''; drag = { pid: e.pointerId, dx: v1.x - x, dy: v1.y - y };
  canvas.setPointerCapture(e.pointerId); view.style.cursor = 'grabbing';
}, true);
view.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.pid) return;
  const r = canvas.getBoundingClientRect();
  at.set(Math.max(-0.95, Math.min(0.95, (e.clientX - r.left + drag.dx) / r.width * 2 - 1)), Math.max(-0.95, Math.min(0.95, 1 - (e.clientY - r.top + drag.dy) / r.height * 2)));
  holdPiece();
  const n = nearest(); if (n.far > (partById(held).n > 1 ? 22 : 34)) return;
  // Close enough: it snaps in and slides home by itself.
  going = { id: held, slot: n.slot, t: 0, from: grip.clone() };
  built.push(`${held}:${n.slot}`); save(); drop(); showTargets(rig, '', []);
}, true);
for (const x of ['pointerup', 'pointercancel']) view.addEventListener(x, e => { if (drag && e.pointerId === drag.pid) drop(); }, true);

const smooth = x => x * x * (3 - 2 * x);
/** Pose the loose piece for this frame. */
function moveLoose(dt) {
  if (going) {
    const g = going, s = SPOT[g.id][g.slot], long = g.id === 'bar' ? 1.3 : 0.4; g.t += calm ? 9 : dt;
    // First onto the axis, then along it.
    if (g.t < 0.12) grip.lerpVectors(g.from, s.entry, g.t / 0.12); else grip.lerpVectors(s.entry, s.seat, smooth(Math.min(1, (g.t - 0.12) / long)));
    shiftPiece(rig, g.id, g.slot, v1.copy(grip).sub(s.seat));
    if (g.t < long + 0.12) return;
    shiftPiece(rig, g.id, g.slot, v1.set(0, 0, 0)); going = null;
    const last = g.id; held = firstOffer();
    if (held === last) { at.copy(REST[held] ?? REST.any); drawBuild(); } else if (held) pickUp(held); else { drawBuild(); look('all'); }
  }
  if (!held) return;
  holdPiece(); const i = drag ? nearest().slot : freeSlots(built, held)[0];
  handSlot = i; shiftPiece(rig, held, i, v1.copy(grip).sub(SPOT[held][i].seat));
}
/** Which of several equal pieces stands in for the one in hand. */ let handSlot = 0;

// ---------- run controls ----------
function restart(lift = 0) { placeSim(S, c, lift); }
function setRunning(on) { running = on; $('play').textContent = on ? 'Pause' : 'Run'; }
$('play').onclick = () => setRunning(!running);
$('slow').onclick = () => { slow = !slow; press('slow', slow); };
$('reset').onclick = () => restart();
$('drop').onclick = () => { setRoad('flat'); restart(0.45); setRunning(true); };
$('roads').innerHTML = Object.entries(ROADS).map(([k, n]) => `<button id="road-${k}">${n}</button>`).join('');
function setRoad(k) { c.road = k; for (const x in ROADS) press(`road-${x}`, x === k); save(); }
const clearPeaks = () => { S.gPeak = S.tauPeak = 0; };
for (const k in ROADS) $(`road-${k}`).onclick = () => { setRoad(k); clearPeaks(); };
function syncSliders() { $('speed').value = c.speed; $('height').value = c.height; $('speed-o').textContent = `${c.speed} km/h`; $('height-o').textContent = `${Math.round(c.height * 100)} cm`; }
$('speed').oninput = e => { c.speed = +e.target.value; clearPeaks(); syncSliders(); save(); };
$('height').oninput = e => { c.height = +e.target.value; clearPeaks(); syncSliders(); save(); };

// ---------- chart ----------
const chart = $('chart'), g2 = chart.getContext('2d');
function drawChart() {
  const w = chart.clientWidth, h = chart.clientHeight, r = Math.min(devicePixelRatio, 2); if (!w) return;
  if (chart.width !== Math.round(w * r)) { chart.width = Math.round(w * r); chart.height = Math.round(h * r); }
  g2.setTransform(r, 0, 0, r, 0, 0); g2.clearRect(0, 0, w, h);
  const n = Math.min(S.trN, TRACE), right = w - 52;
  let big = 0.12; for (let i = 0; i < n; i++) big = Math.max(big, Math.abs(S.trHull[i]));
  const span = Math.max(big * 1.75, c.road === 'flat' ? 0 : c.height * 1.6);
  const X = i => i / (TRACE - 1) * right, Y = (v, mid) => mid - v / span * h * 0.5;
  const line = (arr, mid, col, fill) => {
    if (!n) return; g2.beginPath(); let y = 0;
    for (let i = 0; i < n; i += 2) { y = Y(arr[(S.trN - n + i) % TRACE], mid); g2.lineTo(X(TRACE - n + i), y); }
    if (fill) { g2.lineTo(right, h); g2.lineTo(X(TRACE - n), h); g2.closePath(); g2.fillStyle = col; g2.fill(); } else { g2.strokeStyle = col; g2.lineWidth = 2; g2.lineJoin = 'round'; g2.stroke(); }
    return y;
  };
  const clampY = v => Math.max(14, Math.min(h - 6, v)), lo = h * 0.78, hi = h * 0.32;
  line(S.trRoad, lo, '#8f4a37', true);
  const yw = line(S.trWheel, lo, '#ffc21a'), yh = line(S.trHull, hi, '#f7e9e2');
  g2.font = '500 14px Barlow, sans-serif';
  g2.fillStyle = '#f7e9e2'; g2.fillText('Hull', right + 6, clampY((yh ?? hi) + 4));
  g2.fillStyle = '#ffc21a'; g2.fillText('Wheel', right + 6, Math.max(clampY((yw ?? lo) + 4), clampY((yh ?? hi) + 4) + 16));
}

// ---------- readouts ----------
const mpa = v => `${Math.round(v / 1e6)} MPa`;
function drawNums() {
  $('bar-i').style.transform = `scaleX(${Math.min(1, S.tau / TAU_BREAK)})`;
  $('nums').innerHTML = [['Now, peak', `${Math.round(S.tau / 1e6)}, ${mpa(S.tauPeak)}`], ['Breaks at about', mpa(TAU_BREAK)], ['Bar twist', S.broken ? 'none' : `${(c.free - S.th * 180 / Math.PI).toFixed(0)}°`],
    ['Load on the wheel', S.N < 1 ? 'in the air' : `${(S.N / 9810).toFixed(1)} t`], ['Peak hull jolt', `${S.gPeak.toFixed(1)} g`], ['Heat in the shock', `${(S.shockP / 1000).toFixed(1)} kW`]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
}

// ---------- loop ----------
const tagP = new THREE.Vector3(), box = new THREE.Box3(), one = new THREE.Box3();
/** Put the name tag over a part. */
function placeTag(id, slot = 0) {
  const tag = $('tag'); tag.style.visibility = id ? 'visible' : 'hidden'; if (!id) return;
  const p = rig.parts[id], first = p.groups.find(x => x.userData.slot === slot) ?? p.groups[0]; tag.textContent = partById(id).name;
  first.updateWorldMatrix(true, true); box.makeEmpty();
  for (const m of p.meshes) if (m.parent === first) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.union(one.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld)); }
  box.getCenter(tagP); if (id !== 'bar' && id !== 'hull') tagP.y = box.max.y; tagP.project(camera);
  const W = view.clientWidth, w = tag.offsetWidth, x = (tagP.x + 1) / 2 * W - w / 2, y = (1 - tagP.y) / 2 * view.clientHeight - 50;
  tag.style.transform = `translate(${Math.max(4, Math.min(W - w - 4, x))}px,${Math.max(50, Math.min(view.clientHeight - 100, y))}px)`;
}
let last = performance.now(), acc = 0, slowDraw = 1;
/** One frame. @param {number} dt seconds */
function frame(dt) {
  const run = mode === 'run', P = run ? S : still, ease = calm ? 1 : 1 - Math.exp(-dt * 5);
  if (run && running) {
    acc += dt * (slow ? 0.2 : 1);
    for (; acc >= DT; acc -= DT) step(S, c, q);
  }
  const to = run && spreadOn ? 1 : 0; spread += (to - spread) * ease; if (Math.abs(spread - to) < 0.001) spread = to;
  poseRig(rig, P, c, { spread, springOn: !P.broken, stress: run ? S.tau / TAU_BREAK : 0 });
  if (goal.on) { camera.position.lerp(goal.pos, ease); orbit.target.lerp(goal.at, ease); if (camera.position.distanceTo(goal.pos) < 0.005) goal.on = false; }
  orbit.update(); camera.updateMatrixWorld();
  if (!run) moveLoose(dt);
  for (const p of PARTS) for (const gr of rig.parts[p.id].groups) gr.visible = run || built.includes(`${p.id}:${gr.userData.slot}`) || (p.id === held && !going && gr.userData.slot === handSlot);
  // Split pins are straight in the hand and bent open once home.
  for (const id of ['anchorPin', 'bumpPin']) for (const m of rig.parts[id].meshes) {
    const x = `${id}:${m.parent.userData.slot}`, home = run || (built.includes(x) && !(going && x === `${going.id}:${going.slot}`));
    m.visible = m.userData.bent === home;
  }
  rig.roadMesh.visible = run && spread < 0.2; if (rig.roadMesh.visible) poseRoad(rig, P, c);

  renderer.render(scene, camera);
  placeTag(run ? shownPart : inspect || (going || drag ? '' : held), handSlot);
  if (!run) return;
  slowDraw += dt;
  if (slowDraw > 0.12) { slowDraw = 0; drawNums(); $('msg').textContent = S.broken ? 'The bar snapped. Press Reset for a new one.' : ''; }
  drawChart();
}
function loop(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; frame(dt); requestAnimationFrame(loop); }

setRoad(c.road); setRunning(running); syncSliders(); restart(); showPart(''); drawBuild(); applyLook(); $('msg').textContent = '';
for (let i = 0; i < 6 / DT; i++) step(S, c, q); // open with a full chart
if (new URLSearchParams(location.search).has('dev')) /** @type {any} */ (window).bench = { frame, S, camera, renderer, orbit, goal, hand: () => { px(grip, v1); px(SPOT[held][handSlot].entry, v2); return { held, busy: !!going, n: built.length, x: v1.x, y: v1.y, tx: v2.x, ty: v2.y }; } };
else requestAnimationFrame(loop);
