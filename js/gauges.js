// Round instrument dials (speedometer, tachometer) as SVG with a moving needle.

const SWEEP = 270;   // degrees of needle travel
const START = -225;  // angle of zero, measured like a clock hand from 12 o'clock, minus 90

/**
 * @typedef {Object} Dial
 * @property {SVGLineElement} needle
 * @property {number} max
 */

/**
 * @param {HTMLElement} host
 * @param {{max:number, major:number, minor:number, label:string, unit:string, red?:number, redBelow?:number, scale?:number, labels?:string[]}} o
 *   scale divides the printed numbers (e.g. 100 for rpm ×100)
 * @returns {Dial}
 */
export function createDial(host, o) {
  /** @type {string[]} */
  const marks = [];
  const ang = (/** @type {number} */ v) => (START + v / o.max * SWEEP) * Math.PI / 180;
  for (let v = 0; v <= o.max + 1e-6; v += o.minor) {
    const major = Math.abs(v / o.major - Math.round(v / o.major)) < 1e-6;
    const a = ang(v), r1 = 40, r2 = major ? 32 : 36;
    const red = (o.red != null && v >= o.red) || (o.redBelow != null && v < o.redBelow);
    marks.push(`<line x1="${(Math.cos(a) * r1).toFixed(1)}" y1="${(Math.sin(a) * r1).toFixed(1)}" x2="${(Math.cos(a) * r2).toFixed(1)}" y2="${(Math.sin(a) * r2).toFixed(1)}" stroke="${red ? '#d8392b' : '#e6ebd2'}" stroke-width="${major ? 2 : 1}"/>`);
    if (major) {
      marks.push(`<text x="${(Math.cos(a) * 24).toFixed(1)}" y="${(Math.sin(a) * 24 + 3.5).toFixed(1)}" text-anchor="middle">${o.labels ? o.labels[Math.round(v / o.major)] : Math.round(v / (o.scale || 1))}</text>`);
    }
  }
  host.innerHTML = `<svg viewBox="-48 -48 96 96" role="img" aria-label="${o.label}">
  <circle r="46" fill="#0f110a" stroke="#3a3e2c" stroke-width="3"/>
  <g font-size="10" fill="#e6ebd2" font-family="Saira Condensed, sans-serif">${marks.join('')}
    <text y="20" text-anchor="middle" font-size="9" fill="rgba(230,235,210,.6)">${o.unit}</text></g>
  <line class="needle" x1="0" y1="0" x2="0" y2="0" stroke="#ffb23e" stroke-width="2.5" stroke-linecap="round"/>
  <circle r="4" fill="#3a3e2c"/>
</svg>`;
  const dial = {needle:/** @type {SVGLineElement} */ (host.querySelector('.needle')), max:o.max};
  setDial(dial, 0);
  return dial;
}

/** Move the needle; skipped when it would not move visibly. @param {Dial} d @param {number} v */
export function setDial(d, v) {
  const a = (START + Math.max(0, Math.min(d.max, v)) / d.max * SWEEP) * Math.PI / 180;
  const x = (Math.cos(a) * 34).toFixed(1), y = (Math.sin(a) * 34).toFixed(1);
  if (d.needle.getAttribute('x2') === x && d.needle.getAttribute('y2') === y) return;
  d.needle.setAttribute('x2', x);
  d.needle.setAttribute('y2', y);
}
