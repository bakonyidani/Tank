// Single-player crew prototype. One Sherman, several stations that look at the same tank state:
// commander, gunner, driver, bow gunner and an outside view. This file wires the modules together:
// game state, screen layout, station switching, the per-frame update order and rendering.
// See docs/architecture.md for the map of modules.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {buildSherman} from './sherman.js';
import {createWorld, wreck, shadowBlob} from './world.js';
import {createOrientation, updateOrientation} from './orientation.js';
import {createHandle, drawHandle, curve} from './handle.js';
import {buildReticle} from './reticle.js';
import {createDriverControls} from './driver.js';
import {createEngine, stepDrivetrain, rpmOf} from './drivetrain.js';
import {createBowControls} from './bowgunner.js';
import {ROUNDS, MG_ROUNDS} from './ballistics.js';
import {createLoader, orderLoad, stepLoader, safetyOn, fireBreech} from './loader.js';
import {createMg, stepMg} from './mg.js';
import {createMap} from './map.js';
import {createCompass, setCompass} from './compass.js';
import {createShots} from './shots.js';
import {createFx} from './fx.js';
import {createHullMotion, stepHull, recoil} from './hullmotion.js';
import {touching, CRASH_SPEED} from './collide.js';
import {buildTrainingCourse, flatten, resetCourse, TRAINING_START, TRAINING_TERRAIN, TRENCHES, TRENCH_SPAN} from './training.js';
import {createTrenchState, stepTrench} from './trench.js';
import {buildBowRange, resetBowRange, updateBowRange, strikeBowTarget} from './bowrange.js';
import {score, POPUPS, ROAD_END} from './popups.js';
import {FLAT, heightAt, tiltAt} from './terrain.js';

const D = Math.PI / 180;
const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
/** Set an element's text only when it changes: writing the same text every frame still costs the browser work. */
const setText = (/** @type {string} */ id, /** @type {string} */ v) => { const el = $(id); if (el.textContent !== v) el.textContent = v; };

/** @typedef {'commander'|'gunner'|'driver'|'bowGunner'|'outside'} StationId */
/** @typedef {'main'|'coax'} Weapon */
/** @typedef {'periscope'|'telescope'} GunnerSight */

/**
 * @typedef {Object} TankState
 * @property {number} x
 * @property {number} z
 * @property {number} heading      degrees, clockwise from north
 * @property {number} yawRate      degrees per second, + is right
 * @property {number} turretDeg    traverse relative to hull, clockwise
 * @property {number} gunDeg       elevation, + up
 * @property {number} traverseRate current turret speed, deg/s, + clockwise
 * @property {number} elevateRate  current elevation speed, deg/s, + up
 * @property {number} speed        ground speed, m/s, + forward
 * @property {number} driveV       speed of the driven track(s), m/s: the drivetrain's side of things. Equals speed
 *                                 unless a track is broken
 * @property {boolean} brokenLeft   left track broken on a tank trap
 * @property {boolean} brokenRight  right track broken
 */

/**
 * @typedef {Object} Game
 * @property {StationId} station
 * @property {TankState} tank
 * @property {{block:number}} commander
 * @property {{weapon:Weapon, sight:GunnerSight}} gunner
 * @property {import('./driver.js').DriverState} driver
 * @property {import('./bowgunner.js').BowGunner} bowGunner
 * @property {ScenarioId} scenario
 */
/** @typedef {'range'|'training'|'bow'} ScenarioId */

/** @type {{id:StationId, label:string}[]} */
const STATIONS = [
  {id:'commander', label:'Commander'},
  {id:'gunner', label:'Gunner'},
  {id:'driver', label:'Driver'},
  {id:'bowGunner', label:'Bow gunner'},
  {id:'outside', label:'Outside'}
];

const BLOCK_HFOV = 70;      // cupola vision block, unity. Blocks are 60° apart, so neighbours overlap ~10°.
const BLOCK_TILT = -3;      // blocks look very slightly down
const PERISCOPE_HFOV = 50;  // gunner's M4A1 periscope, unity window
const TELESCOPE_FOV = 9;    // M38A2 telescope in the periscope: 1.44×, 9° true field
const M70_FOV = 12.3;       // M70 direct-sight telescope on the gun: 3×, 12°19′ true field
// On screen the two telescopes keep their true magnification ratio (3 / 1.44): the M38A2 circle shows its whole 9° field,
// and the M70 is drawn about twice as large per degree, so a phone shows the central part of its field.
const MAG = {m38:1.44, m70:3};
const DRIVER_HFOV = 60;     // driver's and bow gunner's M6 periscopes, unity
const GUN_LIMITS = {min:-10, max:25};
const TRAVERSE = {maxRate:24, accel:60}; // 360° in 15 s under power; hydraulic spool-up ~0.4 s
const ELEVATE = {maxRate:4, accel:20};   // hand-wheel elevation, deg/s

/** @type {Game} */
const game = {
  station:'commander',
  tank:{x:0, z:0, heading:0, yawRate:0, turretDeg:0, gunDeg:0, traverseRate:0, elevateRate:0, speed:0, driveV:0, brokenLeft:false, brokenRight:false},
  commander:{block:0},
  gunner:{weapon:'main', sight:'periscope'},
  driver:{gear:'N', throttle:0, clutch:false, leftBrake:0, rightBrake:0, fuel:0.85, starter:false, running:false, rpm:0, speed:0, odo:0},
  bowGunner:{trav:0, elev:0, firing:false, reloading:false, flash:0},
  scenario:'range'
};

/* ---------- three.js setup ---------- */
const canvas = /** @type {HTMLCanvasElement} */ ($('gl'));
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true, stencil:true}); // stencil: trench holes
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setClearColor(0x000000, 0);
renderer.autoClear = false;

