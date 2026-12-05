// Browning M1919A4 .30 cal: a steady stream of rounds while the trigger is held,
// every fifth one a tracer, with the gun's natural spread.

/**
 * @typedef {Object} MachineGun
 * @property {number} wait    s until the next round can go
 * @property {number} count   rounds fired, for the tracer mix
 */

/** About 500 rounds a minute; belts loaded 4 ball : 1 tracer; spread about 1 mil either way. */
export const M1919 = {rpm:500, tracerEvery:5, spreadMils:1};

/** @returns {MachineGun} */
export const createMg = () => ({wait:0, count:0});

/**
 * Advance the gun. Calls shoot(isTracer, spreadX, spreadY) for each round this frame (spread in radians).
 * @param {MachineGun} g @param {boolean} trigger @param {number} dt @param {() => boolean} haveAmmo
 * @param {(tracer:boolean, sx:number, sy:number) => void} shoot
 */
export function stepMg(g, trigger, dt, haveAmmo, shoot) {
  g.wait -= dt;
  if (!trigger) { g.wait = Math.max(g.wait, 0); return; }
  const gap = 60 / M1919.rpm;
  while (g.wait <= 0) {
    if (!haveAmmo()) { g.wait = 0; return; }
    g.count++;
    const r = M1919.spreadMils * Math.PI / 3200;
    // Roughly normal spread: sum of two uniforms.
    shoot(g.count % M1919.tracerEvery === 0, (Math.random() + Math.random() - 1) * r, (Math.random() + Math.random() - 1) * r);
    g.wait += gap;
  }
}
