// Driver's controls (no vehicle physics yet):
// - hand throttle: vertical, stays where you leave it; while held, push it sideways past a detent to hold the clutch in
// - gear lever: press and hold the knob to pull out an H-gate, then drag the lever; it follows the slots,
//   only leaves or enters a gear with the clutch in, and reverse needs the lockout lifted (rest at the left end of the cross gate)
import {createDial, setDial} from './gauges.js';

/** @typedef {'R'|'N'|'1'|'2'|'3'|'4'|'5'} Gear */

/**
 * @typedef {Object} DriverState
 * @property {Gear} gear
 * @property {number} throttle  0..1
 * @property {boolean} clutch   true while the clutch pedal is held in (drive disconnected)
 * @property {number} leftBrake  0..1
 * @property {number} rightBrake 0..1
 */

/** Gate geometry in pop-out pixels. Columns R/1, 2/3, 4/5; the cross gate is neutral. */
const G = {w:240, h:190, cols:[50, 120, 190], top:34, bottom:156, mid:95};
/** @type {Record<string, Gear>} */
const SLOT = {'0t':'R', '0b':'1', '1t':'2', '1b':'3', '2t':'4', '2b':'5'};
const ENGAGE = 14;         // px from a slot end that counts as in gear
const CLUTCH_SIDE = 26;    // px of sideways push on the throttle that presses the clutch
const HOLD_MS = 220;       // press-and-hold before the gate pops out
const R_LOCK_MS = 450;     // rest at the left end of the cross gate this long to lift the reverse lockout

/** @param {number} v @param {number} a @param {number} b */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * @param {DriverState} d
 * @param {(msg:string) => void} toast
 */