const world = createWorld();
// Driver training course: built once, shown only in that scenario. Solid things and posts to flatten.
const course = buildTrainingCourse();
course.group.visible = false;
world.scene.add(course.group);
// Bow gunner's range: a road the tank drives by itself, with pop-up soldiers either side.
const bowRange = buildBowRange();
bowRange.group.visible = false;
world.scene.add(bowRange.group);
const rig = buildSherman();
world.scene.add(rig.root);
// Own tank's contact shadow: follows position and heading on the ground, not the hull's rocking.
const ownShadow = shadowBlob(3.6, 7.2);
world.scene.add(ownShadow);

const eye = new THREE.PerspectiveCamera(30, 3, 0.03, 6000);
const orbitCam = new THREE.PerspectiveCamera(45, 1, 0.1, 6000);
orbitCam.position.set(-9, 5, -10);
const orbit = new OrbitControls(orbitCam, canvas);
orbit.enableDamping = true;
orbit.minDistance = 5;
orbit.maxDistance = 60;
orbit.maxPolarAngle = 88 * D;
orbit.enabled = false;

const hull = createHullMotion();
/** Gun elevation in the turret: the gunner's setting plus the stabilizer's correction, within the mount's stops. */
const gunInTurret = () => Math.max(GUN_LIMITS.min, Math.min(GUN_LIMITS.max, game.tank.gunDeg + hull.stab));

/** Trench crossing state (training course). */
const trench = createTrenchState();
/** Ground of the current scenario (flat on the range, hills on the training course). */
let terrain = FLAT;
/** How the ground under the tank tilts it: refreshed every frame, never reallocated. */
const tilt = {y:0, pitch:0, roll:0, grade:0};
const groundAt = (/** @type {number} */ x, /** @type {number} */ z) => heightAt(terrain, x, z);

/** The hull sits on the ground under it, tilted to match, with the suspension's own motion on top. @param {TankState} t */
function applyTank(t) {
  tiltAt(terrain, t.x, t.z, t.heading, tilt);
  // Tipped into a trench: the hull pivots on the lip, centre down and a little back, end on the floor.
  const tip = trench.tip * trench.tipDir, drop = trench.tipS * Math.sin(trench.tip), back = trench.tipS * (1 - Math.cos(trench.tip)) * trench.tipDir;
  rig.root.position.set(t.x - Math.sin(t.heading * D) * back, tilt.y + hull.heave - drop, t.z + Math.cos(t.heading * D) * back);
  rig.root.rotation.set(tilt.pitch - tip + hull.pitch * D, -t.heading * D, tilt.roll + hull.roll * D, 'YXZ');
  rig.turret.rotation.y = -t.turretDeg * D;
  rig.gun.rotation.x = gunInTurret() * D;
  rig.bowMg.rotation.set(game.bowGunner.elev * D, -game.bowGunner.trav * D, 0, 'YXZ');
  rig.root.updateMatrixWorld(true);
  ownShadow.position.set(t.x, tilt.y + 0.05, t.z);
  ownShadow.rotation.set(tilt.pitch, -t.heading * D, tilt.roll, 'YXZ');
}

/* ---------- layout ---------- */
/** @typedef {{x:number, y:number, w:number, h:number}} Rect  CSS pixels, origin top left */

/** Commander: one wide vision-block slit, centred. @param {number} W @param {number} H @returns {Rect} */
function blockRect(W, H) {
  const ratio = 3;
  if (full) { const w = Math.min(W, H * ratio), h = Math.round(w / ratio); return {x:Math.round((W - w) / 2), y:Math.round((H - h) / 2), w, h}; }
  const top = 20;
  const w = Math.round(Math.min(W * 0.7, (H - top - 90) * ratio, 1100));
  const h = Math.round(w / ratio);
  return {x:Math.round((W - w) / 2), y:top, w, h};
}

/**
 * Gunner: unity periscope window on the left, telescope circle (right eye) beside it.
 * Leaves the left edge for the elevation handle and the bottom for the other controls.
 * In telescope mode the M70 gets one big circle in the same area.
 * @param {number} W @param {number} H @returns {{win:Rect, scope:Rect, tele:Rect}}
 */
