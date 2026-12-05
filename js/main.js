// Single-player crew prototype. One Sherman, several stations that look at the same tank state.
// Working so far: commander, gunner (sights and laying, no firing yet), outside view.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {buildSherman} from './sherman.js';
import {createWorld} from './world.js';
import {createOrientation, updateOrientation} from './orientation.js';
import {createHandle, drawHandle, curve} from './handle.js';
import {buildReticle} from './reticle.js';

const D = Math.PI / 180;
const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** @typedef {'commander'|'gunner'|'driver'|'bowGunner'|'outside'} StationId */
/** @typedef {'main'|'coax'} Weapon */
/** @typedef {'periscope'|'telescope'} GunnerSight */

/**
 * @typedef {Object} TankState
 * @property {number} x
 * @property {number} z
 * @property {number} heading      degrees, clockwise from north
 * @property {number} turretDeg    traverse relative to hull, clockwise
 * @property {number} gunDeg       elevation, + up
 * @property {number} traverseRate current turret speed, deg/s, + clockwise
 * @property {number} elevateRate  current elevation speed, deg/s, + up
 */

/**
 * @typedef {Object} Game
 * @property {StationId} station
 * @property {TankState} tank
 * @property {{block:number}} commander
 * @property {{weapon:Weapon, sight:GunnerSight}} gunner
 */

/** @type {{id:StationId, label:string, ready:boolean}[]} */
const STATIONS = [
  {id:'commander', label:'Commander', ready:true},
  {id:'gunner', label:'Gunner', ready:true},
  {id:'driver', label:'Driver', ready:false},
  {id:'bowGunner', label:'Bow gunner', ready:false},
  {id:'outside', label:'Outside', ready:true}
];

const BLOCK_NAMES = ['front', 'right front', 'right rear', 'rear', 'left rear', 'left front'];
const BLOCK_HFOV = 70;      // cupola vision block, unity. Blocks are 60° apart, so neighbours overlap ~10°.
const BLOCK_TILT = -3;      // blocks look very slightly down
const PERISCOPE_HFOV = 50;  // gunner's M4A1 periscope, unity window
const TELESCOPE_FOV = 9;    // M38A2 telescope in the periscope: 1.44×, 9° true field
const M70_FOV = 12.3;       // M70 direct-sight telescope on the gun: 3×, 12°19′ true field
const GUN_LIMITS = {min:-10, max:25};
const TRAVERSE = {maxRate:24, accel:60}; // 360° in 15 s under power; hydraulic spool-up ~0.4 s
const ELEVATE = {maxRate:4, accel:20};   // hand-wheel elevation, deg/s

