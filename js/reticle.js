// Telescope reticle drawn in mils, modelled on WW2 US 75 mm sight reticles:
// a boresight cross, a horizontal deflection scale every 5 mils, and range lines under the centre
// for AP (right) and HE (left), in hundreds of metres. Labels at 800 m steps, ticks every 400 m.
import {ROUNDS, superElevationMils, degToMils} from './ballistics.js';

/** @param {number} fovDeg true field of view of the telescope @returns {string} SVG markup */
export function buildReticle(fovDeg) {
  const R = degToMils(fovDeg) / 2; // radius of the field in mils
  /** @type {string[]} */
  const p = [];
  const line = (/** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ x2, /** @type {number} */ y2) =>
    p.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}"/>`);
  const text = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ s, /** @type {string} */ anchor) =>
    p.push(`<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" text-anchor="${anchor}">${s}</text>`);

  // Deflection scale: ticks every 5 mils, long ticks and numbers every 10.
  line(-40, 0, -3, 0); line(3, 0, 40, 0);
  for (let m = 5; m <= 40; m += 5) {
    const h = m % 10 ? 1.5 : 3;
    line(m, -h, m, 0); line(-m, -h, -m, 0);
    if (m % 10 === 0) { text(m, -5, String(m / 10), 'middle'); text(-m, -5, String(m / 10), 'middle'); }
  }
  // Boresight: a small open cross. Everything else hangs below it.
  line(0, -8, 0, -3);
  line(0, 3, 0, R * 0.92);

  // Range lines: where to put the target to hit it at that range.
  const ranges = [400, 800, 1200, 1600, 2000, 2400];
  for (const rng of ranges) {
    const ap = superElevationMils(ROUNDS.ap, rng);
    line(0, ap, rng % 800 ? 3 : 5, ap);
    if (rng % 800 === 0) text(7, ap + 2, String(rng / 100), 'start');
  }
  for (const rng of ranges.slice(0, 5)) {
    const he = superElevationMils(ROUNDS.he, rng);
    line(rng % 800 ? -3 : -5, he, 0, he);
    if (rng % 800 === 0) text(-7, he + 2, String(rng / 100), 'end');
  }
  text(8, R * 0.84, 'AP', 'start');
  text(-8, R * 0.84, 'HE', 'end');

  return `<svg viewBox="${-R} ${-R} ${2 * R} ${2 * R}" class="ret" aria-hidden="true">
<g stroke="#0b0d08" stroke-width="1.3" vector-effect="non-scaling-stroke" fill="none" style="vector-effect:non-scaling-stroke">${p.filter((s) => s.startsWith('<line')).join('')}</g>
<g fill="#0b0d08" font-size="${(R * 0.08).toFixed(1)}" font-family="Saira Condensed, sans-serif">${p.filter((s) => s.startsWith('<text')).join('')}</g>
</svg>`;
}