function gunnerRects(W, H) {
  // Normal: clear of the orientation icon and thumb controls. Fullscreen: the whole screen, controls float on top.
  const x0 = full ? 0 : 124, x1 = full ? W : W - 16, y0 = full ? 0 : 54, y1 = full ? H : H - 78, gap = full ? 6 : 14;
  const aw = x1 - x0, ah = y1 - y0;
  const d = Math.round(Math.min(ah, aw * 0.4));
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

/** Driver: wide M6 periscope slit at the top, levers at the edges, gear/throttle/dials along the bottom. @param {number} W @param {number} H @returns {Rect} */
function driverRect(W, H) {
  if (full) { const w = Math.min(W, H * 3), h = Math.round(w / 3); return {x:Math.round((W - w) / 2), y:Math.round((H - h) / 2), w, h}; }
  const top = 54, bottom = Math.min(H * 0.25, 100) + 22;
  const w = Math.round(Math.min(W - 2 * 156, (H - top - bottom) * 3)); // clear of the levers and throttle
  const h = Math.round(w / 3);
  return {x:Math.round((W - w) / 2), y:top + Math.round((H - top - bottom - h) / 2), w, h};
}

/** Fullscreen mode: sights as big as the screen allows, controls overlaid. Double-tap the orientation icon. */
let full = false;
/** Bow gunner: the same M6 periscope, high and wide; only the aim pad sits below it. @param {number} W @param {number} H @returns {Rect} */
function bowRect(W, H) {
  if (full) return driverRect(W, H);
  const top = 16, bottom = 148;
  const w = Math.round(Math.min(W - 2 * 130, (H - top - bottom) * 3));
  return {x:Math.round((W - w) / 2), y:top, w, h:Math.round(w / 3)};
}

let rects = {block:blockRect(1, 1), ...gunnerRects(1, 1), drv:driverRect(1, 1), bow:bowRect(1, 1)};
let m70Fov = M70_FOV; // the part of the M70's field that fits on screen
let rotateDismissed = false;
function layout() {
  const W = window.innerWidth, H = window.innerHeight;
  renderer.setSize(W, H, false);
  rects = {block:blockRect(W, H), ...gunnerRects(W, H), drv:driverRect(W, H), bow:bowRect(W, H)};
  const pxPerDeg38 = rects.scope.w / TELESCOPE_FOV;
  m70Fov = Math.min(M70_FOV, rects.tele.w / (pxPerDeg38 * MAG.m70 / MAG.m38));
  $('gTele').innerHTML = buildReticle(m70Fov);
  place($('dWin'), rects.drv);
  place($('bWin'), rects.bow);
  place($('frame'), rects.block);
  place($('gWin'), rects.win);
  place($('gScope'), rects.scope);
  place($('gTele'), rects.tele);
  // The block now sits high, so keep the ‹ › buttons below the orientation icon.
  const orientBottom = $('orient').getBoundingClientRect().bottom;
  // The right one also clears the compass under the help button.
  const compassBottom = $('cCompass').getBoundingClientRect().bottom + 56; // the buttons are centred on mid
  const mid = Math.max(rects.block.y + rects.block.h / 2, orientBottom + 46, compassBottom) + 'px';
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
/** Station picker: the orientation icon opens it. */
function openStations() {
  // On the bow gunner's range the others have nothing to do: the tank drives itself.
  const list = game.scenario === 'bow' ? STATIONS.filter((s) => s.id === 'bowGunner' || s.id === 'outside') : STATIONS;
  $('stList').innerHTML = list.map((s) =>
    `<button data-st="${s.id}" class="${s.id === game.station ? 'on' : ''}">${s.label}</button>`).join('');
  popup('stPop', true);
}
/** @param {boolean} on */
function setFull(on) {
  full = on;
  document.body.toggleAttribute('data-full', on);
  layout();
  showToast(on ? 'Fullscreen: double-tap the icon to go back' : 'Normal view');
  // Also ask the browser for real fullscreen where it is allowed; inside the Claude app it usually is not.
  try {
    if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  } catch { /* not available */ }
}
// One tap opens the station picker, a double tap toggles fullscreen. Wait a moment to tell them apart.
/** @type {number|undefined} */
let tapTimer;
$('orient').addEventListener('click', () => {
  if (tapTimer !== undefined) { clearTimeout(tapTimer); tapTimer = undefined; setFull(!full); return; }
  tapTimer = window.setTimeout(() => { tapTimer = undefined; openStations(); }, 280);
});
$('orient').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') openStations();
  if (e.key === 'f') setFull(!full);
});
/* Main menu: reached from the station picker. The game stands still while it is open. */
$('menuBtn').addEventListener('click', () => { popup('stPop', false); popup('menuPop', true); });
$('menuHelp').addEventListener('click', () => { popup('menuPop', false); popup('helpPop', true); });
$('menuResume').addEventListener('click', () => popup('menuPop', false));
for (const b of document.querySelectorAll('#menuPop [data-scenario]')) {
  b.addEventListener('click', () => { startScenario(/** @type {ScenarioId} */ (/** @type {HTMLElement} */ (b).dataset.scenario)); popup('menuPop', false); });
}
/**
 * Start a scenario from scratch: tank back at its start, stopped, engine off, in neutral.
 * Firing range: the test field with its targets, at the commander's seat. Driver training: the course
 * instead of the range, at the driver's seat. Bow gun range: at the bow gunner's, the tank drives itself.
 * @param {ScenarioId} id
 */
function startScenario(id) {
  game.scenario = id;
  const training = id === 'training', bow = id === 'bow';
  world.props.visible = id === 'range';
  bowRange.group.visible = bow;
  $('bScore').hidden = !bow;
  popup('bowDone', false);
  if (bow) {
    // A new run: new targets, full belts, gun straight ahead.
    resetBowRange(bowRange);
    Object.assign(loader, createLoader(0.5));
    Object.assign(game.bowGunner, {trav:0, elev:0, firing:false, reloading:false, flash:0});
    renderLoad();
  }
  if (mapOpen) setMap(false);
  course.group.visible = training;
  // The range targets can only be hit on the range.
  world.targets.length = 0;
  if (id === 'range') world.targets.push(...rangeTargets);
  shots.targetsChanged();
  resetCourse(course);
  Object.assign(trench, createTrenchState());
  terrain = training ? TRAINING_TERRAIN : FLAT;
  const start = training ? TRAINING_START : {x:0, z:0, heading:bow ? bowRange.startHeading : 0};
  Object.assign(game.tank, start, {brokenLeft:false, brokenRight:false, driveV:0, yawRate:0, speed:0, turretDeg:0, gunDeg:0, traverseRate:0, elevateRate:0});
  Object.assign(engine, createEngine(), {fuel:engine.fuel});
  Object.assign(game.driver, {gear:'N', throttle:0, clutch:false, starter:false, running:false, rpm:0, speed:0});
  Object.assign(hull, createHullMotion());
  setStation(training ? 'driver' : bow ? 'bowGunner' : 'commander');
  followTank(true);
  showToast(training ? 'Driver training: start the engine (N, hold START) and drive up the marked track.'
    : bow ? 'The driver is moving off. Targets pop up left and right: knock them down.' : 'Firing range', 5000);
}
/** True while the main menu is up: the simulation does not advance. */
function paused() { return !$('menuPop').hidden; }
$('stList').addEventListener('click', (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest('button');
  if (!b) return;
  setStation(/** @type {StationId} */ (b.dataset.st));
  popup('stPop', false);
});