/** @type {Game} */
const game = {
  station:'commander',
  tank:{x:0, z:0, heading:0, turretDeg:0, gunDeg:0, traverseRate:0, elevateRate:0},
  commander:{block:0},
  gunner:{weapon:'main', sight:'periscope'}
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

/** Commander: one wide vision-block slit, centred. @param {number} W @param {number} H @returns {Rect} */
function blockRect(W, H) {
  const top = 40, ratio = 3;
  const w = Math.round(Math.min(W * 0.7, (H - top - 90) * ratio, 1100));
  const h = Math.round(w / ratio);
  return {x:Math.round((W - w) / 2), y:Math.round(top + (H - top - h) / 2 - H * 0.03), w, h};
}

/**
 * Gunner: unity periscope window on the left, telescope circle (right eye) beside it.
 * Leaves the left edge for the elevation handle and the bottom for the other controls.
 * In telescope mode the M70 gets one big circle in the same area.
 * @param {number} W @param {number} H @returns {{win:Rect, scope:Rect, tele:Rect}}
 */
function gunnerRects(W, H) {
  const x0 = 124, x1 = W - 16, y0 = 60, y1 = H - 82, gap = 14; // clear of the orientation icon, readouts and thumb controls
  const aw = x1 - x0, ah = y1 - y0;
  const d = Math.round(Math.min(ah, aw * 0.36));
  const wh = Math.round(d * 0.78);
  const ww = Math.round(Math.min(aw - d - gap, wh * 2.6));
  const left = Math.round(x0 + (aw - ww - gap - d) / 2);
  const cy = y0 + ah / 2;
  return {
    win:{x:left, y:Math.round(cy - wh / 2), w:ww, h:wh},
    scope:{x:left + ww + gap, y:Math.round(cy - d / 2), w:d, h:d},
    tele:{x:Math.round(x0 + (aw - ah) / 2), y:y0, w:ah, h:ah}
  };
}

/** @param {HTMLElement} el @param {Rect} r */
function place(el, r) {
  Object.assign(el.style, {left:r.x + 'px', top:r.y + 'px', width:r.w + 'px', height:r.h + 'px'});
}

let rects = {block:blockRect(1, 1), ...gunnerRects(1, 1)};
let rotateDismissed = false;
function layout() {
  const W = window.innerWidth, H = window.innerHeight;
  renderer.setSize(W, H, false);
  rects = {block:blockRect(W, H), ...gunnerRects(W, H)};
  place($('frame'), rects.block);
  place($('gWin'), rects.win);
  place($('gScope'), rects.scope);
  place($('gTele'), rects.tele);
  placeTag();
  const mid = rects.block.y + rects.block.h / 2 + 'px';
  Object.assign($('prev').style, {left:Math.max(8, rects.block.x - 74) + 'px', top:mid});
  Object.assign($('next').style, {left:Math.min(W - 64, rects.block.x + rects.block.w + 18) + 'px', top:mid, right:'auto'});
  orbitCam.aspect = W / H;
  orbitCam.updateProjectionMatrix();
  $('rotate').hidden = !(H > W && !rotateDismissed);
}
window.addEventListener('resize', layout);
$('rotateOk').addEventListener('click', () => { rotateDismissed = true; layout(); });

/* ---------- station switching ---------- */
const icon = createOrientation($('orient'));

/* Popups: station switch and help. Close on the Close button or a tap outside the card. */
/** @param {string} id @param {boolean} open */
function popup(id, open) { $(id).hidden = !open; }
for (const el of document.querySelectorAll('.pop')) {
  el.addEventListener('click', (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    if (t === el || t.closest('[data-close]')) /** @type {HTMLElement} */ (el).hidden = true;
  });
}
$('helpBtn').addEventListener('click', () => popup('helpPop', true));
$('stBtn').addEventListener('click', () => {
  $('stList').innerHTML = STATIONS.map((s) =>
    `<button data-st="${s.id}" class="${s.id === game.station ? 'on' : ''}" ${s.ready ? '' : 'disabled'}>${s.label}${s.ready ? '' : '<small>coming</small>'}</button>`).join('');
  popup('stPop', true);
});
$('stList').addEventListener('click', (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest('button');
  if (!b || /** @type {HTMLButtonElement} */ (b).disabled) return;
  setStation(/** @type {StationId} */ (b.dataset.st));
  popup('stPop', false);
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
  $('stBtn').textContent = (STATIONS.find((s) => s.id === id)?.label || id) + ' ▾';
}

/* ---------- commander controls ---------- */
/** @param {number} step -1 left, +1 right */
function stepBlock(step) {
  game.commander.block = (game.commander.block + step + 6) % 6;
  const f = $('frame');
  f.classList.remove('blink');
  void f.offsetWidth; // restart the blink as the commander moves his head
  f.classList.add('blink');
}
$('prev').addEventListener('click', () => stepBlock(-1));
$('next').addEventListener('click', () => stepBlock(1));

const cmdTraverse = createHandle($('ovr'), 'x');

/* ---------- gunner controls ---------- */
const gunTraverse = createHandle($('gTrav'), 'x');
const gunElevate = createHandle($('gElev'), 'y');
$('gScope').insertAdjacentHTML('beforeend', buildReticle(TELESCOPE_FOV));

function renderWeapon() {
  $('gWeapon').dataset.w = game.gunner.weapon;
}
$('gWeapon').addEventListener('click', () => {
  game.gunner.weapon = game.gunner.weapon === 'main' ? 'coax' : 'main';
  renderWeapon();
});

/* Tap a sight to move your eye to the other one. */
$('gTele').insertAdjacentHTML('beforeend', buildReticle(M70_FOV));
function setSight(/** @type {GunnerSight} */ s) {
  game.gunner.sight = s;
  document.body.dataset.sight = s;
  $('gTag').textContent = s === 'periscope' ? 'M4A1 periscope · M38A2 1.44× · tap for M70' : 'M70 telescope 3× · tap for periscope';
  placeTag();
}
function placeTag() {
  const r = game.gunner.sight === 'periscope' ? rects.win : rects.tele;
  Object.assign($('gTag').style, {left:r.x + 'px', top:(r.y - 22) + 'px'});
}
for (const id of ['gWin', 'gScope']) $(id).addEventListener('click', () => setSight('telescope'));
$('gTele').addEventListener('click', () => setSight('periscope'));
/** @type {number|undefined} */
let toastTimer;
$('gFire').addEventListener('click', () => {
  const t = $('toast');
  t.textContent = 'Firing is not wired up yet';
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), 1600);
});

