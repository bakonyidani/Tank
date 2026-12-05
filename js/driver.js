// Driver's controls (no vehicle physics yet):
// - hand throttle: vertical, stays where you leave it
// - clutch: held in for as long as your thumb is on the gear lever; it bites back in when you let go
// - gear lever: an always-visible H-gate (M4 pattern 1-2-4 / R-3-5); drag anywhere on it and the lever follows the slots,
//   only leaves or enters a gear with the clutch in, and reverse needs the lockout lifted (rest at the R end of the cross gate)
import {createDial, setDial} from './gauges.js';

/** @typedef {'R'|'N'|'1'|'2'|'3'|'4'|'5'} Gear */

/**
 * @typedef {Object} DriverState
 * @property {Gear} gear
 * @property {number} throttle  0..1
 * @property {boolean} clutch   held in while the gear lever is being moved
 * @property {number} leftBrake  0..1
 * @property {number} rightBrake 0..1
 * @property {number} fuel       0..1 of a full tank (M4A3: 168 US gal)
 * @property {boolean} starter  starter button held
 * @property {boolean} running  engine running (from the drivetrain)
 * @property {number} rpm       from the drivetrain
 * @property {number} speed     m/s, from the drivetrain
 */

/** Gate geometry in SVG units. M4 pattern: 1 2 4 across the top, R 3 5 across the bottom; the cross gate is neutral. */
const G = {w:200, h:150, cols:[40, 100, 160], top:30, bottom:120, mid:75};
/** @type {Record<string, Gear>} */
const SLOT = {'0t':'1', '0b':'R', '1t':'2', '1b':'3', '2t':'4', '2b':'5'};
const ENGAGE = 24;         // gate units from a slot end that count as in gear: about halfway into the slot
const GAIN = 1.7;          // finger travel multiplier, so short thumb strokes shift
const SLACK = 22;          // how far the finger may lead the lever before it stops counting
const R_LOCK_MS = 450;     // rest at the R end of the cross gate this long to lift the reverse lockout

/** @param {number} v @param {number} a @param {number} b */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * @param {DriverState} d
 * @param {(msg:string) => void} toast
 */
