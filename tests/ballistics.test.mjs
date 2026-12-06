// Ballistics: drag table, integrator accuracy, and the fits the game relies on.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {g1Cd, makeRound, flyFlat, speedAt, superElevationMils, stepShot, createShot, ROUNDS, MG_ROUNDS, SHOT_DT, degToMils} from '../js/ballistics.js';

const FT = 0.3048, YD = 0.9144;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);

test('G1 table: hits its own points, interpolates between, clamps past Mach 3', () => {
  near(g1Cd(0), 0.2629, 1e-9);
  near(g1Cd(1), 0.4805, 1e-9);
  near(g1Cd(0.025), (0.2629 + 0.2558) / 2, 1e-9);
  near(g1Cd(5), 0.5133, 1e-9);
});

test('no drag limit: a huge bc flies close to the vacuum parabola', () => {
  const r = makeRound({id:'x', name:'x', mass:1, v0:300, bc:1e6});
  const th = 10 * Math.PI / 180;
  near(flyFlat(r, th).range, 300 ** 2 * Math.sin(2 * th) / 9.81, 1, 'range');
});

test('ground crossing: a landed shot sits at y = 0 and keeps its time consistent', () => {
  const s = createShot(ROUNDS.he, [0, 2, 0], [0, 0, -600]);
  let steps = 0;
  while (stepShot(s, SHOT_DT)) steps++;
  assert.equal(s.p[1], 0);
  assert.ok(s.t <= (steps + 1) * SHOT_DT + 1e-9 && s.t > steps * SHOT_DT - 1e-9);
});

test('SHOT_DT is fine enough: under 1 m against a 10x finer step at 3 km', () => {
  const th = superElevationMils(ROUNDS.ap, 3000) * Math.PI / 3200;
  const a = flyFlat(ROUNDS.ap, th).range, b = flyFlat(ROUNDS.ap, th, {dt:SHOT_DT / 10}).range;
  near(a, b, 1);
});

test('M61 fit: 2,050 ft/s falls to about 1,780 ft/s at 850 yd', () => {
  near(speedAt(ROUNDS.ap, 850 * YD, 2050 * FT) / FT, 1780, 10);
});

test('range table: superelevation hits its range, and grows with range', () => {
  let last = 0;
  for (const x of [200, 800, 1500, 2500]) {
    const mils = superElevationMils(ROUNDS.he, x);
    assert.ok(mils > last, `mils grow at ${x}`);
    last = mils;
    near(flyFlat(ROUNDS.he, mils * Math.PI / 3200).range, x, 2, `range at ${x}`);
  }
  // docs/ballistics.md: AP 1000 m = 14.8 mils, 1.77 s, 515 m/s
  const m = superElevationMils(ROUNDS.ap, 1000), f = flyFlat(ROUNDS.ap, m * Math.PI / 3200);
  near(m, 14.8, 0.1); near(f.t, 1.77, 0.01); near(f.v, 515, 1);
});

test('.30 ball and tracer slow down a lot more than the 75 mm', () => {
  const ball = flyFlat(MG_ROUNDS.ball, 0.002, {h0:2});
  assert.ok(ball.v < 0.85 * MG_ROUNDS.ball.v0);
  assert.ok(MG_ROUNDS.tracer.trace > 0 && MG_ROUNDS.ball.trace === 0);
});

test('degToMils', () => { assert.equal(degToMils(360), 6400); });
