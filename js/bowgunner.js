// Bow gunner's controls: an aim pad for the .30 cal in its ball mount (right thumb) and a fire button (left thumb).
// No sight and no reticle: the gunner looks through a fixed M6 periscope and walks the tracers onto the target.
// The pad is relative: put your thumb anywhere on it and drag. The gun stays where you leave it, like a ball mount does.

/**
 * @typedef {Object} BowGunner
 * @property {number} trav     degrees, + right
 * @property {number} elev     degrees, + up
 * @property {boolean} firing  trigger held
 */

/** Ball mount limits, degrees (approximate). */
export const BOW_LIMITS = {left:-20, right:20, down:-10, up:15};
/** Pad sensitivity: degrees of gun movement per pixel of thumb movement. */
const DEG_PER_PX = 0.18;

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
/** @param {number} v @param {number} a @param {number} b */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** @param {BowGunner} b @returns {{update:() => void}} */
export function createBowControls(b) {
  const pad = $('bAim'), knob = /** @type {HTMLElement} */ (pad.querySelector('.knob'));
  /** @type {{id:number, x:number, y:number}|null} */
  let grab = null;
  pad.addEventListener('pointerdown', (e) => {
    pad.setPointerCapture(e.pointerId);
    grab = {id:e.pointerId, x:e.clientX, y:e.clientY};
    pad.classList.add('on');
  });
  pad.addEventListener('pointermove', (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    b.trav = clamp(b.trav + (e.clientX - grab.x) * DEG_PER_PX, BOW_LIMITS.left, BOW_LIMITS.right);
    b.elev = clamp(b.elev - (e.clientY - grab.y) * DEG_PER_PX, BOW_LIMITS.down, BOW_LIMITS.up);
    grab.x = e.clientX;
    grab.y = e.clientY;
  });
  const padUp = (/** @type {PointerEvent} */ e) => {
    if (grab && e.pointerId === grab.id) { grab = null; pad.classList.remove('on'); }
  };
  pad.addEventListener('pointerup', padUp);
  pad.addEventListener('pointercancel', padUp);

  const fire = $('bFire');
  fire.addEventListener('pointerdown', (e) => { fire.setPointerCapture(e.pointerId); b.firing = true; });
  for (const t of ['pointerup', 'pointercancel']) fire.addEventListener(t, () => { b.firing = false; });

  /** Call every frame while the bow gunner station is shown. */
  function update() {
    // The knob shows where the gun points inside the mount's range.
    const r = pad.clientWidth / 2 - 30, rv = pad.clientHeight / 2 - 30;
    const fx = b.trav >= 0 ? b.trav / BOW_LIMITS.right : -b.trav / BOW_LIMITS.left;
    const fy = b.elev >= 0 ? b.elev / BOW_LIMITS.up : -b.elev / BOW_LIMITS.down;
    knob.style.transform = `translate(${(fx * r).toFixed(1)}px,${(-fy * rv).toFixed(1)}px)`;
    const tx = Math.abs(b.trav) < 0.5 ? 'ahead' : `${Math.abs(b.trav).toFixed(0)}° ${b.trav > 0 ? 'R' : 'L'}`;
    const ty = Math.abs(b.elev) < 0.5 ? 'level' : `${Math.abs(b.elev).toFixed(0)}° ${b.elev > 0 ? 'up' : 'down'}`;
    $('bAimRead').textContent = `${tx} · ${ty}`;
    fire.classList.toggle('on', b.firing);
  }
  return {update};
}