const lastFollow = {x:0, z:0, y:0};
/** Keep the outside camera on the tank as it drives. @param {boolean} reset */
function followTank(reset) {
  const t = game.tank;
  if (!reset) {
    orbitCam.position.x += t.x - lastFollow.x;
    orbitCam.position.z += t.z - lastFollow.z;
  }
  const y = groundAt(t.x, t.z);
  if (!reset) orbitCam.position.y += y - lastFollow.y;
  else orbitCam.position.set(t.x - Math.sin(t.heading * D) * 12 - 6, y + 5, t.z + Math.cos(t.heading * D) * 12);
  orbit.target.set(t.x, 1.5 + y, t.z);
  lastFollow.x = t.x; lastFollow.z = t.z; lastFollow.y = y;
}

/** @param {StationId} id */
function setStation(id) {
  game.station = id;
  document.body.dataset.station = id;
  orbit.enabled = id === 'outside';
  if (id === 'outside') followTank(true);
  $('orient').setAttribute('aria-label', `Crew station: ${STATIONS.find((s) => s.id === id)?.label || id}. Tap to switch`);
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
/* Map: the commander puts his head down from the cupola to the map board. */
const cComp = createCompass($('cCompass'), 'Hull compass');
const dComp = createCompass($('dCompass'), 'Hull compass');
const map = createMap(/** @type {HTMLCanvasElement} */ ($('map')), world.map, () => game.tank);
let mapOpen = false;
/** @param {boolean} on */
function setMap(on) {
  mapOpen = on;
  $('mapWrap').hidden = !on;
  document.body.toggleAttribute('data-map', on);
  $('mapBtn').setAttribute('aria-pressed', String(on));
  $('mapBtn').textContent = on ? 'CUPOLA' : 'MAP';
  if (on) { map.resize(); map.centre(); }
}
$('mapBtn').addEventListener('click', () => setMap(!mapOpen));
onFlip($('mapPencil'), () => {
  const on = $('mapPencil').getAttribute('aria-pressed') !== 'true';
  $('mapPencil').setAttribute('aria-pressed', String(on));
  map.setPencil(on);
});
$('mapClear').addEventListener('click', () => map.clear());
$('mapCentre').addEventListener('click', () => map.centre());
window.addEventListener('resize', () => { if (mapOpen) map.resize(); });

$('prev').addEventListener('click', () => stepBlock(-1));
$('next').addEventListener('click', () => stepBlock(1));

const cmdTraverse = createHandle($('ovr'), 'x');

/* ---------- gunner controls ---------- */
const gunTraverse = createHandle($('gTrav'), 'x');
const gunElevate = createHandle($('gElev'), 'y');
$('gScope').insertAdjacentHTML('beforeend', buildReticle(TELESCOPE_FOV));

function renderWeapon() {
  $('gWeapon').dataset.pos = game.gunner.weapon === 'main' ? 't' : 'b';
}
/**
 * Switches flip the moment a finger lands anywhere on them (keyboard Enter/Space still works).
 * @param {HTMLElement} el @param {() => void} flip
 */
function onFlip(el, flip) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); flip(); });
  el.addEventListener('click', (e) => { if (e.detail === 0) flip(); });
}
onFlip($('gWeapon'), () => {
  game.gunner.weapon = game.gunner.weapon === 'main' ? 'coax' : 'main';
  renderWeapon();
});

/* Tap a sight to move your eye to the other one. */
function setSight(/** @type {GunnerSight} */ s) {
  game.gunner.sight = s;
  document.body.dataset.sight = s;
}

for (const id of ['gWin', 'gScope']) $(id).addEventListener('click', () => setSight('telescope'));
$('gTele').addEventListener('click', () => setSight('periscope'));

/** @type {number|undefined} */
let toastTimer;
/** @param {string} msg @param {number} [ms] how long it shows */
function showToast(msg, ms = 1800) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- guns ---------- */
// The firing vector comes straight from each muzzle's world orientation, so hull heading and tilt
// (rocking now, terrain later), turret traverse and gun elevation are all in it. The tank's own motion is
// added to the round's.
const fx = createFx(world.scene);
/** Blast radius (m) against the soft trucks. HE: a 75 mm burst this close wrecks one. AP: only its small filler. */
const BLAST = {he:6, ap:1.5};
const hitLocal = new THREE.Vector3(), wreckCentre = new THREE.Vector3();

/** Wreck a target and set it burning. @param {import('./world.js').Target} t */
function destroy(t) {
  wreck(t);
  t.box.getCenter(wreckCentre).applyMatrix4(t.group.matrixWorld);
  fx.fire([wreckCentre.x, t.kind === 'tank' ? 1.6 : 0.8, wreckCentre.z], t.kind === 'tank' ? 4 : 3);
}

