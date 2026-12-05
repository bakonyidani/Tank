// Single-player crew prototype. One Sherman, several stations that look at the same tank state.
// Only the commander's station and the outside view work so far.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {buildSherman} from './sherman.js';
import {createWorld} from './world.js';
import {createOrientation, updateOrientation} from './orientation.js';

const D = Math.PI / 180;
const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** @typedef {'commander'|'gunner'|'driver'|'bowGunner'|'outside'} StationId */

/**
 * @typedef {Object} TankState
 * @property {number} x
 * @property {number} z
 * @property {number} heading   degrees, clockwise from north
 * @property {number} turretDeg traverse relative to hull, clockwise
 * @property {number} gunDeg    elevation, + up
 * @property {number} traverseRate current turret speed, degrees per second, + clockwise
 */

/**
 * @typedef {Object} Game
 * @property {StationId} station
 * @property {TankState} tank
 * @property {{block:number, override:number}} commander  override: handle deflection -1..1
 */

/** @type {{id:StationId, label:string, ready:boolean}[]} */
const STATIONS = [
  {id:'commander', label:'Commander', ready:true},
  {id:'gunner', label:'Gunner', ready:false},
  {id:'driver', label:'Driver', ready:false},
  {id:'bowGunner', label:'Bow gunner', ready:false},
  {id:'outside', label:'Outside', ready:true}
];

const BLOCK_NAMES = ['front', 'right front', 'right rear', 'rear', 'left rear', 'left front'];
const BLOCK_HFOV = 70;     // horizontal field of a cupola vision block, degrees, unity power.
                           // Blocks are 60° apart, so neighbours overlap by about 10°.
const BLOCK_TILT = -3;     // blocks look very slightly down
const GUN_LIMITS = {min:-10, max:25};
const TRAVERSE = {maxRate:24, accel:60}; // 360° in 15 s under power traverse; hydraulic spool-up in about 0.4 s

/** @type {Game} */
const game = {
  station:'commander',
  tank:{x:0, z:0, heading:0, turretDeg:0, gunDeg:0, traverseRate:0},
  commander:{block:0, override:0}
};

/* ---------- three.js setup ---------- */
const canvas = /** @type {HTMLCanvasElement} */ ($('gl'));
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setClearColor(0x000000, 0);
renderer.autoClear = false;

const world = createWorld();
const rig = buildSherman();
world.scene.add(rig.root);

const eye = new THREE.PerspectiveCamera(30, 3, 0.03, 6000);
const orbitCam = new THREE.PerspectiveCamera(45, 1, 0.1, 6000);
orbitCam.position.set(-9, 5, -10);
const orbit = new OrbitControls(orbitCam, canvas);
orbit.enableDamping = true;
orbit.minDistance = 5;
orbit.maxDistance = 60;
orbit.maxPolarAngle = 88 * D;
orbit.enabled = false;

/** @param {TankState} t */
function applyTank(t) {
  rig.root.position.set(t.x, 0, t.z);
  rig.root.rotation.y = -t.heading * D;
  rig.turret.rotation.y = -t.turretDeg * D;
  rig.gun.rotation.x = t.gunDeg * D;
  rig.root.updateMatrixWorld(true);
}

/* ---------- layout ---------- */
/** @typedef {{x:number, y:number, w:number, h:number}} Rect  CSS pixels, origin top left */

/** The vision block window: wide slit, centred, sized for a landscape phone. @param {number} W @param {number} H @returns {Rect} */
function periscopeRect(W, H) {
  const top = 50, ratio = 3;
  // leave room at the bottom for the thumb controls (override right, loading left)
  const w = Math.round(Math.min(W * 0.7, (H - top - 90) * ratio, 1100));
  const h = Math.round(w / ratio);
  return {x:Math.round((W - w) / 2), y:Math.round(top + (H - top - h) / 2 - H * 0.03), w, h};
}

let frameRect = periscopeRect(window.innerWidth, window.innerHeight);
const frameEl = $('frame');
function layout() {
  const W = window.innerWidth, H = window.innerHeight;
  renderer.setSize(W, H, false);
  frameRect = periscopeRect(W, H);
  Object.assign(frameEl.style, {left:frameRect.x + 'px', top:frameRect.y + 'px', width:frameRect.w + 'px', height:frameRect.h + 'px'});
  // ‹ › sit just outside the slit, vertically centred on it.
  const mid = frameRect.y + frameRect.h / 2 + 'px';
  Object.assign($('prev').style, {left:Math.max(8, frameRect.x - 74) + 'px', top:mid});
  Object.assign($('next').style, {left:Math.min(W - 64, frameRect.x + frameRect.w + 18) + 'px', top:mid, right:'auto'});
  orbitCam.aspect = W / H;
  orbitCam.updateProjectionMatrix();
  $('rotate').hidden = !(H > W && !rotateDismissed);
}
let rotateDismissed = false;
window.addEventListener('resize', layout);
$('rotateOk').addEventListener('click', () => { rotateDismissed = true; layout(); });

/* ---------- HUD ---------- */
const icon = createOrientation($('orient'));

function renderTabs() {
  $('tabs').innerHTML = STATIONS.map((s) =>
    `<button data-st="${s.id}" class="${s.id === game.station ? 'on' : ''}" ${s.ready ? '' : 'disabled title="Coming next"'}>${s.label}</button>`).join('');
}
$('tabs').addEventListener('click', (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest('button');
  if (!b || /** @type {HTMLButtonElement} */ (b).disabled) return;
  setStation(/** @type {StationId} */ (b.dataset.st));
});

/** @param {StationId} id */
function setStation(id) {
  game.station = id;
  document.body.dataset.station = id;
  orbit.enabled = id === 'outside';
  if (id === 'outside') {
    orbit.target.set(game.tank.x, 1.5, game.tank.z);
    orbit.update();
  }
  renderTabs();
}

