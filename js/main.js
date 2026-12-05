// Single-player crew prototype. One Sherman, several stations that look at the same tank state.
// Working so far: commander, gunner (sights and laying, no firing yet), driver (controls only), outside view.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {buildSherman} from './sherman.js';
import {createWorld, wreck} from './world.js';
import {createOrientation, updateOrientation} from './orientation.js';
import {createHandle, drawHandle, curve} from './handle.js';
import {buildReticle} from './reticle.js';
import {createDriverControls} from './driver.js';
import {createEngine, stepDrivetrain, rpmOf} from './drivetrain.js';
import {createBowControls} from './bowgunner.js';
import {ROUNDS} from './ballistics.js';
import {createShots} from './shots.js';
import {createFx} from './fx.js';
import {createHullMotion, stepHull, recoil} from './hullmotion.js';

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
 * @property {number} yawRate      degrees per second, + is right
 * @property {number} turretDeg    traverse relative to hull, clockwise
 * @property {number} gunDeg       elevation, + up
 * @property {number} traverseRate current turret speed, deg/s, + clockwise
 * @property {number} elevateRate  current elevation speed, deg/s, + up
 * @property {number} speed        ground speed, m/s, + forward
 */

/**
 * @typedef {Object} Game
 * @property {StationId} station
 * @property {TankState} tank
 * @property {{block:number}} commander
 * @property {{weapon:Weapon, sight:GunnerSight}} gunner
 * @property {import('./driver.js').DriverState} driver
 * @property {import('./bowgunner.js').BowGunner} bowGunner
 */

