// Driver's controls (no vehicle physics yet):
// - hand throttle: vertical, stays where you leave it
// - clutch: held in for as long as your thumb is on the gear lever; it bites back in when you let go
// - gear lever: seven sticky zones in the M4 pattern (1 2 4 / N / R 3 5); drag to one and let go. Reverse needs a longer rest.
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
 * @property {number} odo       odometer, miles
 */

/** Gate geometry in SVG units. M4 pattern: 1 2 4 across the top, R 3 5 across the bottom, a wide neutral band between. */
const G = {w:200, h:150, nTop:55, nBottom:95};
/** @type {Record<string, Gear>} */
const SLOT = {'0t':'1', '0b':'R', '1t':'2', '1b':'3', '2t':'4', '2b':'5'};
const R_HOLD_MS = 800;     // rest on R this long before letting go selects reverse

/** @param {number} v @param {number} a @param {number} b */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Set an element's text only when it changes. @param {string} id @param {string} v */
const setText = (id, v) => { const el = /** @type {HTMLElement} */ (document.getElementById(id)); if (el.textContent !== v) el.textContent = v; };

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
  startBtn.addEventListener('pointerdown', (e) => {
    startBtn.setPointerCapture(e.pointerId);
    d.starter = true;
    if (!d.running && d.gear !== 'N') toast('Shift to N first. The starter cannot turn the tracks.');
  });
  for (const t of ['pointerup', 'pointercancel']) startBtn.addEventListener(t, () => { d.starter = false; });

  /* ----- gear lever: seven sticky zones; drag to one and let go ----- */
  const gateEl = $('dGate');
  /** @type {{id:number, zone:Gear|null, since:number}|null} */
  let grab = null;

  /** Zone under a screen point, or null outside the gate. @param {number} cx @param {number} cy @returns {Gear|null} */
  function zoneAt(cx, cy) {
    const r = gateEl.getBoundingClientRect();
    const x = (cx - r.left) / r.width * G.w, y = (cy - r.top) / r.height * G.h;
    if (x < -20 || x > G.w + 20 || y < -30 || y > G.h + 30) return grab ? grab.zone : null; // slipped off: keep the last zone
    if (y > G.nTop && y < G.nBottom) return 'N';
    const col = x < G.w / 3 ? 0 : x < G.w * 2 / 3 ? 1 : 2;
    return SLOT[col + (y <= G.nTop ? 't' : 'b')];
  }
  /** @param {PointerEvent} e */
  function hover(e) {
    if (!grab) return;
    const z = zoneAt(e.clientX, e.clientY);
    if (z !== grab.zone) { grab.zone = z; grab.since = performance.now(); }
  }
  /** Reverse only counts once you have rested on it long enough. */
  const reverseReady = () => !!grab && grab.zone === 'R' && performance.now() - grab.since >= R_HOLD_MS;

  gateEl.addEventListener('pointerdown', (e) => {
    gateEl.setPointerCapture(e.pointerId);
    grab = {id:e.pointerId, zone:null, since:performance.now()};
    d.clutch = true; // your hand on the gear lever means your foot is on the clutch
    hover(e);
  });
  gateEl.addEventListener('pointermove', (e) => { if (grab && e.pointerId === grab.id) hover(e); });
  const gateUp = (/** @type {PointerEvent} */ e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const z = grab.zone;
    if (z === 'R' && !reverseReady()) toast('Hold on R a little longer to get reverse');
    else if (z) d.gear = z;
    grab = null;
    d.clutch = false;
  };
  gateEl.addEventListener('pointerup', gateUp);
  gateEl.addEventListener('pointercancel', gateUp);

  /** Centre of a zone in SVG units. @param {Gear} g */
  function zoneCentre(g) {
    if (g === 'N') return {x:G.w / 2, y:(G.nTop + G.nBottom) / 2};
    const k = Object.keys(SLOT).find((s) => SLOT[s] === g) || '0t';
    return {x:(Number(k[0]) + 0.5) * G.w / 3, y:k[1] === 't' ? G.nTop / 2 : (G.nBottom + G.h) / 2};
  }

  let lastDrawn = '';
  function drawGate() {
    const hov = grab ? grab.zone : null;
    const rProgress = hov === 'R' ? Math.min(1, (performance.now() - /** @type {{since:number}} */ (grab).since) / R_HOLD_MS) : 0;
    const key = `${d.gear},${hov},${rProgress.toFixed(2)}`;
    if (key === lastDrawn) return;
    lastDrawn = key;
    const cells = /** @type {Gear[]} */ (['1', '2', '4', 'R', '3', '5', 'N']).map((g) => {
      const c = zoneCentre(g), on = g === d.gear, hv = g === hov;
      const w = g === 'N' ? G.w - 8 : G.w / 3 - 8, h = g === 'N' ? G.nBottom - G.nTop - 6 : G.nTop - 8;
      return `<rect x="${c.x - w / 2}" y="${c.y - h / 2}" width="${w}" height="${h}" rx="9" fill="${hv ? 'rgba(255,178,62,.25)' : on ? 'rgba(230,235,210,.12)' : 'rgba(230,235,210,.03)'}" stroke="${on ? '#ffb23e' : 'rgba(230,235,210,.18)'}"/>
<text class="lbl${on ? ' on' : ''}" x="${c.x}" y="${c.y + 6}" text-anchor="middle">${g}</text>`;
    }).join('');
    const rc = zoneCentre('R');
    const ring = hov === 'R' ? `<circle cx="${rc.x}" cy="${rc.y}" r="18" fill="none" stroke="#ffb23e" stroke-width="3"
      stroke-dasharray="${(rProgress * 113).toFixed(1)} 113" transform="rotate(-90 ${rc.x} ${rc.y})"/>` : '';
    gateEl.innerHTML = `<svg viewBox="0 0 ${G.w} ${G.h}" aria-hidden="true">${cells}${ring}</svg>`;
    // Your thumb hides the zone under it, so the one you are on is also shown big above the gate.
    const tip = $('gateTip');
    tip.hidden = !hov;
    if (hov) tip.textContent = hov === 'R' && rProgress < 1 ? 'R …' : hov;
  }

  /* ----- gauges ----- */
  const speedo = createDial($('speedo'), {max:30, major:10, minor:2, label:'Speedometer', unit:'MPH'});
  $('speedo').insertAdjacentHTML('beforeend', '<div id="odo" class="odo">0000.0</div>'); // mileage counter, tenths
  const tacho = createDial($('tacho'), {max:3000, major:500, minor:100, label:'Rev counter', unit:'RPM ×100', red:2600, scale:100});
  const fuel = createDial($('fuel'), {max:4, major:2, minor:1, label:'Fuel', unit:'FUEL', labels:['E', '½', 'F'], redBelow:1});

  /** Call every frame while the driver station is shown. */
  function update() {
    const tt = thrTravel();
    thrKnob.style.transform = `translateY(${(tt - d.throttle * 2 * tt).toFixed(1)}px)`;
    setText('thrRead', d.throttle < 0.02 ? 'Idle' : Math.round(d.throttle * 100) + '%');
    startBtn.classList.toggle('off', !d.running);
    setText('startLbl', d.running ? 'RUN' : d.starter ? 'CRANK' : 'START');
    drawGate();
    setDial(tacho, d.rpm);
    setDial(speedo, Math.abs(d.speed) * 2.237);
    setDial(fuel, d.fuel * 4);
  }
  return {update};
}