/** @param {import('./shots.js').Impact} hit */
function onImpact(hit) {
  const id = hit.round.id;
  // Small arms: a puff of dust; only the pop-up soldiers fall to them.
  if (id === 'ball' || id === 'tracer') {
    fx.puff(hit.point);
    if (hit.target?.kind === 'soldier' && strikeBowTarget(bowRange, hit.target)) syncBowTargets();
    return;
  }
  fx.burst(hit.point, id === 'he' ? 1 : 0.35);
  /** @type {string[]} */
  const said = [];
  const tg = hit.target;
  if (tg) said.push(`hit the ${tg.kind} at ${tg.dist} m`);
  // AP: a direct hit kills a tank (the range hulks are thin enough for the M61 at any range here) or a truck.
  if (id === 'ap' && tg?.alive) { destroy(tg); said.push(`${tg.kind} destroyed`); }
  if (id === 'he' && tg?.kind === 'tank') said.push('HE does nothing to armour');
  const r = id === 'ap' ? BLAST.ap : BLAST.he;
  for (const t of world.targets) {
    if (t.kind !== 'truck' || !t.alive) continue;
    const d = t.box.distanceToPoint(hitLocal.fromArray(hit.point).applyMatrix4(t.inv));
    if (d > r) continue;
    destroy(t);
    said.push(`truck at ${t.dist} m destroyed${d >= 0.5 ? ` (burst ${d.toFixed(1)} m away)` : ''}`);
  }
  const head = `${hit.round.name}: ${Math.round(hit.range)} m · ${hit.t.toFixed(2)} s · ${Math.round(hit.v)} m/s`;
  showToast(said.length ? `${head} · ${said.join(' · ')}` : head, said.length ? 5000 : 4000);
}
const shots = createShots(world.scene, world.targets, onImpact, groundAt);
const rangeTargets = [...world.targets];

/* ---------- bow gunner's range ---------- */
/** Only the pop-ups standing up can be hit. */
function syncBowTargets() {
  world.targets.length = 0;
  for (let i = 0; i < bowRange.popups.length; i++) if (bowRange.popups[i].state === 'up') world.targets.push(bowRange.targets[i]);
  shots.targetsChanged();
}
const bowScore = {hits:0, shown:0};
/** Drive the tank along the road and work the targets. @param {number} dt */
function updateBowScenario(dt) {
  const t = game.tank, d = bowRange.drive;
  if (updateBowRange(bowRange, dt, t)) syncBowTargets();
  stepHull(hull, t.speed, d.accel, t.turretDeg, dt);
  game.driver.speed = t.speed;
  game.driver.odo += t.speed * dt / 1609.34;
  score(bowRange.popups, bowScore);
  setText('bScore', `Hits ${bowScore.hits} / ${bowScore.shown}`);
  if (bowRange.finished || d.u <= ROAD_END || d.v > 0) return;
  bowRange.finished = true;
  setText('bowDoneHits', `${bowScore.hits} of ${POPUPS} targets down`);
  setText('bowDoneRounds', bowRange.rounds === 0 ? 'No rounds fired.'
    : `${bowRange.rounds} rounds fired${bowScore.hits ? `, ${Math.round(bowRange.rounds / bowScore.hits)} for each hit` : ''}.`);
  popup('bowDone', true);
}
$('bowAgain').addEventListener('click', () => startScenario('bow'));
$('bowMenu').addEventListener('click', () => { popup('bowDone', false); popup('menuPop', true); });

const muzzlePos = new THREE.Vector3(), muzzleDir = new THREE.Vector3(), muzzleQuat = new THREE.Quaternion();
/** The last muzzle position as an array, reused for the flash effects (no garbage per round). */
const muzzleAt = [0, 0, 0];
/**
 * Send a round out of a muzzle, with an optional small spread (radians, right and up).
 * @param {import('./ballistics.js').Round} round @param {string} mountName @param {number} [sx] @param {number} [sy]
 */
function launch(round, mountName, sx = 0, sy = 0) {
  const m = rig.mounts[mountName];
  m.getWorldPosition(muzzlePos);
  m.getWorldQuaternion(muzzleQuat);
  muzzleDir.set(sx, sy, -1).normalize().applyQuaternion(muzzleQuat);
  muzzlePos.toArray(muzzleAt);
  const t = game.tank, v = round.v0;
  shots.fire(round, muzzlePos.x, muzzlePos.y, muzzlePos.z,
    muzzleDir.x * v + Math.sin(t.heading * D) * t.speed, muzzleDir.y * v, muzzleDir.z * v - Math.cos(t.heading * D) * t.speed);
}

/* Loader and main gun. Starts unloaded with the safety off, half AP and half HE. */
const loader = createLoader(0.5);
function fireMainGun() {
  if (safetyOn(loader)) { showToast('Loading: the loader has the safety on'); return; }
  const r = fireBreech(loader);
  if (!r) { showToast('Not loaded'); return; }
  launch(ROUNDS[r], 'gunMuzzle');
  fx.muzzleFlash(muzzleAt);
  recoil(hull, game.tank.turretDeg);
}

/* Machine guns: the coax fires while the gunner holds FIRE with the switch on COAX; the bow gun while its pad is held.
   Each runs off a 250-round belt; the loader changes the coax belt, the bow gunner his own. */
const coax = createMg(), bowMg = createMg();
let coaxTrigger = false;
const coaxShoot = (/** @type {boolean} */ tracer, /** @type {number} */ sx, /** @type {number} */ sy) => {
  loader.coax--;
  launch(tracer ? MG_ROUNDS.tracer : MG_ROUNDS.ball, 'coaxMuzzle', sx, sy);
  fx.mgFlash(muzzleAt);
};
const bowShoot = (/** @type {boolean} */ tracer, /** @type {number} */ sx, /** @type {number} */ sy) => {
  loader.bow--;
  if (!bowRange.finished) bowRange.rounds++;
  launch(tracer ? MG_ROUNDS.tracer : MG_ROUNDS.ball, 'bowMgMuzzle', sx, sy);
  fx.mgFlash(muzzleAt);
  game.bowGunner.flash = 0.05; // the glow under the periscope
};
const coaxAmmo = () => loader.coax > 0 && loader.coaxReload === 0;
const bowAmmo = () => loader.bow > 0 && loader.bowReload === 0;
/** @param {number} dt */
function updateGuns(dt) {
  const done = stepLoader(loader, dt);
  if (done.bow && game.station === 'bowGunner') showToast('Belt in');
  game.bowGunner.reloading = loader.bowReload > 0;
  game.bowGunner.flash = Math.max(0, game.bowGunner.flash - dt);
  stepMg(coax, coaxTrigger && game.gunner.weapon === 'coax', dt, coaxAmmo, coaxShoot);
  stepMg(bowMg, game.bowGunner.firing && !game.bowGunner.reloading, dt, bowAmmo, bowShoot);
}