/** @type {{id:StationId, label:string, ready:boolean}[]} */
const STATIONS = [
  {id:'commander', label:'Commander', ready:true},
  {id:'gunner', label:'Gunner', ready:true},
  {id:'driver', label:'Driver', ready:true},
  {id:'bowGunner', label:'Bow gunner', ready:true},
  {id:'outside', label:'Outside', ready:true}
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
  tank:{x:0, z:0, heading:0, yawRate:0, turretDeg:0, gunDeg:0, traverseRate:0, elevateRate:0, speed:0},
  commander:{block:0},
  gunner:{weapon:'main', sight:'periscope'},
  driver:{gear:'N', throttle:0, clutch:false, leftBrake:0, rightBrake:0, fuel:0.85, starter:false, running:false, rpm:0, speed:0},
  bowGunner:{trav:0, elev:0, firing:false}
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

const hull = createHullMotion();
/** Gun elevation in the turret: the gunner's setting plus the stabilizer's correction. */
const gunInTurret = () => game.tank.gunDeg + hull.stab;

/** @param {TankState} t */
function applyTank(t) {
  rig.root.position.set(t.x, hull.heave, t.z);
  rig.root.rotation.set(hull.pitch * D, -t.heading * D, hull.roll * D, 'YXZ');
  rig.turret.rotation.y = -t.turretDeg * D;
  rig.gun.rotation.x = gunInTurret() * D;
  rig.bowMg.rotation.set(game.bowGunner.elev * D, -game.bowGunner.trav * D, 0, 'YXZ');
  rig.root.updateMatrixWorld(true);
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
let rects = {block:blockRect(1, 1), ...gunnerRects(1, 1), drv:driverRect(1, 1)};
let m70Fov = M70_FOV; // the part of the M70's field that fits on screen
let rotateDismissed = false;
function layout() {
  const W = window.innerWidth, H = window.innerHeight;
  renderer.setSize(W, H, false);
  rects = {block:blockRect(W, H), ...gunnerRects(W, H), drv:driverRect(W, H)};
  const pxPerDeg38 = rects.scope.w / TELESCOPE_FOV;
  m70Fov = Math.min(M70_FOV, rects.tele.w / (pxPerDeg38 * MAG.m70 / MAG.m38));
  $('gTele').innerHTML = buildReticle(m70Fov);
  place($('dWin'), rects.drv);
  place($('bWin'), rects.drv); // same M6 periscope, same place on screen
  place($('frame'), rects.block);
  place($('gWin'), rects.win);
  place($('gScope'), rects.scope);
  place($('gTele'), rects.tele);
  // The block now sits high, so keep the ‹ › buttons below the orientation icon.
  const orientBottom = $('orient').getBoundingClientRect().bottom;
  const mid = Math.max(rects.block.y + rects.block.h / 2, orientBottom + 46) + 'px';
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
  $('stList').innerHTML = STATIONS.map((s) =>
    `<button data-st="${s.id}" class="${s.id === game.station ? 'on' : ''}" ${s.ready ? '' : 'disabled'}>${s.label}${s.ready ? '' : '<small>coming</small>'}</button>`).join('');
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
$('stList').addEventListener('click', (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest('button');
  if (!b || /** @type {HTMLButtonElement} */ (b).disabled) return;
  setStation(/** @type {StationId} */ (b.dataset.st));
  popup('stPop', false);
});

let lastFollow = {x:0, z:0};
/** Keep the outside camera on the tank as it drives. @param {boolean} reset */
function followTank(reset) {
  const t = game.tank;
  if (!reset) {
    orbitCam.position.x += t.x - lastFollow.x;
    orbitCam.position.z += t.z - lastFollow.z;
  }
  orbit.target.set(t.x, 1.5, t.z);
  lastFollow = {x:t.x, z:t.z};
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

/* ---------- main gun ---------- */
// For now the gun is always loaded with HE. The firing vector comes straight from the muzzle's
// world orientation, so hull heading (and later hull tilt on terrain), turret traverse and gun
// elevation are all in it. The tank's own motion is added to the shell's.
const fx = createFx(world.scene);
/** A 75 mm HE burst within this distance (m) of a soft-skinned truck wrecks it. Hard targets shrug HE off. */
const HE_BLAST = 6;
const hitLocal = new THREE.Vector3(), wreckCentre = new THREE.Vector3();
const shots = createShots(world.targets, (hit) => {
  fx.burst(hit.point);
  /** @type {string[]} */
  const said = [];
  if (hit.target) said.push(`hit the ${hit.target.kind} at ${hit.target.dist} m`);
  if (hit.round.id === 'he') {
    for (const t of world.targets) {
      if (t.kind !== 'truck' || !t.alive) continue;
      const d = t.box.distanceToPoint(hitLocal.fromArray(hit.point).applyMatrix4(t.inv));
      if (d > HE_BLAST) continue;
      wreck(t);
      t.box.getCenter(wreckCentre).applyMatrix4(t.group.matrixWorld);
      fx.fire([wreckCentre.x, 0.8, wreckCentre.z], 3);
      said.push(`truck at ${t.dist} m destroyed${d >= 0.5 ? ` (burst ${d.toFixed(1)} m away)` : ''}`);
    }
    if (hit.target?.kind === 'tank') said.push('HE does nothing to armour');
  }
  const head = `${hit.round.name}: ${Math.round(hit.range)} m · ${hit.t.toFixed(2)} s · ${Math.round(hit.v)} m/s`;
  showToast(said.length ? `${head} · ${said.join(' · ')}` : head, said.length ? 5000 : 4000);
});
const muzzlePos = new THREE.Vector3(), muzzleDir = new THREE.Vector3(), muzzleQuat = new THREE.Quaternion();
function fireMainGun() {
  if (game.gunner.weapon !== 'main') { showToast('Coax is not in yet'); return; }
  const round = ROUNDS.he;
  const m = rig.mounts.gunMuzzle;
  m.getWorldPosition(muzzlePos);
  m.getWorldQuaternion(muzzleQuat);
  muzzleDir.set(0, 0, -1).applyQuaternion(muzzleQuat);
  const t = game.tank;
  const tv = [Math.sin(t.heading * D) * t.speed, 0, -Math.cos(t.heading * D) * t.speed];
  shots.fire(round, muzzlePos.toArray(), [0, 1, 2].map((i) => muzzleDir.getComponent(i) * round.v0 + tv[i]));
  fx.muzzleFlash(muzzlePos.toArray());
  recoil(hull, t.turretDeg);
}
$('gFire').addEventListener('click', fireMainGun);

/* ---------- driver controls (no driving yet) ---------- */
/** M4 controlled differential: one lever fully back turns about a fixed ~9.4 m (31 ft) radius. */
const STEER = {minRadius:9.4, scrub:0.15, lag:0.25};
const leftLever = createHandle($('dLeft'), 'y', 'pull');
const rightLever = createHandle($('dRight'), 'y', 'pull');
const driverCtl = createDriverControls(game.driver, showToast);

const engine = createEngine();
const bowCtl = createBowControls(game.bowGunner);

/** Powertrain and hull movement. Runs whatever station you are at. @param {number} dt */
function updateDrive(dt) {
  const dv = game.driver, t = game.tank;
  dv.leftBrake = leftLever.value;
  dv.rightBrake = rightLever.value;
  // Controlled differential: what both levers pull together is plain braking; the difference
  // brakes one side of the differential, which slows that track and speeds the other.
  // Full pull on one lever gives the fixed minimum radius; the steering brakes also scrub speed.
  const both = Math.min(dv.leftBrake, dv.rightBrake);
  const steer = dv.rightBrake - dv.leftBrake; // + turns right
  const brake = both + STEER.scrub * Math.abs(steer);
  const r = stepDrivetrain(engine, {gear:dv.gear, clutch:dv.clutch, throttle:dv.throttle, brake, starter:dv.starter}, t.speed, dt);
  const accel = (r.v - t.speed) / Math.max(dt, 1e-3);
  t.speed = r.v;
  stepHull(hull, t.speed, accel, t.turretDeg, dt);
  // No neutral steer: with the tank stopped the levers only brake. In reverse the nose swings the other way.
  const yawTarget = steer * t.speed / STEER.minRadius / D;
  t.yawRate += (yawTarget - t.yawRate) * Math.min(1, dt / STEER.lag);
  t.heading = (t.heading + t.yawRate * dt + 360) % 360;
  t.x += Math.sin(t.heading * D) * t.speed * dt;
  t.z -= Math.cos(t.heading * D) * t.speed * dt;
  dv.running = engine.running;
  dv.rpm = rpmOf(engine);
  dv.speed = t.speed;
  dv.fuel = engine.fuel;
  if (r.event === 'stall') showToast('Engine stalled. Shift to N and hold START.');
  if (r.event === 'start') showToast('Engine running');
  if (r.event === 'empty') showToast('Out of fuel');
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
  if (game.station === 'gunner' && e.key === ' ' && !e.repeat) fireMainGun();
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
const fmtEl = (deg) => (deg >= 0 ? '+' : '−') + Math.abs(deg).toFixed(1) + '°';

function updateHud() {
  const t = game.tank, c = game.commander;
  const st = game.station;
  updateOrientation(icon, t.turretDeg, st === 'commander' ? c.block : null);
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
  updateDrive(dt);
  applyTank(game.tank);
  shots.update(dt);
  fx.update(dt);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  // Normal view: the area around the sights is the haze colour (rendering the scene leaves it as the
  // clear colour, and Daniel liked that look). Fullscreen: see-through, so the black background shows.
  if (full) renderer.setClearColor(0x000000, 0);
  else renderer.setClearColor(/** @type {THREE.Color} */ (world.scene.background), 1);
  renderer.clear();
  if (game.station === 'commander') {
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
    renderView('bowGunner', rects.drv, DRIVER_HFOV, -2); // fixed forward; the gun moves, the periscope does not
    bowCtl.update();
  } else {
    followTank(false);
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
