// Fits the G1 ballistic coefficients in js/ballistics.js to the data we have, then prints the range table.
// Run: node tools/fit-ballistics.mjs   (plain Node, no packages)
import {makeRound, flyFlat, speedAt, superElevationMils} from '../js/ballistics.js';

const FT = 0.3048, YD = 0.9144;

/** Bisection on bc so that f(bc) hits a target (f must grow with bc). */
function solve(f, target, lo = 0.2, hi = 5) {
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) < target) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
/** Maximum range over elevations 0..60° (coarse then fine). @param {any} r @param {number} v0 */
function maxRange(r, v0) {
  let best = 0, bestA = 0;
  for (let a = 20; a <= 55; a += 1) { const x = flyFlat(r, a * Math.PI / 180, {v0, dt:1 / 50}).range; if (x > best) { best = x; bestA = a; } }
  return {range:best, deg:bestA};
}

// APC M61: 2,050 ft/s → 1,780 ft/s at ~850 yd.
const m61 = (bc) => makeRound({id:'ap', name:'APC M61', mass:6.79, v0:619, bc});
const bcAp = solve((bc) => speedAt(m61(bc), 850 * YD, 2050 * FT), 1780 * FT);
const ap = m61(bcAp);
console.log(`M61 bc ${bcAp.toFixed(3)}  check: max range ${(maxRange(ap, 619).range / YD).toFixed(0)} yd (data sheet 14,000)`);

// HE M48 supercharge: max range 14,000 yd at 604 m/s. Cross-check: normal charge 463 m/s → 11,400 yd.
const m48 = (bc) => makeRound({id:'he', name:'HE M48', mass:6.67, v0:604, bc});
const bcHe = solve((bc) => maxRange(m48(bc), 604).range, 14000 * YD);
const he = m48(bcHe);
console.log(`M48 bc ${bcHe.toFixed(3)}  max ${maxRange(he, 604).deg}°  check: normal charge ${(maxRange(he, 463).range / YD).toFixed(0)} yd (data sheet 11,400)`);

for (const r of [ap, he]) {
  console.log(`\n${r.name}, ${r.v0} m/s, bc ${r.bc.toFixed(3)}`);
  console.log('range m | elev mils | flight s | impact m/s');
  for (const x of [100, 200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000]) {
    const mils = superElevationMils(r, x);
    const f = flyFlat(r, mils * Math.PI / 3200);
    console.log(`${String(x).padStart(7)} | ${mils.toFixed(1).padStart(9)} | ${f.t.toFixed(2).padStart(8)} | ${f.v.toFixed(0).padStart(10)}`);
  }
}
