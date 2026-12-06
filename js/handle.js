// Thumb handles: drag a knob along one axis.
// 'bi'   spring-loaded, centre rest, value -1..1 (x: + right, y: + up)
// 'pull' spring-loaded, rests at the top, pulled down gives 0..1 (driver's tillers)
// 'set'  stays where you leave it, 0 at the bottom .. 1 at the top (hand throttle)

/** @typedef {'bi'|'pull'|'set'} HandleMode */

/**
 * @typedef {Object} Handle
 * @property {HTMLElement} el
 * @property {HTMLElement} knob
 * @property {'x'|'y'} axis
 * @property {HandleMode} mode
 * @property {number} value
 * @property {number|null} pointer
 */

/** @param {HTMLElement} el @param {'x'|'y'} axis @param {HandleMode} [mode] @returns {Handle} */
export function createHandle(el, axis, mode = 'bi') {
  const knob = /** @type {HTMLElement} */ (el.querySelector('.knob'));
  /** @type {Handle} */
  const h = {el, knob, axis, mode, value:0, pointer:null};
  /** @param {PointerEvent} e */
  const read = (e) => {
    const r = el.getBoundingClientRect();
    const travel = travelOf(h);
    if (mode === 'bi') {
      const d = axis === 'x' ? e.clientX - (r.left + r.width / 2) : (r.top + r.height / 2) - e.clientY;
      h.value = clamp(d / travel, -1, 1);
    } else {
      // distance from the top end of the slot, over the full travel
      const fromTop = (e.clientY - (r.top + r.height / 2)) / (2 * travel) + 0.5;
      h.value = clamp(mode === 'pull' ? fromTop : 1 - fromTop, 0, 1);
    }
  };
  el.addEventListener('pointerdown', (e) => { h.pointer = e.pointerId; el.setPointerCapture(e.pointerId); read(e); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === h.pointer) read(e); });
  const up = (/** @type {PointerEvent} */ e) => {
    if (e.pointerId !== h.pointer) return;
    h.pointer = null;
    if (mode !== 'set') h.value = 0;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  drawHandle(h, h.value);
  return h;
}

/** @param {number} v @param {number} a @param {number} b */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** @param {Handle} h */
function travelOf(h) {
  const len = h.axis === 'x' ? h.el.clientWidth : h.el.clientHeight;
  const k = h.axis === 'x' ? h.knob.offsetWidth : h.knob.offsetHeight;
  return Math.max(10, len / 2 - k / 2 - 4);
}

/** Knob positions drawn so far; cleared on resize, when the travel in pixels changes. @type {WeakMap<Handle, number>} */
let drawn = new WeakMap();
window.addEventListener('resize', () => { drawn = new WeakMap(); });

/**
 * Draw the knob at a value (the handle's own, or a keyboard value). Does nothing if it is already there,
 * so calling it every frame costs no layout work.
 * @param {Handle} h @param {number} v
 */
export function drawHandle(h, v) {
  if (drawn.get(h) === v) return;
  drawn.set(h, v);
  const travel = travelOf(h);
  let px;
  if (h.mode === 'bi') px = h.axis === 'x' ? v * travel : -v * travel;
  else if (h.mode === 'pull') px = -travel + v * 2 * travel;
  else px = travel - v * 2 * travel;
  h.knob.style.transform = h.axis === 'x' ? `translateX(${px.toFixed(1)}px)` : `translateY(${px.toFixed(1)}px)`;
}

/** Progressive response: fine control near the centre. @param {number} v @param {number} power */
export const curve = (v, power) => Math.sign(v) * Math.pow(Math.abs(v), power);
