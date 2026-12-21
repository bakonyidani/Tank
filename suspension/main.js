// Torsion bar bench: wires the simulation, the model and the panel together.
// Two modes: Assembled (run the complete station) and Assembly (build it from the hull up).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PARTS, partById, offered, validOrder } from './parts.js';
import { ROADS, TAU_BREAK, TRACE, DT, makeSetup, makeSim, placeSim, statics, step } from './sim.js';
import { buildRig, setLook, highlight, poseRig, poseRoad } from './model.js';

const $ = id => /** @type {any} */ (document.getElementById(id));
const KEY = 'torsion-bench-2';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const c = makeSetup('tank'), S = makeSim(), still = makeSim();
/** @type {'run'|'build'} */ let mode = 'run';
let running = !calm, slow = false, section = false, ghost = true, spreadOn = false, spread = 0;
/** Part shown in Assembled mode, '' for none. */ let shownPart = '';
/** Fitting order so far in Assembly mode. */ let built = ['hull'];
/** Part picked up, or a fitted part being looked at, in Assembly mode. */ let held = '', inspect = '';
/** 0 = seated, 1 = held off its seat. @type {Record<string, number>} */
const pull = {};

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
const orbit = new OrbitControls(camera, renderer.domElement); orbit.enableDamping = true; orbit.minDistance = 0.3; orbit.maxDistance = 9;

const q = statics(c), rig = buildRig(scene, c);
/** Where the hull stands in Assembly mode. */
still.th = c.free * Math.PI / 180; still.z = c.R + c.a * Math.sin(still.th) + 0.04;

