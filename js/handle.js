// Spring-loaded thumb handle: drag the knob along one axis, it snaps back to centre on release.
// value is -1..1 (x: + right, y: + up).

/**
 * @typedef {Object} Handle
 * @property {HTMLElement} el
 * @property {HTMLElement} knob
 * @property {'x'|'y'} axis
 * @property {number} value
 * @property {number|null} pointer
 */

/** @param {HTMLElement} el @param {'x'|'y'} axis @returns {Handle} */
export function createHandle(el, axis) {
  const knob = /** @type {HTMLElement} */ (el.querySelector('.knob'));
  /** @type {Handle} */
  const h = {el, knob, axis, value:0, pointer:null};
  /** @param {PointerEvent} e */
  const read = (e) => {
    const r = el.getBoundingClientRect();
    const travel = travelOf(h);
    const d = axis === 'x' ? e.clientX - (r.left + r.width / 2) : (r.top + r.height / 2) - e.clientY;
    h.value = Math.max(-1, Math.min(1, d / travel));
  };
  el.addEventListener('pointerdown', (e) => { h.pointer = e.pointerId; el.setPointerCapture(e.pointerId); read(e); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === h.pointer) read(e); });
  const up = (/** @type {PointerEvent} */ e) => { if (e.pointerId === h.pointer) { h.pointer = null; h.value = 0; } };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  return h;
}

/** @param {Handle} h */
function travelOf(h) {
  const len = h.axis === 'x' ? h.el.clientWidth : h.el.clientHeight;
  const k = h.axis === 'x' ? h.knob.offsetWidth : h.knob.offsetHeight;
  return Math.max(10, len / 2 - k / 2 - 4);
}

/** Draw the knob at a deflection (the handle's own value, or a keyboard value). @param {Handle} h @param {number} v */
export function drawHandle(h, v) {
  const t = (v * travelOf(h)).toFixed(1);
  h.knob.style.transform = h.axis === 'x' ? `translateX(${t}px)` : `translateY(${-t}px)`;
}

/** Progressive response: fine control near the centre. @param {number} v @param {number} power */
export const curve = (v, power) => Math.sign(v) * Math.pow(Math.abs(v), power);