const fireBtn = $('gFire');
fireBtn.addEventListener('pointerdown', (e) => {
  fireBtn.setPointerCapture(e.pointerId);
  fireBtn.classList.add('on');
  if (game.gunner.weapon === 'main') fireMainGun(); else coaxTrigger = true;
});
for (const ev of ['pointerup', 'pointercancel']) fireBtn.addEventListener(ev, () => { coaxTrigger = false; fireBtn.classList.remove('on'); });

/* Commander's loading orders. */
function renderLoad() {
  $('cSel').dataset.pos = loader.select === 'ap' ? 't' : 'b';
  $('cAuto').setAttribute('aria-pressed', String(loader.auto));
}
onFlip($('cSel'), () => { loader.select = loader.select === 'ap' ? 'he' : 'ap'; renderLoad(); });
onFlip($('cAuto'), () => {
  loader.auto = !loader.auto;
  renderLoad();
  if (loader.auto && !loader.breech && !loader.loading) orderLoad(loader); // AUTO also starts a load if the gun is empty
});
$('cLoadBtn').addEventListener('click', () => { const why = orderLoad(loader); if (why) showToast(why); });
/** Ammo counts, loader state and the gunner's ready light. */
function updateLoadHud() {
  const l = loader, set = setText;
  set('nAp', String(l.ammo.ap));
  set('nHe', String(l.ammo.he));
  set('nBox', String(l.boxes));
  const state = l.loading ? `Loading ${l.loading.type.toUpperCase()} ${Math.ceil(l.loading.left)}s`
    : l.coaxReload > 0 ? `Coax belt ${Math.ceil(l.coaxReload)}s${l.pending ? ', then load' : ''}`
    : l.breech ? `${l.breech.toUpperCase()} up` : 'Empty';
  set('cState', state);
  // Gunner: just the light, no round type. The crew has to say what is up.
  const lamp = $('gLamp');
  const s = l.loading ? 'loading' : l.breech ? 'ready' : 'empty';
  if (lamp.dataset.s !== s) lamp.dataset.s = s;
  set('bBox', `Boxes ${l.boxes}`);
  // Banners: the commander sees what the loader is doing, the bow gunner his own belt change.
  const busy = l.loading ? `LOADER: LOADING ${l.loading.type.toUpperCase()} · ${Math.ceil(l.loading.left)} s`
    : l.coaxReload > 0 ? `LOADER: CHANGING COAX BELT · ${Math.ceil(l.coaxReload)} s${l.pending ? ' · THEN LOADS' : ''}` : '';
  set('cInfo', busy);
  $('cInfo').hidden = !busy;
  const belt = l.bowReload > 0 ? `CHANGING BELT · ${Math.ceil(l.bowReload)} s` : l.bow === 0 ? 'OUT OF AMMUNITION' : '';
  set('bInfo', belt);
  $('bInfo').hidden = !belt;
}

/* ---------- driver controls and driving ---------- */
/** M4 controlled differential: one lever fully back turns about a fixed ~9.4 m (31 ft) radius. */
const STEER = {minRadius:9.4, scrub:0.15, lag:0.25};
const leftLever = createHandle($('dLeft'), 'y', 'pull');
const rightLever = createHandle($('dRight'), 'y', 'pull');
const driverCtl = createDriverControls(game.driver, showToast);

const engine = createEngine();
const bowCtl = createBowControls(game.bowGunner);

/** Centre to centre of the tracks, m (83 in). The hull pivots about one track when the other is broken. */
const TRACK_GAUGE = 2.11;
/** A broken track dragging on the ground, as extra resistance in g. */
const BROKEN_DRAG = 0.12;
/** Reused every frame: drivetrain input and the hull's place before this step's move. */
const driveIn = {gear:'N', clutch:false, throttle:0, brake:0, starter:false, grade:0, drag:0};
const before = {x:0, z:0, heading:0};