/** @param {number} step -1 left, +1 right */
function stepBlock(step) {
  game.commander.block = (game.commander.block + step + 6) % 6;
  frameEl.classList.remove('blink');
  void frameEl.offsetWidth; // restart the blink as the commander moves his head
  frameEl.classList.add('blink');
}
$('prev').addEventListener('click', () => stepBlock(-1));
$('next').addEventListener('click', () => stepBlock(1));
window.addEventListener('keydown', (e) => {
  if (game.station !== 'commander') return;
  if (e.key === 'ArrowLeft' || e.key === ',' || e.key === '<') stepBlock(-1);
  if (e.key === 'ArrowRight' || e.key === '.' || e.key === '>') stepBlock(1);
});

/* Commander's override: a spring-loaded handle under the right thumb. Deflection sets traverse speed. */
const ovr = $('ovr'), knob = $('knob');
/** @type {number|null} */
let ovrPointer = null;
/** @param {PointerEvent} e */
function ovrFromPointer(e) {
  const r = ovr.getBoundingClientRect();
  const travel = r.width / 2 - knob.offsetWidth / 2 - 4;
  game.commander.override = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / travel));
}
ovr.addEventListener('pointerdown', (e) => { ovrPointer = e.pointerId; ovr.setPointerCapture(e.pointerId); ovrFromPointer(e); });
ovr.addEventListener('pointermove', (e) => { if (e.pointerId === ovrPointer) ovrFromPointer(e); });
const ovrRelease = (/** @type {PointerEvent} */ e) => { if (e.pointerId === ovrPointer) { ovrPointer = null; game.commander.override = 0; } };
ovr.addEventListener('pointerup', ovrRelease);
ovr.addEventListener('pointercancel', ovrRelease);
/** @type {Set<string>} */
const keys = new Set();
window.addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

/** Hydraulic traverse: speed follows the handle, with a short spool-up. @param {number} dt */
function updateTurret(dt) {
  let handle = game.commander.override;
  if (ovrPointer == null && game.station === 'commander') handle = (keys.has('e') || keys.has('d') ? 1 : 0) - (keys.has('q') || keys.has('a') ? 1 : 0);
  const target = Math.sign(handle) * Math.pow(Math.abs(handle), 1.6) * TRAVERSE.maxRate; // fine control near centre
  const t = game.tank, dv = target - t.traverseRate, step = TRAVERSE.accel * dt;
  t.traverseRate += Math.max(-step, Math.min(step, dv));
  t.turretDeg = ((t.turretDeg + t.traverseRate * dt + 540) % 360) - 180;
  knob.style.transform = `translateX(${(handle * (ovr.clientWidth / 2 - knob.offsetWidth / 2 - 4)).toFixed(1)}px)`;
}

/* Test control stands in for the gunner's elevation until that station exists. */
const sG = /** @type {HTMLInputElement} */ ($('sG'));
sG.min = String(GUN_LIMITS.min);
sG.max = String(GUN_LIMITS.max);
sG.addEventListener('input', () => { game.tank.gunDeg = Number(sG.value); });
$('testBtn').addEventListener('click', () => {
  const p = $('test');
  p.hidden = !p.hidden;
  $('testBtn').classList.toggle('on', !p.hidden);
});

/** @param {number} deg */
const fmt3 = (deg) => String(Math.round(((deg % 360) + 360) % 360)).padStart(3, '0');

function updateHud() {
  const t = game.tank, c = game.commander;
  updateOrientation(icon, t.turretDeg, game.station === 'commander' ? c.block : null);
  $('blockName').textContent = `Block ${c.block + 1} of 6 · ${BLOCK_NAMES[c.block]}`;
  $('turretRead').textContent = `Turret ${fmt3(t.turretDeg)}° · Gun ${t.gunDeg >= 0 ? '+' : '−'}${Math.abs(t.gunDeg).toFixed(1)}°`;
  $('ovrRate').textContent = Math.abs(t.traverseRate) < 0.05 ? 'Override' : `${Math.abs(t.traverseRate).toFixed(0)}°/s ${t.traverseRate > 0 ? '▶' : '◀'}`;
  $('vG').textContent = (t.gunDeg >= 0 ? '+' : '') + t.gunDeg.toFixed(1) + '°';
}

/* ---------- render ---------- */
const tmpQ = new THREE.Quaternion();

function renderCommander() {
  const mount = rig.mounts['commander' + game.commander.block];
  mount.getWorldPosition(eye.position);
  mount.getWorldQuaternion(tmpQ);
  eye.quaternion.copy(tmpQ);
  eye.rotateX(BLOCK_TILT * D);
  const r = frameRect, H = window.innerHeight;
  eye.aspect = r.w / r.h;
  eye.fov = 2 * Math.atan(Math.tan(BLOCK_HFOV / 2 * D) / eye.aspect) / D;
  eye.updateProjectionMatrix();
  renderer.setScissorTest(true);
  renderer.setScissor(r.x, H - r.y - r.h, r.w, r.h);
  renderer.setViewport(r.x, H - r.y - r.h, r.w, r.h);
  renderer.clear();
  renderer.render(world.scene, eye);
  renderer.setScissorTest(false);
}

function renderOutside() {
  orbit.update();
  renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  renderer.clear();
  renderer.render(world.scene, orbitCam);
}

let last = performance.now();
/** @param {number} now */
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  updateTurret(dt);
  applyTank(game.tank);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  renderer.clear();
  if (game.station === 'commander') renderCommander();
  else renderOutside();
  updateHud();
  requestAnimationFrame(frame);
}

layout();
setStation('commander');
requestAnimationFrame(frame);
