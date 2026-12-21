// Torsion bar bench: wires the simulation, the model and the panel together.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PARTS, MINIMUM, partById, dependents, prerequisites } from './parts.js';
import { PRESETS, ROADS, TAU_BREAK, TRACE, DT, makeSetup, makeSim, placeSim, statics, step, springWorks, hubFit, cannotRun, findings } from './sim.js';
import { buildRig, dropRig, setLook, poseRig, poseRoad } from './model.js';

const $ = id => /** @type {any} */ (document.getElementById(id));
const KEY = 'torsion-bench-1';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let c = makeSetup('tank');
/** @type {Record<string, boolean>} */
const has = Object.fromEntries(PARTS.map(p => [p.id, true]));
/** 0 = seated, 1 = pulled out. Eases to its target. @type {Record<string, number>} */
const pull = Object.fromEntries(PARTS.map(p => [p.id, 0]));
let sel = 'bar', tab = 'run', running = !calm, slow = false, section = false, ghost = true, spreadOn = false, spread = 0;
const S = makeSim();

// ---------- saved set-up (this browser only) ----------
try {
  const d = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (d && PRESETS[d.c?.preset]) {
    const base = makeSetup(d.c.preset);
    for (const k in base) if (typeof d.c[k] === typeof base[k]) base[k] = d.c[k];
    if (!(base.road in ROADS)) base.road = 'rough';
    c = base;
    for (const p of PARTS) if (typeof d.has?.[p.id] === 'boolean') has[p.id] = d.has[p.id];
    has.hull = true;
    for (const p of PARTS) if (!p.needs.every(n => has[n])) has[p.id] = false;
  }
} catch { /* private mode: start fresh */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ c, has })); } catch { /* fine */ } };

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

let q = statics(c), rig = buildRig(scene, c);
/** Camera goal while a view button is easing in. */
const goal = { on: false, pos: new THREE.Vector3(), at: new THREE.Vector3() };
function look(name) {
  const s = c.s, aspect = camera.aspect, wide = Math.max(1, 1.25 / aspect), z = S.z, wx = -c.a * Math.cos(S.th), wy = z - c.a * Math.sin(S.th);
  const set = (at, dir, dist) => { goal.at.set(at[0], at[1], at[2]); goal.pos.set(dir[0], dir[1], dir[2]).normalize().multiplyScalar(dist * s).add(goal.at); goal.on = true; };
  if (name === 'all') set([-0.18 * s, z - 0.02 * s, -0.25 * s], [0.75, 0.62, 1], 3.1 * wide);
  if (name === 'spread') set([-0.3 * s, z, 0.25 * s], [1, 0.45, 0.6], 5.4 * wide);
  if (name === 'bar') set([-0.05 * s, z, -c.L * 0.5], [0.95, 0.75, 0.35], 2.9 * wide);
  if (name === 'hub') set([wx, wy, 0.29 * s], [0.45, 0.4, 1], 1.35 * wide);
  if (name === 'cut') set([wx * 0.5, z - c.a * 0.5 * Math.sin(S.th), 0.1 * s], [-Math.sin(S.th), Math.cos(S.th), 0.28], 1.75 * wide);
}
orbit.addEventListener('start', () => { goal.on = false; });
new ResizeObserver(() => {
  const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return;
  const first = camera.aspect === 1; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (first) { look('all'); camera.position.copy(goal.pos); orbit.target.copy(goal.at); }
}).observe(view);

// Tap a part in the picture to select it.
const ray = new THREE.Raycaster(), pt = new THREE.Vector2(); let downAt = [0, 0];
renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  const r = renderer.domElement.getBoundingClientRect();
  pt.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(pt, camera);
  for (const h of ray.intersectObject(rig.root, true)) {
    const id = h.object.userData.part; if (!id || !shown(id) || !h.object.visible) continue;
    if (ghost && /** @type {any} */ (h.object).material === rig.primerGhost) continue;
    if (section && h.object.userData.cap && rig.cut.distanceToPoint(h.point) < 0) continue;
    pick(id); if (tab === 'run') setTab('parts'); return;
  }
});

// ---------- parts ----------
const nextPart = () => PARTS.find(p => !has[p.id]);
const shown = id => has[id] || pull[id] < 0.999 || (tab === 'parts' && id === nextPart()?.id);
function pick(id) { sel = id; drawInfo(); drawList(); }
function changed() { restart(); drawInfo(); drawList(); save(); }
function fit(id) { for (const x of prerequisites(id)) has[x] = true; sel = id; changed(); }
function remove(id) { if (id === 'hull') return; for (const x of dependents(id)) has[x] = false; sel = id; changed(); }
function fitOnly(ids) { for (const p of PARTS) has[p.id] = ids.includes(p.id); changed(); }