export function createDriverControls(d, toast) {
  const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

  /* ----- hand throttle with sideways clutch ----- */
  const thr = $('dThrottle'), thrKnob = /** @type {HTMLElement} */ (thr.querySelector('.knob'));
  /** @type {{id:number, x0:number}|null} */
  let thrHold = null;
  let thrSide = 0;
  const thrTravel = () => Math.max(10, thr.clientHeight / 2 - thrKnob.offsetHeight / 2 - 4);
  /** @param {PointerEvent} e */
  function thrRead(e) {
    const r = thr.getBoundingClientRect();
    const fromTop = (e.clientY - (r.top + r.height / 2)) / (2 * thrTravel()) + 0.5;
    d.throttle = clamp(1 - fromTop, 0, 1);
    thrSide = clamp(e.clientX - /** @type {{x0:number}} */ (thrHold).x0, -CLUTCH_SIDE - 10, CLUTCH_SIDE + 10);
    d.clutch = Math.abs(thrSide) > CLUTCH_SIDE;
  }
  thr.addEventListener('pointerdown', (e) => { thrHold = {id:e.pointerId, x0:e.clientX}; thr.setPointerCapture(e.pointerId); thrRead(e); });
  thr.addEventListener('pointermove', (e) => { if (thrHold && e.pointerId === thrHold.id) thrRead(e); });
  const thrUp = (/** @type {PointerEvent} */ e) => { if (thrHold && e.pointerId === thrHold.id) { thrHold = null; thrSide = 0; d.clutch = false; } };
  thr.addEventListener('pointerup', thrUp);
  thr.addEventListener('pointercancel', thrUp);

  /* ----- gear lever and pop-out gate ----- */
  const knobEl = $('dGear'), pop = $('gatePop');
  const posOf = (/** @type {Gear} */ g) => {
    if (g === 'N') return {x:G.cols[1], y:G.mid};
    const k = Object.keys(SLOT).find((s) => SLOT[s] === g) || '1t';
    return {x:G.cols[Number(k[0])], y:k[1] === 't' ? G.top : G.bottom};
  };
  let lever = posOf(d.gear);
  // Where the finger "is" in gate space. The lever chases it through the slots; it may lead the lever by a little slack.
  let finger = {...lever};
  const SLACK = 30;
  /** @type {{id:number, lastX:number, lastY:number, timer:number, open:boolean}|null} */
  let grab = null;
  let rUnlocked = false;
  /** @type {number|null} */
  let rLockSince = null;

  /** Which column the lever is in, or -1 when it is in the cross gate between columns. */
  const colAt = (/** @type {number} */ x) => G.cols.findIndex((c) => Math.abs(c - x) < 0.5);
  /** Gear at a lever position (N anywhere short of a slot end). @param {{x:number,y:number}} p @returns {Gear} */
  function gearAt(p) {
    const c = colAt(p.x);
    if (c < 0) return 'N';
    if (p.y <= G.top + ENGAGE) return SLOT[c + 't'];
    if (p.y >= G.bottom - ENGAGE) return SLOT[c + 'b'];
    return 'N';
  }

  /** Move the lever toward a target, staying in the slots. @param {number} tx @param {number} ty */
  function moveLever(tx, ty) {
    for (let i = 0; i < 4; i++) {
      if (Math.abs(lever.y - G.mid) < 0.5) {
        // In the cross gate: slide sideways; drop into a column when heading up or down near it.
        const nx = clamp(tx, G.cols[0], G.cols[2]);
        const near = G.cols.find((c) => Math.abs(c - nx) < 14);
        lever = {x:near != null && Math.abs(ty - G.mid) > 10 ? near : nx, y:G.mid};
      }
      const c = colAt(lever.x);
      if (c < 0) continue;
      // In a column: up and down only. Near the cross gate, settle onto it so the next pass can slide sideways.
      let ny = clamp(ty, G.top, G.bottom);
      if (Math.abs(ny - G.mid) < 8) ny = G.mid;
      // Reverse lockout: the R slot stays shut until the lockout is lifted.
      if (c === 0 && ny < G.mid - 4 && lever.y >= G.mid - 4 && !rUnlocked) ny = G.mid;
      // A gear only lets go, or takes, with the clutch in.
      const from = gearAt(lever), to = gearAt({x:lever.x, y:ny});
      if (!d.clutch && from !== 'N' && to !== from) ny = lever.y;
      else if (!d.clutch && from === 'N' && to !== 'N') {
        ny = ny < G.mid ? G.top + ENGAGE + 1 : G.bottom - ENGAGE - 1;
        grind();
      }
      lever = {x:lever.x, y:ny};
    }
    // lift the reverse lockout by resting at the left end of the cross gate
    const atLeftEnd = lever.x === G.cols[0] && Math.abs(lever.y - G.mid) < 6;
    if (atLeftEnd) {
      if (rLockSince == null) rLockSince = performance.now();
    } else if (lever.x !== G.cols[0]) {
      rLockSince = null;
      rUnlocked = false;
    }
    d.gear = gearAt(lever);
  }

  let lastGrind = 0;
  function grind() {
    const now = performance.now();
    if (now - lastGrind > 900) toast('Grind! Hold the clutch in: push the throttle sideways.');
    lastGrind = now;
  }

  function openGate() {
    if (!grab) return;
    grab.open = true;
    finger = {...lever};
    knobEl.classList.add('hold');
    const r = knobEl.getBoundingClientRect();
    Object.assign(pop.style, {left:Math.max(8, r.right - G.w) + 'px', top:Math.max(8, r.top - G.h - 12) + 'px'});
    pop.hidden = false;
    drawGate();
  }

  knobEl.addEventListener('pointerdown', (e) => {
    knobEl.setPointerCapture(e.pointerId);
    lever = posOf(d.gear);
    grab = {id:e.pointerId, lastX:e.clientX, lastY:e.clientY, timer:window.setTimeout(openGate, HOLD_MS), open:false};
  });
  knobEl.addEventListener('pointermove', (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const dx = e.clientX - grab.lastX, dy = e.clientY - grab.lastY;
    grab.lastX = e.clientX;
    grab.lastY = e.clientY;
    if (!grab.open) return;
    finger = {x:clamp(finger.x + dx * 1.2, lever.x - SLACK, lever.x + SLACK), y:clamp(finger.y + dy * 1.2, lever.y - SLACK, lever.y + SLACK)};
    moveLever(finger.x, finger.y);
    drawGate();
  });
  const knobUp = (/** @type {PointerEvent} */ e) => {
    if (!grab || e.pointerId !== grab.id) return;
    clearTimeout(grab.timer);
    if (!grab.open) toast('Press and hold the gear knob, then drag');
    grab = null;
    pop.hidden = true;
    knobEl.classList.remove('hold');
    rLockSince = null;
    rUnlocked = false;
  };
  knobEl.addEventListener('pointerup', knobUp);
  knobEl.addEventListener('pointercancel', knobUp);

  function drawGate() {
    const c = G.cols, lab = (/** @type {Gear} */ g, /** @type {number} */ x, /** @type {number} */ y) =>
      `<text class="lbl${d.gear === g ? ' on' : ''}" x="${x}" y="${y}" text-anchor="middle">${g}</text>`;
    const lockCol = rUnlocked ? '#ffb23e' : '#5a5f48';
    pop.innerHTML = `<svg viewBox="0 0 ${G.w} ${G.h}">
  <path d="M${c[0]} ${G.top}V${G.bottom}M${c[1]} ${G.top}V${G.bottom}M${c[2]} ${G.top}V${G.bottom}M${c[0]} ${G.mid}H${c[2]}"
    stroke="#2c3021" stroke-width="22" stroke-linecap="round" fill="none"/>
  <rect x="${c[0] - 13}" y="${G.mid - 20}" width="26" height="5" rx="2" fill="${lockCol}"/>
  ${lab('R', c[0], G.top - 14)}${lab('1', c[0], G.bottom + 26)}${lab('2', c[1], G.top - 14)}${lab('3', c[1], G.bottom + 26)}
  ${lab('4', c[2], G.top - 14)}${lab('5', c[2], G.bottom + 26)}
  <line x1="${G.w / 2}" y1="${G.h + 60}" x2="${lever.x}" y2="${lever.y}" stroke="#9aa0a6" stroke-width="8" stroke-linecap="round"/>
  <circle cx="${lever.x}" cy="${lever.y}" r="15" fill="#2a2e1c" stroke="#e6ebd2" stroke-width="2.5"/>
  <text x="${lever.x}" y="${lever.y + 5}" text-anchor="middle" font="700 14px Saira Condensed" fill="#e6ebd2" font-size="14">${d.gear}</text>
  <text x="${G.w - 8}" y="${G.mid + 30}" text-anchor="end" font-size="12" fill="${d.clutch ? '#ffb23e' : 'rgba(230,235,210,.4)'}">${d.clutch ? 'CLUTCH IN' : 'clutch out'}</text>
</svg>`;
  }

  /* ----- gauges ----- */
  const speedo = createDial($('speedo'), {max:30, major:10, minor:2, label:'Speedometer', unit:'MPH'});
  const tacho = createDial($('tacho'), {max:3000, major:500, minor:100, label:'Rev counter', unit:'RPM ×100', red:2600, scale:100});

  /** Call every frame while the driver station is shown. */
  function update() {
    const tt = thrTravel();
    thrKnob.style.transform = `translate(${(thrSide * 0.6).toFixed(1)}px, ${(tt - d.throttle * 2 * tt).toFixed(1)}px)`;
    thr.classList.toggle('clutch', d.clutch);
    $('thrRead').textContent = d.clutch ? 'CLUTCH' : d.throttle < 0.02 ? 'Idle' : Math.round(d.throttle * 100) + '%';
    $('gearNow').textContent = d.gear;
    if (grab && grab.open) {
      if (rLockSince != null && !rUnlocked && performance.now() - rLockSince > R_LOCK_MS) rUnlocked = true;
      drawGate();
    }
    // No engine model yet: idle plus throttle opening, standing tank.
    setDial(tacho, 500 + d.throttle * 2100);
    setDial(speedo, 0);
  }
  return {update};
}