/** Camera goal while a view is easing in. */
const goal = { on: false, pos: new THREE.Vector3(), at: new THREE.Vector3() };
const HUB = ['hubSeal', 'brgIn', 'sleeve', 'wheel', 'brgOut', 'washer', 'nut', 'cap'];
/** Views that frame a part being fitted or looked at. */
const VIEW = { anchor: 'anchor', retainer: 'inside', bar: 'slide', shock: 'side', tubes: 'side', pins: 'side', bump: 'side' };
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
  if (name === 'housing') set(-0.05, z, 0.12, 0.75, 0.4, 1, 1.6);
  if (name === 'inside') set(0, z, -0.3, 0.8, 0.6, -0.9, 1.2);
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
const ray = new THREE.Raycaster(), pt = new THREE.Vector2(); let downAt = [0, 0];
renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  const r = renderer.domElement.getBoundingClientRect();
  pt.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(pt, camera);
  for (const h of ray.intersectObject(rig.root, true)) {
    const id = h.object.userData.part;
    if (!id || !h.object.visible || (mode === 'build' && !built.includes(id) && id !== held)) continue;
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
  for (const p of PARTS) pull[p.id] = m === 'run' || built.includes(p.id) ? 0 : 1;
  applyLook();
  const k = camOf[m]; goal.on = false;
  if (k) { camera.position.copy(k.p); orbit.target.copy(k.t); }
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

const infoHtml = p => `<h2>${p.name}</h2><p>${p.does}</p><p>Without it: ${p.without}</p>`;
function showPart(id) {
  shownPart = id; highlight(rig, id); $('info').hidden = !id;
  $('cur').textContent = id ? `${PARTS.findIndex(p => p.id === id) + 1} of ${PARTS.length}. Close` : 'Go through the parts';
  if (id) $('info').innerHTML = infoHtml(partById(id));
}
const stepPart = d => { const i = PARTS.findIndex(p => p.id === shownPart); showPart(PARTS[i < 0 ? (d > 0 ? 0 : PARTS.length - 1) : (i + d + PARTS.length) % PARTS.length].id); };
$('prev').onclick = () => stepPart(-1);
$('foll').onclick = () => stepPart(1);
$('cur').onclick = () => shownPart ? showPart('') : stepPart(1);

// ---------- Assembly ----------
function pickUp(id) { held = id; inspect = ''; drawBuild(); if (id && mode === 'build') look(viewOf(id)); }
const firstOffer = () => offered(built)[0]?.id ?? '';
function drawBuild() {
  const next = offered(built), left = PARTS.length - built.length;
  if (!next.some(p => p.id === held)) held = next[0]?.id ?? '';
  $('count').textContent = left ? `${built.length - 1} of ${PARTS.length - 1} parts fitted. ${next.length > 1 ? 'Either of these can go on next.' : 'This one goes on next.'}` : 'All parts are on.';
  $('tray').innerHTML = next.map(p => `<button id="n-${p.id}" aria-pressed="${p.id === held && !inspect}">${p.name}</button>`).join('');
  for (const p of next) $(`n-${p.id}`).onclick = () => pickUp(p.id);
  const about = inspect || held; $('binfo').hidden = !about; if (about) $('binfo').innerHTML = infoHtml(partById(about));
  $('fit').textContent = held ? 'Fit it' : 'Run it';
  $('undo').disabled = $('again').disabled = built.length < 2;
  $('done').innerHTML = built.map(id => `<li><button id="d-${id}">${partById(id).name}</button></li>`).join('');
  for (const id of built) $(`d-${id}`).onclick = () => { inspect = inspect === id ? '' : id; drawBuild(); };
  if (mode === 'build') highlight(rig, inspect);
}
let lookNext = 0;
$('fit').onclick = () => {
  if (!held) { setMode('run'); return; }
  if (inspect) { inspect = ''; look(viewOf(held)); }
  // Stay on this view until the part is home, then turn to the next one.
  built.push(held); held = firstOffer(); inspect = ''; lookNext = calm ? 0.01 : 1.1; drawBuild(); save();
};
$('undo').onclick = () => { if (built.length < 2) return; const id = built.pop(); save(); lookNext = 0; pickUp(id); };
$('again').onclick = () => { built = ['hull']; save(); lookNext = 0; pickUp(firstOffer()); };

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
function placeTag(id) {
  const tag = $('tag'); tag.style.visibility = id ? 'visible' : 'hidden'; if (!id) return;
  const p = rig.parts[id], first = p.groups[0]; tag.textContent = partById(id).name;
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
  if (!run) {
    if (lookNext > 0 && (lookNext -= dt) <= 0 && held && !inspect) look(viewOf(held));
    for (const p of PARTS) { const to = built.includes(p.id) ? 0 : 1; pull[p.id] += (to - pull[p.id]) * ease; if (Math.abs(pull[p.id] - to) < 0.002) pull[p.id] = to; }
  }
  const to = run && spreadOn ? 1 : 0; spread += (to - spread) * ease; if (Math.abs(spread - to) < 0.001) spread = to;
  // The next part waits in the air until the one before it is home.
  for (const p of PARTS) for (const gr of rig.parts[p.id].groups) gr.visible = run || built.includes(p.id) || (p.id === held && lookNext <= 0);
  poseRig(rig, P, c, { pull, spread, springOn: !P.broken, stress: run ? S.tau / TAU_BREAK : 0 });
  rig.roadMesh.visible = run && spread < 0.2; if (rig.roadMesh.visible) poseRoad(rig, P, c);

  if (goal.on) { camera.position.lerp(goal.pos, ease); orbit.target.lerp(goal.at, ease); if (camera.position.distanceTo(goal.pos) < 0.005) goal.on = false; }
  orbit.update(); renderer.render(scene, camera);
  placeTag(run ? shownPart : inspect || (lookNext > 0 ? '' : held));
  if (!run) return;
  slowDraw += dt;
  if (slowDraw > 0.12) { slowDraw = 0; drawNums(); $('msg').textContent = S.broken ? 'The bar snapped. Press Reset for a new one.' : ''; }
  drawChart();
}
function loop(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; frame(dt); requestAnimationFrame(loop); }

setRoad(c.road); setRunning(running); syncSliders(); restart(); showPart(''); drawBuild(); applyLook(); $('msg').textContent = '';
for (let i = 0; i < 6 / DT; i++) step(S, c, q); // open with a full chart
if (new URLSearchParams(location.search).has('dev')) /** @type {any} */ (window).bench = { frame, S, camera };
else requestAnimationFrame(loop);