const TIERS = { spring: 'It stands up and rolls', control: 'It behaves', last: 'It survives' };
$('list').innerHTML = Object.entries(TIERS).map(([t, n]) => `<h3>${n}: ${PARTS.filter(p => p.tier === t).length} parts</h3>` + PARTS.filter(p => p.tier === t).map(p =>
  `<div class="row" id="r-${p.id}"><input type="checkbox" id="f-${p.id}" aria-label="${p.name} fitted"${p.id === 'hull' ? ' disabled' : ''}><button id="n-${p.id}">${p.name}</button></div>`).join('')).join('');
for (const p of PARTS) { $(`n-${p.id}`).onclick = () => pick(p.id); $(`f-${p.id}`).onchange = e => e.target.checked ? fit(p.id) : remove(p.id); }
function drawList() {
  for (const p of PARTS) { $(`r-${p.id}`).className = `row${p.id === sel ? ' sel' : ''}${has[p.id] ? '' : ' off'}`; $(`f-${p.id}`).checked = has[p.id]; }
  const n = nextPart(); $('next').disabled = !n; $('next').textContent = n ? `Fit: ${n.name}` : 'All parts fitted';
}
function drawInfo() {
  const p = partById(sel);
  $('info').innerHTML = `<h2>${p.name}</h2><p>${p.does}</p><p>Without it: ${p.without}</p>`; $('tag').textContent = p.name;
}
$('next').onclick = () => { const n = nextPart(); if (n) fit(n.id); };
$('strip').onclick = () => fitOnly(['hull']);
$('mini').onclick = () => fitOnly(MINIMUM);
$('full').onclick = () => fitOnly(PARTS.map(p => p.id));

// ---------- tabs and tools ----------
function setTab(t) {
  tab = t;
  for (const x of ['run', 'parts', 'setup']) { $(`t-${x}`).setAttribute('aria-selected', String(x === t)); $(`p-${x}`).hidden = x !== t; }
  if (t === 'run' && spreadOn) toggleSpread(false);
  drawList();
}
for (const x of ['run', 'parts', 'setup']) $(`t-${x}`).onclick = () => setTab(x);
const press = (id, on) => $(id).setAttribute('aria-pressed', String(on));
function toggleSpread(on) { spreadOn = on; press('v-spread', on); if (on) { setSection(false); if (tab === 'run') setTab('parts'); } look(on ? 'spread' : 'all'); }
function setSection(on) { section = on; press('v-cut', on); setLook(rig, section, ghost); }
$('v-all').onclick = () => look(spreadOn ? 'spread' : 'all');
$('v-bar').onclick = () => look('bar');
$('v-hub').onclick = () => look('hub');
$('v-cut').onclick = () => { if (spreadOn) toggleSpread(false); setSection(!section); look(section ? 'cut' : 'all'); };
$('v-ghost').onclick = () => { ghost = !ghost; press('v-ghost', ghost); setLook(rig, section, ghost); };
$('v-spread').onclick = () => toggleSpread(!spreadOn);

// ---------- run controls ----------
function restart(lift = 0) { q = statics(c); placeSim(S, c, lift); drawCalc(); }
function setRunning(on) { running = on; $('play').textContent = on ? 'Pause' : 'Run'; }
$('play').onclick = () => setRunning(!running);
$('slow').onclick = () => { slow = !slow; press('slow', slow); $('slow').textContent = slow ? 'Full speed' : 'Slow'; };
$('reset').onclick = () => restart();
$('drop').onclick = () => { setRoad('flat'); restart(0.45 * c.s); setRunning(true); };
$('roads').innerHTML = Object.entries(ROADS).map(([k, n]) => `<button id="road-${k}">${n}</button>`).join('');
function setRoad(k) { c.road = k; for (const x in ROADS) press(`road-${x}`, x === k); save(); }
for (const k in ROADS) $(`road-${k}`).onclick = () => { setRoad(k); S.gPeak = S.tauPeak = 0; };

