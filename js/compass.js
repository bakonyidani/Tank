// Compass instrument: a card that turns so the heading sits under the fixed lubber line at the top,
// like the M4's hull compass. Degrees, with N E S W. An optional amber mark shows a second bearing
// (the commander's current vision block).

/**
 * @typedef {Object} Compass
 * @property {SVGGElement} card
 * @property {SVGGElement} mark
 * @property {HTMLElement} read
 */

/** @param {HTMLElement} host @param {string} label @returns {Compass} */
export function createCompass(host, label) {
  /** @type {string[]} */
  const p = [];
  for (let d = 0; d < 360; d += 10) {
    const a = (d - 90) * Math.PI / 180, major = d % 30 === 0;
    const r1 = 40, r2 = major ? 33 : 36.5;
    p.push(`<line x1="${(Math.cos(a) * r1).toFixed(1)}" y1="${(Math.sin(a) * r1).toFixed(1)}" x2="${(Math.cos(a) * r2).toFixed(1)}" y2="${(Math.sin(a) * r2).toFixed(1)}" stroke="#e6ebd2" stroke-width="${major ? 1.6 : 0.8}"/>`);
    if (major) {
      const t = {0:'N', 90:'E', 180:'S', 270:'W'}[d] ?? String(d / 10);
      const big = d % 90 === 0;
      p.push(`<text x="${(Math.cos(a) * 25).toFixed(1)}" y="${(Math.sin(a) * 25 + 3.5).toFixed(1)}" transform="rotate(${d} ${(Math.cos(a) * 25).toFixed(1)} ${(Math.sin(a) * 25).toFixed(1)})" text-anchor="middle" font-size="${big ? 11 : 8.5}" fill="${d === 0 ? '#ff6a4a' : '#e6ebd2'}" font-weight="${big ? 700 : 500}">${t}</text>`);
    }
  }
  host.innerHTML = `<svg viewBox="-48 -48 96 96" role="img" aria-label="${label}">
  <circle r="46" fill="#0f110a" stroke="#3a3e2c" stroke-width="3"/>
  <g class="card" font-family="Saira Condensed, sans-serif">${p.join('')}</g>
  <g class="mark"><path d="M0 -44 L4 -37 L-4 -37 Z" fill="#ffb23e"/></g>
  <path d="M0 -47 L0 -30" stroke="#ff6a4a" stroke-width="2.2"/>
</svg><div class="cread"></div>`;
  return {card:/** @type {SVGGElement} */ (host.querySelector('.card')), mark:/** @type {SVGGElement} */ (host.querySelector('.mark')),
    read:/** @type {HTMLElement} */ (host.querySelector('.cread'))};
}

/**
 * @param {Compass} c @param {number} heading degrees, clockwise from north
 * @param {number|null} [markBearing] a second bearing to mark on the card, or null
 */
export function setCompass(c, heading, markBearing = null) {
  const h = ((heading % 360) + 360) % 360;
  c.card.setAttribute('transform', `rotate(${(-h).toFixed(1)})`);
  c.mark.style.display = markBearing == null ? 'none' : '';
  if (markBearing != null) c.mark.setAttribute('transform', `rotate(${(markBearing - h).toFixed(1)})`);
  const t = String(Math.round(h) % 360).padStart(3, '0') + '°';
  if (c.read.textContent !== t) c.read.textContent = t;
}
