// Top-down orientation icon: hull fixed pointing up, turret drawn at its traverse,
// and (for the commander) the six cupola vision blocks with the active one and its field of view.
// Plain SVG string building; call updateOrientation() every frame or on change.

const K = 15; // SVG units per metre
const SVGNS = 'http://www.w3.org/2000/svg';

/** Hull outline seen from above, metres: x right, z rear (+). */
const HULL = [[-1.29, -2.7], [1.29, -2.7], [1.29, 2.98], [-1.29, 2.98]];
const TURRET_Z = 0.05;                 // ring centre behind hull centre
const CUPOLA = {x:0.4, z:0.3};         // turret-local
const BLOCK_FOV = 70;                  // degrees, matches the periscope view

/**
 * @typedef {Object} OrientationIcon
 * @property {SVGSVGElement} svg
 * @property {SVGGElement} turret
 * @property {SVGGElement} blocks
 * @property {SVGPathElement} wedge
 */

/** @param {number} m */
const u = (m) => (m * K).toFixed(1);

/** Turret plan: squarish oval plus tapered bustle, as an SVG path in turret-local units. */
function turretPath() {
  /** @type {string[]} */
  const pts = [];
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
    const pw = (/** @type {number} */ v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / 2.6);
    const x = pw(s) * 0.95, z = c > 0 ? -pw(c) * 1.0 : -pw(c) * 1.08;
    pts.push(`${u(x)} ${u(z)}`);
  }
  const bustle = `M${u(-0.65)} ${u(0.6)}L${u(-0.52)} ${u(1.43)}L${u(0.52)} ${u(1.43)}L${u(0.65)} ${u(0.6)}Z`;
  return `M${pts.join('L')}Z${bustle}`;
}

/** @param {HTMLElement} host @returns {OrientationIcon} */
export function createOrientation(host) {
  const hull = HULL.map(([x, z]) => `${u(x)} ${u(z)}`).join('L');
  host.innerHTML = `
<svg viewBox="-55 -55 110 110" role="img" aria-label="Tank orientation">
  <path d="M${hull}Z" fill="rgba(90,98,52,.55)" stroke="rgba(230,235,210,.75)" stroke-width="1.2"/>
  <path d="M0 ${u(-2.7)}l-4 6h8z" fill="rgba(230,235,210,.85)"/>
  <g class="tur" transform="translate(0 ${u(TURRET_Z)})">
    <path class="wedge" fill="rgba(255,178,62,.28)" stroke="rgba(255,178,62,.7)" stroke-width=".6"/>
    <path d="${turretPath()}" fill="rgba(60,66,34,.95)" stroke="#e6ebd2" stroke-width="1.2" fill-rule="nonzero"/>
    <line x1="0" y1="${u(-0.9)}" x2="0" y2="${u(-2.95)}" stroke="#e6ebd2" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="${u(CUPOLA.x)}" cy="${u(CUPOLA.z)}" r="${u(0.37)}" fill="#2a2e1c" stroke="#e6ebd2" stroke-width=".8"/>
    <g class="blocks"></g>
  </g>
</svg>`;
  const svg = /** @type {SVGSVGElement} */ (host.querySelector('svg'));
  const turret = /** @type {SVGGElement} */ (svg.querySelector('.tur'));
  const blocks = /** @type {SVGGElement} */ (svg.querySelector('.blocks'));
  const wedge = /** @type {SVGPathElement} */ (svg.querySelector('.wedge'));
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, r = 0.37;
    const c = document.createElementNS(SVGNS, 'circle');
    c.setAttribute('cx', u(CUPOLA.x + Math.sin(a) * r));
    c.setAttribute('cy', u(CUPOLA.z - Math.cos(a) * r));
    c.setAttribute('r', '1.6');
    blocks.appendChild(c);
  }
  return {svg, turret, blocks, wedge};
}

/**
 * @param {OrientationIcon} icon
 * @param {number} turretDeg traverse relative to hull, clockwise
 * @param {number|null} block active cupola block 0..5, or null to hide the blocks
 */
export function updateOrientation(icon, turretDeg, block) {
  // Only touch the SVG when what it shows has changed.
  const key = `${turretDeg.toFixed(1)},${block}`;
  if (icon.svg.dataset.key === key) return;
  icon.svg.dataset.key = key;
  icon.turret.setAttribute('transform', `translate(0 ${u(TURRET_Z)}) rotate(${turretDeg.toFixed(2)})`);
  icon.blocks.style.display = block == null ? 'none' : '';
  icon.wedge.style.display = block == null ? 'none' : '';
  if (block == null) return;
  icon.blocks.childNodes.forEach((n, i) => {
    /** @type {SVGCircleElement} */ (n).setAttribute('fill', i === block ? '#ffb23e' : 'rgba(230,235,210,.55)');
  });
  const a = block * Math.PI / 3, h = BLOCK_FOV / 2 * Math.PI / 180, L = 3.2;
  const cx = CUPOLA.x, cz = CUPOLA.z;
  const p1 = [cx + Math.sin(a - h) * L, cz - Math.cos(a - h) * L], p2 = [cx + Math.sin(a + h) * L, cz - Math.cos(a + h) * L];
  icon.wedge.setAttribute('d', `M${u(cx)} ${u(cz)}L${u(p1[0])} ${u(p1[1])}L${u(p2[0])} ${u(p2[1])}Z`);
}