/** Slider definitions: key, label, unit, scale for display, decimals, note. */
const SLIDERS = [
  ['d', 'Bar diameter', 'mm', 1000, 1, 'Stiffness goes with the fourth power.'], ['L', 'Bar length', 'm', 1, 2, 'Longer is softer and less stressed.'],
  ['a', 'Arm length', 'mm', 1000, 0, ''], ['free', 'Arm angle with no load', '°', 1, 0, 'Set by which spline tooth the bar goes in on. This is the ride height.'],
  ['M', 'Weight on this wheel', 'kg', 1, 0, ''], ['zeta', 'Shock strength', '% of critical', 100, 0, ''], ['torque', 'Hub nut torque', 'Nm', 1, 0, 'Too loose gives play, too tight crushes the sleeve.'],
];
$('preset').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.name}, one wheel</option>`).join('');
$('sliders').innerHTML = SLIDERS.map(([k, n, , , , note]) => `<label class="s" for="c-${k}">${n}<output id="c-${k}-o"></output><input id="c-${k}" type="range">${note ? `<small>${note}</small>` : ''}</label>`).join('');
const show = (v, unit, scale, dec) => `${(v * scale).toFixed(dec)}${unit === '°' ? '' : ' '}${unit}`;
let rebuildAt = 0;
function syncSliders() {
  $('preset').value = c.preset;
  for (const [k, , unit, scale, dec] of SLIDERS) {
    const [lo, hi, st] = k === 'zeta' ? [0, 1, 0.05] : k === 'torque' ? [0, 600, 10] : PRESETS[c.preset].range[k], el = $(`c-${k}`);
    el.min = lo; el.max = hi; el.step = st; el.value = c[k]; $(`c-${k}-o`).textContent = show(c[k], unit, scale, dec);
  }
  $('speed').value = c.speed; $('height').value = c.height; $('speed-o').textContent = `${c.speed} km/h`; $('height-o').textContent = `${Math.round(c.height * 100)} cm`;
}
for (const [k, , unit, scale, dec] of SLIDERS) $(`c-${k}`).oninput = e => {
  c[k] = +e.target.value; $(`c-${k}-o`).textContent = show(c[k], unit, scale, dec); restart(); save();
  if (k === 'd' || k === 'L' || k === 'a') rebuildAt = performance.now() + 120;
};
$('speed').oninput = e => { c.speed = +e.target.value; S.gPeak = S.tauPeak = 0; $('speed-o').textContent = `${c.speed} km/h`; save(); };
$('height').oninput = e => { c.height = +e.target.value; S.gPeak = S.tauPeak = 0; $('height-o').textContent = `${Math.round(c.height * 100)} cm`; save(); };
$('preset').onchange = e => {
  const keep = { road: c.road, speed: c.speed, height: c.height };
  c = Object.assign(makeSetup(e.target.value), keep); syncSliders(); restart(); rebuild(); look('all'); save();
};
function rebuild() { dropRig(rig); rig = buildRig(scene, c); setLook(rig, section, ghost); }
function rows(el, list) { el.innerHTML = list.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join(''); }
const mpa = v => `${Math.round(v / 1e6)} MPa`;
function drawCalc() {
  rows($('calc'), [['Bar twist at rest', `${(q.twist * 57.296).toFixed(0)}°`], ['Stress at rest', mpa(q.tau)], ['Stress at the bump stop', mpa(q.tauBump)],
    ['Spring rate at the wheel', `${Math.round(q.rate / 1000)} kN/m`], ['Natural bounce', `${q.hz.toFixed(2)} per second`], ['Travel up, down', `${Math.round(q.bump * 1000)}, ${Math.round(q.droop * 1000)} mm`]]);
}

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
let faultText = '';
function drawNums() {
  $('bar-i').style.transform = `scaleX(${Math.min(1, S.tau / TAU_BREAK)})`;
  rows($('nums'), [['Now, peak', `${Math.round(S.tau / 1e6)}, ${mpa(S.tauPeak)}`], ['Breaks at about', mpa(TAU_BREAK)], ['Bar twist', springWorks(S, has) ? `${((c.free / 57.296 - S.th) * 57.296).toFixed(0)}°` : 'none'],
    ['Load on the wheel', S.N < 1 ? 'in the air' : `${(S.N / 9810).toFixed(1)} t`], ['Peak hull jolt', `${S.gPeak.toFixed(1)} g`], ['Heat in the shock', `${(S.shockP / 1000).toFixed(1)} kW`]]);
  const f = findings(S, c, q, has), t = (f.length ? f : ['Nothing wrong. Take a part off and see what happens.']).map(x => `<li>${x}</li>`).join('');
  if (t !== faultText) $('faults').innerHTML = faultText = t;
}

// ---------- loop ----------
const tagP = new THREE.Vector3(), box = new THREE.Box3(), m4 = new THREE.Box3();
let last = performance.now(), acc = 0, slowDraw = 0;
const still = makeSim();
/** One frame. @param {number} dt seconds */
function frame(dt) {
  const why = cannotRun(has), bench = tab === 'parts' || !!why, dead = S.wheelOff || S.armOff;
  // On the Parts tab the hull sits on a stand and the arm hangs free.
  if (!bench && running && !dead) {
    acc += dt * (slow ? 0.2 : 1);
    let n = Math.min(120, Math.floor(acc / DT)); acc -= n * DT; if (acc > 0.05) acc = 0;
    while (n-- > 0 && !(S.wheelOff || S.armOff)) step(S, c, q, has);
  }
  const P = bench ? still : S;
  if (bench) { const f = c.free * Math.PI / 180; P.th = f; P.z = c.R + c.a * Math.sin(f) + 0.04 * c.s; P.x = 0; }
  if (rebuildAt && performance.now() > rebuildAt) { rebuildAt = 0; rebuild(); }

  const ease = calm ? 1 : 1 - Math.exp(-dt * 6), nx = nextPart()?.id;
  for (const p of PARTS) { pull[p.id] += ((has[p.id] ? 0 : 1) - pull[p.id]) * ease; if (Math.abs(pull[p.id] - (has[p.id] ? 0 : 1)) < 0.002) pull[p.id] = has[p.id] ? 0 : 1; }
  spread += ((spreadOn ? 1 : 0) - spread) * ease; if (spread < 0.001) spread = 0;
  for (const p of PARTS) for (const gr of rig.parts[p.id].groups) gr.visible = has[p.id] || (tab === 'parts' && p.id === nx) || (pull[p.id] < 0.97 && tab === 'parts');

  const fitN = hubFit(c, has), loosePlay = (has.nut && fitN < 0 ? -fitN * 0.03 : 0) + (has.brgIn ? 0 : 0.03) + (has.brgOut ? 0 : 0.03) + S.loose * 0.05;
  poseRig(rig, P, c, { pull, spread, springOn: has.anchor && !S.broken, play: bench ? 0 : loosePlay * Math.sin(S.spin), stress: bench ? 0 : S.tau / TAU_BREAK });
  rig.roadMesh.visible = spread < 0.2; poseRoad(rig, P, c);

  if (goal.on) { const k = calm ? 1 : 1 - Math.exp(-dt * 5); camera.position.lerp(goal.pos, k); orbit.target.lerp(goal.at, k); if (camera.position.distanceTo(goal.pos) < 0.005) goal.on = false; }
  orbit.update(); renderer.render(scene, camera);

  // Name tag on the selected part.
  const tag = $('tag'), vis = tab === 'parts' && rig.parts[sel].groups.some(x => x.visible);
  if (vis) {
    const pr = rig.parts[sel], first = pr.groups[0]; box.makeEmpty();
    first.updateWorldMatrix(true, true);
    for (const m of pr.meshes) if (m.parent === first) { m.geometry.boundingBox ?? m.geometry.computeBoundingBox(); box.union(m4.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld)); }
    box.getCenter(tagP); if (sel !== 'bar' && sel !== 'hull') tagP.y = box.max.y; tagP.project(camera);
    const x = (tagP.x + 1) / 2 * view.clientWidth, y = (1 - tagP.y) / 2 * view.clientHeight, half = tag.offsetWidth / 2;
    tag.style.transform = `translate(${Math.max(4, Math.min(view.clientWidth - half * 2 - 4, x - half))}px,${Math.max(50, y - 50)}px)`;
  }
  tag.style.visibility = vis ? 'visible' : 'hidden';

  slowDraw += dt;
  if (slowDraw > 0.12) {
    slowDraw = 0; if (tab === 'run') drawNums();
    $('msg').textContent = tab === 'parts' ? '' : why || (S.wheelOff ? 'The wheel came off. Press Reset.' : S.armOff ? 'The arm slid out. Press Reset.' : S.broken ? 'The bar snapped. Press Reset for a new one.' : '');
  }
  if (tab === 'run') drawChart();
}
function loop(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; frame(dt); requestAnimationFrame(loop); }

setRoad(c.road); setRunning(running); syncSliders(); restart();
if (!cannotRun(has)) for (let i = 0; i < 6 / DT; i++) step(S, c, q, has); // open with a full chart
 drawInfo(); drawList(); setLook(rig, section, ghost); $('msg').textContent = '';
if (new URLSearchParams(location.search).has('dev')) /** @type {any} */ (window).bench = { frame, S, has, setTab, look, camera, goal, orbit };
else requestAnimationFrame(loop);