/** Powertrain and hull movement. Runs whatever station you are at. @param {number} dt */
function updateDrive(dt) {
  if (game.scenario === 'bow') { updateBowScenario(dt); return; } // the range's own driver
  const dv = game.driver, t = game.tank;
  dv.leftBrake = leftLever.value;
  dv.rightBrake = rightLever.value;
  // Controlled differential: what both levers pull together is plain braking; the difference
  // brakes one side of the differential, which slows that track and speeds the other.
  // Full pull on one lever gives the fixed minimum radius; the steering brakes also scrub speed.
  const both = Math.min(dv.leftBrake, dv.rightBrake);
  const steer = dv.rightBrake - dv.leftBrake; // + turns right
  const brake = both + STEER.scrub * Math.abs(steer);
  // Slope along the hull from where it stands now; a broken track drags along and scrubs speed.
  tiltAt(terrain, t.x, t.z, t.heading, tilt);
  const oneTrack = t.brokenLeft !== t.brokenRight, noTrack = t.brokenLeft && t.brokenRight;
  driveIn.gear = dv.gear; driveIn.clutch = dv.clutch; driveIn.throttle = dv.throttle; driveIn.starter = dv.starter;
  driveIn.brake = oneTrack ? both : brake; driveIn.grade = tilt.grade; driveIn.drag = oneTrack ? BROKEN_DRAG : 0;
  const r = stepDrivetrain(engine, driveIn, t.driveV, dt);
  // Both tracks broken, or nose down in a trench: nothing moves, whatever the engine does.
  t.driveV = noTrack || trench.stuck ? 0 : r.v;
  // One track broken: the good one still drives and the hull pivots about the broken one, which just
  // drags. The centre moves at half the good track's speed and the levers cannot steer.
  const v = oneTrack ? t.driveV / 2 : t.driveV;
  const accel = (v - t.speed) / Math.max(dt, 1e-3);
  t.speed = v;
  stepHull(hull, t.speed, accel, t.turretDeg, dt);
  // No neutral steer: with the tank stopped the levers only brake. In reverse the nose swings the other way.
  const yawTarget = oneTrack ? (t.brokenLeft ? -1 : 1) * t.driveV / TRACK_GAUGE / D : steer * t.speed / STEER.minRadius / D;
  t.yawRate += (yawTarget - t.yawRate) * Math.min(1, dt / STEER.lag);
  before.x = t.x; before.z = t.z; before.heading = t.heading;
  t.heading = (t.heading + t.yawRate * dt + 360) % 360;
  t.x += Math.sin(t.heading * D) * t.speed * dt;
  t.z -= Math.cos(t.heading * D) * t.speed * dt;
  if (game.scenario === 'training') {
    collide(before);
    crossTrenches(t.speed * dt);
    if (trench.stuck) trench.tip += (trench.tipTarget - trench.tip) * Math.min(1, dt * 3); // falls in over about a second
  }
  dv.running = engine.running;
  dv.rpm = rpmOf(engine);
  dv.speed = t.speed;
  dv.fuel = engine.fuel;
  dv.odo += Math.abs(t.speed) * dt / 1609.34; // miles, like the M4's speedometer
  if (r.event === 'stall') showToast('Engine stalled. Shift to N and hold START.');
  if (r.event === 'start') showToast('Engine running');
  if (r.event === 'empty') showToast('Out of fuel');
}

/**
 * Tank against the course. Posts fold under the tracks. A building stops the tank dead where it was a
 * moment before: we cannot knock buildings down. Above a walking pace that is a crash: the hull pitches
 * hard and, unless the clutch is in, the engine stalls. Slower, it is a bump, and the engine still
 * stalls against the wall if the clutch is out. A tank trap breaks the track on the side that met it;
 * the engine keeps running and the other track still drives.
 * @param {{x:number, z:number, heading:number}} before position at the start of this step
 */
function collide(before) {
  const t = game.tank;
  const hit = touching(t, course.obstacles);
  for (const o of hit.crushed) {
    o.hit = true;
    const m = course.meshes.get(o);
    if (m) flatten(m, t.heading, t.speed);
  }
  if (hit.trap && !hit.solid && Math.abs(t.speed) > 0.05) {
    const v = t.speed, h = hit.trap;
    t.x = before.x; t.z = before.z; t.heading = before.heading;
    t.speed = 0; t.driveV = 0; t.yawRate = 0;
    // Which side met it: the trap's centre across the hull (+ is right).
    const a = t.heading * D, across = (h.x - t.x) * Math.cos(a) + (h.z - t.z) * Math.sin(a);
    const right = across > 0;
    const already = right ? t.brokenRight : t.brokenLeft;
    if (right) t.brokenRight = true; else t.brokenLeft = true;
    hull.pitchV -= Math.sign(v) * Math.min(40, 7 * Math.abs(v));
    hull.rollV += (right ? -1 : 1) * Math.min(20, 4 * Math.abs(v));
    // The trap stays where it is, but the same one does not break a second track.
    h.hit = true;
    if (!already) {
      const both = t.brokenLeft && t.brokenRight;
      showToast(both ? `Both tracks broken: the tank cannot move. Menu, Driver training to start again.`
        : `${right ? 'Right' : 'Left'} track broken on a ${h.name}. The ${right ? 'left' : 'right'} track still drives: the tank can only pivot.`, 8000);
    }
    return;
  }
  if (!hit.solid) return;
  const v = t.speed;
  t.x = before.x; t.z = before.z; t.heading = before.heading;
  t.speed = 0; t.driveV = 0;
  t.yawRate = 0;
  const stall = engine.running && !game.driver.clutch && game.driver.gear !== 'N';
  if (stall) { engine.running = false; engine.omega = 0; }
  const mph = Math.abs(v) * 2.237;
  if (Math.abs(v) > CRASH_SPEED) {
    // Thrown forward (or back) on the suspension: the nose dives into the wall and the hull rocks back.
    hull.pitchV -= Math.sign(v) * Math.min(60, 9 * Math.abs(v));
    hull.heaveV -= Math.min(0.6, 0.08 * Math.abs(v));
    showToast(`CRASH into the ${hit.solid.name} at ${mph.toFixed(0)} mph.${stall ? ' Engine stalled.' : ''}`, 5000);
  } else if (Math.abs(v) > 0.05) {
    showToast(`Bumped the ${hit.solid.name}.${stall ? ' Engine stalled.' : ''}`);
  }
}

/**
 * Trenches: a narrow one dips the nose going in and lurches the hull climbing out. A wide one swallows the
 * front: the tank tips in, the engine stalls and it is stuck for good.
 * @param {number} ds metres moved along the heading this step
 */