export function createDriverControls(d, toast) {
  const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

  /* ----- hand throttle: stays where you leave it ----- */
  const thr = $('dThrottle'), thrKnob = /** @type {HTMLElement} */ (thr.querySelector('.knob'));
  /** @type {number|null} */
  let thrHold = null;
  const thrTravel = () => Math.max(10, thr.clientHeight / 2 - thrKnob.offsetHeight / 2 - 4);
  /** @param {PointerEvent} e */
  function thrRead(e) {
    const r = thr.getBoundingClientRect();
    d.throttle = clamp(1 - ((e.clientY - (r.top + r.height / 2)) / (2 * thrTravel()) + 0.5), 0, 1);
  }
  thr.addEventListener('pointerdown', (e) => { thrHold = e.pointerId; thr.setPointerCapture(e.pointerId); thrRead(e); });
  thr.addEventListener('pointermove', (e) => { if (e.pointerId === thrHold) thrRead(e); });
  const thrUp = (/** @type {PointerEvent} */ e) => { if (e.pointerId === thrHold) thrHold = null; };
  thr.addEventListener('pointerup', thrUp);
  thr.addEventListener('pointercancel', thrUp);

  /* ----- starter ----- */
  const startBtn = $('dStart');
  startBtn.addEventListener('pointerdown', (e) => { startBtn.setPointerCapture(e.pointerId); d.starter = true; });
  for (const t of ['pointerup', 'pointercancel']) startBtn.addEventListener(t, () => { d.starter = false; });

  /* ----- gear lever: always-visible H-gate, drag anywhere on it ----- */
  const gateEl = $('dGate');
  const posOf = (/** @type {Gear} */ g) => {
    if (g === 'N') return {x:G.cols[1], y:G.mid};
    const k = Object.keys(SLOT).find((s) => SLOT[s] === g) || '0t';
    return {x:G.cols[Number(k[0])], y:k[1] === 't' ? G.top : G.bottom};
  };
  let lever = posOf(d.gear);
  // Where the finger "is" in gate space. The lever chases it through the slots and may trail it by a little slack.
  let finger = {...lever};
  /** @type {{id:number, lastX:number, lastY:number}|null} */
  let grab = null;
  let rUnlocked = false;
  /** @type {number|null} */
  let rLockSince = null;

  /** Which column the lever is in, or -1 in the cross gate between columns. */
  const colAt = (/** @type {number} */ x) => G.cols.findIndex((c) => Math.abs(c - x) < 0.5);
  /** Gear at a lever position: in gear once it is past the engage point of a slot. @param {{x:number,y:number}} p @returns {Gear} */
  function gearAt(p) {
    const c = colAt(p.x);
    if (c < 0) return 'N';
    if (p.y <= G.top + ENGAGE) return SLOT[c + 't'];
    if (p.y >= G.bottom - ENGAGE) return SLOT[c + 'b'];
    return 'N';
  }
  const isReverseSlot = (/** @type {number} */ c, /** @type {number} */ y) => SLOT[c + (y < G.mid ? 't' : 'b')] === 'R';

  /** Move the lever toward a target, staying in the slots. @param {number} tx @param {number} ty */
  function moveLever(tx, ty) {
    for (let i = 0; i < 4; i++) {
      if (Math.abs(lever.y - G.mid) < 0.5) {
        // In the cross gate: slide sideways. Heading up or down near a column, or a clearly vertical push, drops into it.
        const nx = clamp(tx, G.cols[0], G.cols[2]);
        const near = G.cols.reduce((a, c) => (Math.abs(c - nx) < Math.abs(a - nx) ? c : a), G.cols[0]);
        const dy = Math.abs(ty - G.mid);
        const drop = (Math.abs(nx - near) < 14 && dy > 6) || (dy > 18 && dy > Math.abs(tx - near));
        lever = {x:drop ? near : nx, y:G.mid};
      }
      const c = colAt(lever.x);
      if (c < 0) continue;
      // In a column: up and down only. Near the cross gate, settle onto it so the next pass can slide sideways.
      let ny = clamp(ty, G.top, G.bottom);
      if (Math.abs(ny - G.mid) < 8) ny = G.mid;
      // Pushing sideways near the cross gate pulls the lever onto it, whatever the finger's height.
      if (Math.abs(lever.y - G.mid) < 16 && Math.abs(tx - lever.x) > 12) ny = G.mid;
      // Reverse lockout: the R slot stays shut until the lockout is lifted.
      if (isReverseSlot(c, ny) && Math.abs(lever.y - G.mid) < 4 && Math.abs(ny - G.mid) > 4 && !rUnlocked) ny = G.mid;
      // A gear only lets go, or takes, with the clutch in.
      const from = gearAt(lever), to = gearAt({x:lever.x, y:ny});
      if (!d.clutch && from !== 'N' && to !== from) ny = lever.y;
      else if (!d.clutch && from === 'N' && to !== 'N') {
        ny = ny < G.mid ? G.top + ENGAGE + 1 : G.bottom - ENGAGE - 1;
        grind();
      }
      lever = {x:lever.x, y:ny};
    }
    // Lift the reverse lockout by resting at the end of the cross gate next to R.
    const rCol = G.cols[Number((Object.keys(SLOT).find((k) => SLOT[k] === 'R') || '0b')[0])];
    if (lever.x === rCol && Math.abs(lever.y - G.mid) < 6) {
      if (rLockSince == null) rLockSince = performance.now();
    } else if (lever.x !== rCol) {
      rLockSince = null;
      rUnlocked = false;
    }
    d.gear = gearAt(lever);
  }

  let lastGrind = 0;
  function grind() {
    const now = performance.now();
    if (now - lastGrind > 900) toast('Grind!');
    lastGrind = now;
  }

  gateEl.addEventListener('pointerdown', (e) => {
    gateEl.setPointerCapture(e.pointerId);
    grab = {id:e.pointerId, lastX:e.clientX, lastY:e.clientY};
    d.clutch = true; // your hand on the gear lever means your foot is on the clutch
    finger = {...lever};
  });
  gateEl.addEventListener('pointermove', (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const k = G.w / Math.max(1, gateEl.clientWidth) * GAIN; // screen px to gate units, with extra gain
    finger = {
      x:clamp(finger.x + (e.clientX - grab.lastX) * k, lever.x - SLACK, lever.x + SLACK),
      y:clamp(finger.y + (e.clientY - grab.lastY) * k, lever.y - SLACK, lever.y + SLACK)
    };
    grab.lastX = e.clientX;
    grab.lastY = e.clientY;
    moveLever(finger.x, finger.y);
    // Once in a column, sideways lead starts from zero, so a sideways push must be deliberate.
    if (colAt(lever.x) >= 0 && Math.abs(lever.y - G.mid) > 0.5) finger.x = lever.x;
    else if (colAt(lever.x) >= 0 && Math.abs(finger.y - G.mid) > 6) finger.x = lever.x;
  });
  const gateUp = (/** @type {PointerEvent} */ e) => {
    if (!grab || e.pointerId !== grab.id) return;
    grab = null;
    d.clutch = false;
    // Let go: a lever past the engage point seats fully in its gear; otherwise it springs back to the cross gate.
    const c = colAt(lever.x);
    if (c >= 0) lever = {x:lever.x, y:d.gear === 'N' ? G.mid : lever.y < G.mid ? G.top : G.bottom};
    rLockSince = null;
    rUnlocked = false;
  };
  gateEl.addEventListener('pointerup', gateUp);
  gateEl.addEventListener('pointercancel', gateUp);

  function drawGate() {
    const c = G.cols;
    const lab = (/** @type {string} */ k) => {
      const g = SLOT[k], x = c[Number(k[0])], y = k[1] === 't' ? G.top - 12 : G.bottom + 22;
      return `<text class="lbl${d.gear === g ? ' on' : ''}" x="${x}" y="${y}" text-anchor="middle">${g}</text>`;
    };
    const rk = Object.keys(SLOT).find((k) => SLOT[k] === 'R') || '0b';
    const rx = c[Number(rk[0])], ry = rk[1] === 't' ? G.mid - 16 : G.mid + 11;
    gateEl.innerHTML = `<svg viewBox="0 0 ${G.w} ${G.h}" aria-hidden="true">
  <path d="M${c[0]} ${G.top}V${G.bottom}M${c[1]} ${G.top}V${G.bottom}M${c[2]} ${G.top}V${G.bottom}M${c[0]} ${G.mid}H${c[2]}"
    stroke="#2c3021" stroke-width="20" stroke-linecap="round" fill="none"/>
  <rect x="${rx - 12}" y="${ry}" width="24" height="5" rx="2" fill="${rUnlocked ? '#ffb23e' : '#5a5f48'}"/>
  ${Object.keys(SLOT).map(lab).join('')}
  <circle cx="${lever.x}" cy="${lever.y}" r="14" fill="#2a2e1c" stroke="${grab ? '#ffb23e' : '#e6ebd2'}" stroke-width="2.5"/>
  <text x="${lever.x}" y="${lever.y + 5}" text-anchor="middle" font-size="14" font-weight="700" fill="#e6ebd2">${d.gear}</text>
</svg>`;
  }
  let lastDrawn = '';

  /* ----- gauges ----- */
  const speedo = createDial($('speedo'), {max:30, major:10, minor:2, label:'Speedometer', unit:'MPH'});
  const tacho = createDial($('tacho'), {max:3000, major:500, minor:100, label:'Rev counter', unit:'RPM ×100', red:2600, scale:100});
  const fuel = createDial($('fuel'), {max:4, major:2, minor:1, label:'Fuel', unit:'FUEL', labels:['E', '½', 'F'], redBelow:1});

  /** Call every frame while the driver station is shown. */
  function update() {
    const tt = thrTravel();
    thrKnob.style.transform = `translateY(${(tt - d.throttle * 2 * tt).toFixed(1)}px)`;
    $('thrRead').textContent = d.throttle < 0.02 ? 'Idle' : Math.round(d.throttle * 100) + '%';
    startBtn.classList.toggle('off', !d.running);
    $('startLbl').textContent = d.running ? 'RUN' : d.starter ? 'CRANK' : 'START';
    const key = `${lever.x},${lever.y},${d.gear},${rUnlocked},${grab != null}`;
    if (grab && rLockSince != null && !rUnlocked && performance.now() - rLockSince > R_LOCK_MS) rUnlocked = true;
    if (key !== lastDrawn) { drawGate(); lastDrawn = key; }
    setDial(tacho, d.rpm);
    setDial(speedo, Math.abs(d.speed) * 2.237);
    setDial(fuel, d.fuel * 4);
  }
  return {update};
}