/* ---------- keyboard (desktop testing) ---------- */
/** @type {Set<string>} */
const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.key.toLowerCase());
  if (game.station === 'commander') {
    if (e.key === 'ArrowLeft' || e.key === ',' || e.key === '<') stepBlock(-1);
    if (e.key === 'ArrowRight' || e.key === '.' || e.key === '>') stepBlock(1);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
/** @param {string} neg @param {string} pos */
const keyAxis = (neg, pos) => (pos.split('').some((k) => keys.has(k)) ? 1 : 0) - (neg.split('').some((k) => keys.has(k)) ? 1 : 0);

/* ---------- turret drives ---------- */
/** @param {number} current @param {number} target @param {number} accel @param {number} dt */
const approach = (current, target, accel, dt) => current + Math.max(-accel * dt, Math.min(accel * dt, target - current));

/** @param {number} dt */
function updateTurret(dt) {
  const t = game.tank, st = game.station;
  // Traverse: the commander's override wins whenever it is deflected.
  const cmd = cmdTraverse.pointer != null ? cmdTraverse.value : st === 'commander' ? keyAxis('qa', 'ed') : 0;
  const gnr = gunTraverse.pointer != null ? gunTraverse.value : st === 'gunner' ? keyAxis('qa', 'ed') : 0;
  const trav = cmd !== 0 ? cmd : gnr;
  t.traverseRate = approach(t.traverseRate, curve(trav, 1.6) * TRAVERSE.maxRate, TRAVERSE.accel, dt);
  t.turretDeg = ((t.turretDeg + t.traverseRate * dt + 540) % 360) - 180;

  const elev = gunElevate.pointer != null ? gunElevate.value : st === 'gunner' ? keyAxis('s', 'w') : 0;
  t.elevateRate = approach(t.elevateRate, curve(elev, 2) * ELEVATE.maxRate, ELEVATE.accel, dt);
  t.gunDeg += t.elevateRate * dt;
  if (t.gunDeg <= GUN_LIMITS.min || t.gunDeg >= GUN_LIMITS.max) {
    t.gunDeg = Math.max(GUN_LIMITS.min, Math.min(GUN_LIMITS.max, t.gunDeg));
    t.elevateRate = 0;
  }
  drawHandle(cmdTraverse, cmdTraverse.pointer != null ? cmdTraverse.value : cmd);
  drawHandle(gunTraverse, gunTraverse.pointer != null ? gunTraverse.value : gnr);
  drawHandle(gunElevate, elev);
}

/* ---------- HUD text ---------- */
/** @param {number} deg */
const fmt3 = (deg) => String(Math.round(((deg % 360) + 360) % 360)).padStart(3, '0');
/** @param {number} deg */
const fmtEl = (deg) => (deg >= 0 ? '+' : '−') + Math.abs(deg).toFixed(1) + '°';

function updateHud() {
  const t = game.tank, c = game.commander;
  updateOrientation(icon, t.turretDeg, game.station === 'commander' ? c.block : null);
  $('blockName').textContent = `Block ${c.block + 1} of 6 · ${BLOCK_NAMES[c.block]}`;
  $('weaponName').textContent = game.gunner.weapon === 'main' ? '75 mm M3' : 'Coax .30 cal';
  $('turretRead').textContent = `Turret ${fmt3(t.turretDeg)}° · Gun ${fmtEl(t.gunDeg)}`;
  $('ovrRate').textContent = Math.abs(t.traverseRate) < 0.05 ? 'Override' : `${Math.abs(t.traverseRate).toFixed(0)}°/s ${t.traverseRate > 0 ? '▶' : '◀'}`;
  $('travRate').textContent = Math.abs(t.traverseRate) < 0.05 ? 'Traverse' : `${Math.abs(t.traverseRate).toFixed(0)}°/s ${t.traverseRate > 0 ? '▶' : '◀'}`;
  $('elevRate').textContent = fmtEl(t.gunDeg);
}

/* ---------- render ---------- */
/**
 * Render the scene from a mount into a screen rectangle.
 * @param {string} mountName @param {Rect} r @param {number} hfov degrees across the rect's width
 * @param {number} pitch extra pitch after the mount's own orientation, degrees
 */
function renderView(mountName, r, hfov, pitch) {
  const mount = rig.mounts[mountName];
  mount.getWorldPosition(eye.position);
  mount.getWorldQuaternion(eye.quaternion);
  eye.rotateX(pitch * D);
  eye.aspect = r.w / r.h;
  eye.fov = 2 * Math.atan(Math.tan(hfov / 2 * D) / eye.aspect) / D;
  eye.updateProjectionMatrix();
  const H = window.innerHeight;
  renderer.setScissorTest(true);
  renderer.setScissor(r.x, H - r.y - r.h, r.w, r.h);
  renderer.setViewport(r.x, H - r.y - r.h, r.w, r.h);
  renderer.clear();
  renderer.render(world.scene, eye);
  renderer.setScissorTest(false);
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
  if (game.station === 'commander') {
    renderView('commander' + game.commander.block, rects.block, BLOCK_HFOV, BLOCK_TILT);
  } else if (game.station === 'gunner') {
    if (game.gunner.sight === 'periscope') {
      // The periscope head is linked to the gun, so both views follow elevation.
      renderView('gunnerPeriscope', rects.win, PERISCOPE_HFOV, game.tank.gunDeg);
      renderView('gunnerPeriscope', rects.scope, TELESCOPE_FOV, game.tank.gunDeg);
    } else {
      renderView('gunnerTelescope', rects.tele, M70_FOV, 0); // mounted on the gun itself
    }
  } else {
    orbit.update();
    renderer.render(world.scene, orbitCam);
  }
  updateHud();
  requestAnimationFrame(frame);
}

layout();
renderWeapon();
setSight('periscope');
setStation('commander');
requestAnimationFrame(frame);