function crossTrenches(ds) {
  const t = game.tank;
  const ev = stepTrench(trench, TRENCHES, t.x, t.z, t.heading, ds, TRENCH_SPAN);
  if (!ev) return;
  const dir = Math.sign(ds);
  if (ev === 'dip') hull.pitchV -= dir * Math.min(14, 4 + 3 * Math.abs(t.speed));
  if (ev === 'climb') { hull.pitchV += dir * Math.min(18, 6 + 3 * Math.abs(t.speed)); t.driveV *= 0.85; }
  if (ev === 'tip') {
    const trWidth = TRENCHES[trench.gap].width;
    t.speed = 0; t.driveV = 0; t.yawRate = 0;
    const stall = engine.running;
    if (stall) { engine.running = false; engine.omega = 0; }
    hull.heaveV -= 0.4;
    showToast(`${dir > 0 ? 'Nose' : 'Tail'} first into a ${trWidth.toFixed(1)} m trench: too wide to bridge (2.3 m at most). Stuck${stall ? ', engine stalled' : ''}. Menu, Driver training to start again.`, 9000);
  }
}

function updateDriverControls() {
  drawHandle(leftLever, leftLever.value);
  drawHandle(rightLever, rightLever.value);
  driverCtl.update();
}

/* ---------- keyboard (desktop testing) ---------- */
/** @type {Set<string>} */
const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.key.toLowerCase());
  if (game.station === 'gunner' && e.key === ' ' && !e.repeat) { if (game.gunner.weapon === 'main') fireMainGun(); else coaxTrigger = true; }
  if (game.station === 'commander') {
    if (e.key === 'ArrowLeft' || e.key === ',' || e.key === '<') stepBlock(-1);
    if (e.key === 'ArrowRight' || e.key === '.' || e.key === '>') stepBlock(1);
  }
});
window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); if (e.key === ' ') coaxTrigger = false; });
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
  // Power traverse is dead while the loader holds the safety.
  const trav = safetyOn(loader) ? 0 : cmd !== 0 ? cmd : gnr;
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
const fmtEl = (deg) => (deg >= 0 ? '+' : '−') + Math.abs(deg).toFixed(1) + '°';

function updateHud() {
  const t = game.tank, c = game.commander;
  const st = game.station;
  updateOrientation(icon, t.turretDeg, st === 'commander' ? c.block : null);
  const locked = safetyOn(loader);
  const rate = Math.abs(t.traverseRate) < 0.05 ? '' : `${Math.abs(t.traverseRate).toFixed(0)}°/s ${t.traverseRate > 0 ? '▶' : '◀'}`;
  setText('ovrRate', locked ? 'Locked: loading' : rate || 'Override');
  setText('travRate', locked ? 'Locked: loading' : rate || 'Traverse');
  updateLoadHud();
  setText('elevRate', fmtEl(t.gunDeg));
  // Hull compass; the commander's card also marks where his current vision block looks.
  if (st === 'driver') setCompass(dComp, t.heading);
  if (st === 'commander') setCompass(cComp, t.heading, t.heading + t.turretDeg + c.block * 60);
  if (st === 'driver') setText('odo', game.driver.odo.toFixed(1).padStart(6, '0'));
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

/* ---------- fps overlay (for testing) ---------- */
const fpsEl = $('fps');
const fpsStat = {frames:0, time:0, worst:0};
/** Frames per second and the slowest frame, over half-second windows. @param {number} ms */
function countFps(ms) {
  fpsStat.frames++; fpsStat.time += ms; fpsStat.worst = Math.max(fpsStat.worst, ms);
  if (fpsStat.time < 500) return;
  fpsEl.textContent = `${(fpsStat.frames * 1000 / fpsStat.time).toFixed(0)} fps · max ${fpsStat.worst.toFixed(0)} ms`;
  fpsStat.frames = 0; fpsStat.time = 0; fpsStat.worst = 0;
}

let last = performance.now();
/** @param {number} now */
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  countFps(now - last);
  last = now;
  if (paused()) { requestAnimationFrame(frame); return; }
  updateTurret(dt);
  updateDrive(dt);
  applyTank(game.tank);
  updateGuns(dt);
  shots.update(dt);
  fx.update(dt);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  // Normal view: the area around the sights is the haze colour (rendering the scene leaves it as the
  // clear colour, and Daniel liked that look). Fullscreen: see-through, so the black background shows.
  if (full) renderer.setClearColor(0x000000, 0);
  else renderer.setClearColor(/** @type {THREE.Color} */ (world.scene.background), 1);
  renderer.clear();
  if (game.station === 'commander' && mapOpen) {
    map.draw();
  } else if (game.station === 'commander') {
    renderView('commander' + game.commander.block, rects.block, BLOCK_HFOV, BLOCK_TILT);
  } else if (game.station === 'gunner') {
    if (game.gunner.sight === 'periscope') {
      // The periscope head is linked to the gun, so both views follow elevation.
      renderView('gunnerPeriscope', rects.win, PERISCOPE_HFOV, gunInTurret());
      renderView('gunnerPeriscope', rects.scope, TELESCOPE_FOV, gunInTurret());
    } else {
      renderView('gunnerTelescope', rects.tele, m70Fov, 0); // mounted on the gun itself
    }
  } else if (game.station === 'driver') {
    renderView('driver', rects.drv, DRIVER_HFOV, -2);
    updateDriverControls();
  } else if (game.station === 'bowGunner') {
    renderView('bowGunner', rects.bow, DRIVER_HFOV, -2); // fixed forward; the gun moves, the periscope does not
    bowCtl.update();
  } else {
    followTank(false);
    orbit.update();
    renderer.render(world.scene, orbitCam);
  }
  updateHud();
  requestAnimationFrame(frame);
}

// Testing hook: with ?dev in the address, the console can reach the game state.
if (new URLSearchParams(location.search).has('dev')) Object.assign(window, {dev:{game, engine:() => engine, hull, loader, startScenario, bowRange}});

layout();
renderWeapon();
renderLoad();
setSight('periscope');
setStation('commander');
requestAnimationFrame(frame);
