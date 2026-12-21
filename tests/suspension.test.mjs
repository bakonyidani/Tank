import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSetup, makeSim, placeSim, statics, step, findings, DT, PRESETS, G_STEEL } from '../suspension/sim.js';
import { PARTS, MINIMUM, dependents, prerequisites } from '../suspension/parts.js';

const all = () => Object.fromEntries(PARTS.map(p => [p.id, true]));
const bare = () => Object.fromEntries(PARTS.map(p => [p.id, MINIMUM.includes(p.id)]));
function run(c, has, secs, lift = 0, each = undefined) {
  const S = makeSim(), q = statics(c); placeSim(S, c, lift);
  for (let i = 0; i < secs / DT; i++) { step(S, c, q, has); each?.(S); }
  return S;
}

for (const p of Object.keys(PRESETS)) {
  test(`${p}: settles at the textbook ride height`, () => {
    const c = makeSetup(p); c.road = 'flat'; c.speed = 0;
    const S = run(c, all(), 8, 0.05), q = statics(c);
    assert.ok(Math.abs(S.th - q.th) < 0.025, `${S.th} vs ${q.th}`);
    assert.ok(Math.abs(S.N - (c.M + c.m) * 9.81) < 60);
  });
  test(`${p}: bounces at the textbook frequency without a shock`, () => {
    const c = makeSetup(p); c.road = 'flat'; c.speed = 0;
    const has = all(); has.shock = false;
    const q = statics(c), S = makeSim(); placeSim(S, c); S.vz = -0.35;
    let last = S.vz; const ups = [];
    for (let i = 0; i < 4 / DT; i++) { step(S, c, q, has); if (last < 0 && S.vz >= 0) ups.push(S.t); last = S.vz; }
    const hz = 1 / (ups[1] - ups[0]);
    assert.ok(Math.abs(hz / q.hz - 1) < 0.12, `${hz} vs ${q.hz}`);
  });
}
test('torque at 45 degrees matches the measured M113 bar (about 8 kNm)', () => {
  const T = statics(makeSetup('carrier')).k * Math.PI / 4;
  assert.ok(T > 6500 && T < 8500, String(T));
});
test('stress formula agrees with 16T / (pi d^3)', () => {
  const c = makeSetup('tank'), q = statics(c);
  assert.ok(Math.abs(q.tau - 16 * q.k * q.twist / (Math.PI * c.d ** 3)) < 1e3);
  assert.ok(G_STEEL > 7e10);
});
test('the shock calms the hull on a washboard at resonance', () => {
  const c = makeSetup('tank'); c.road = 'wash'; c.height = 0.08; c.speed = statics(c).hz * 5 * 3.6;
  const travel = has => { let lo = 9, hi = -9; run(c, has, 12, 0, S => { if (S.t > 6) { lo = Math.min(lo, S.z); hi = Math.max(hi, S.z); } }); return hi - lo; };
  const no = all(); no.shock = false;
  assert.ok(travel(no) > travel(all()) * 1.4);
});
test('without a bump stop a hard drop reaches steel', () => {
  const c = makeSetup('tank'); c.road = 'flat'; c.speed = 0; c.zeta = 0;
  const no = all(); no.bump = false;
  const A = run(c, all(), 2, 0.7), B = run(c, no, 2, 0.7);
  assert.ok(B.hits > 0 && B.gPeak >= 0 && A.hits <= B.hits);
});
test('no anchor means no spring: the hull sits on the stop', () => {
  const c = makeSetup('tank'); c.road = 'flat'; c.speed = 0;
  const has = all(); has.anchor = false;
  assert.ok(run(c, has, 6).th < -0.2);
});
test('a thin bar breaks', () => {
  const c = makeSetup('tank'); c.L = 1.6; c.d = 0.068; c.road = 'flat'; c.speed = 0; c.zeta = 0; c.M = 5000;
  assert.ok(run(c, all(), 2, 0.8).broken);
});
test('the bare minimum runs, then loses the wheel without its key washer', () => {
  const c = makeSetup('tank'); c.speed = 40;
  const S = run(c, bare(), 25);
  assert.ok(S.wheelOff && Number.isFinite(S.z));
  assert.ok(findings(S, c, statics(c), bare()).length > 3);
});
test('a complete station has nothing wrong on the default road', () => {
  const c = makeSetup('tank');
  assert.deepEqual(findings(run(c, all(), 30), c, statics(c), all()), []);
});
test('parts depend on each other sensibly', () => {
  assert.ok(dependents('arm').includes('nut'));
  assert.deepEqual(prerequisites('nut'), ['hull', 'arm', 'wheel', 'nut']);
});
