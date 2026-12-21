import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSetup, makeSim, placeSim, statics, step, shockLength, HARD, DT, PRESETS, G_STEEL } from '../suspension/sim.js';
import { PIECES, offered, validOrder, freeSlots } from '../suspension/parts.js';

function run(c, secs, lift = 0, each = undefined) {
  const S = makeSim(), q = statics(c); placeSim(S, c, lift);
  for (let i = 0; i < secs / DT; i++) { step(S, c, q); each?.(S); }
  return S;
}

for (const p of Object.keys(PRESETS)) {
  test(`${p}: settles at the textbook ride height`, () => {
    const c = makeSetup(p); c.road = 'flat'; c.speed = 0;
    const S = run(c, 8, 0.05), q = statics(c);
    assert.ok(Math.abs(S.th - q.th) < 0.025, `${S.th} vs ${q.th}`);
    assert.ok(Math.abs(S.N - (c.M + c.m) * 9.81) < 60);
  });
  test(`${p}: bounces at the textbook frequency without a shock`, () => {
    const c = makeSetup(p); c.road = 'flat'; c.speed = 0;
    c.zeta = 0;
    const q = statics(c), S = makeSim(); placeSim(S, c); S.vz = -0.35;
    let last = S.vz; const ups = [];
    for (let i = 0; i < 4 / DT; i++) { step(S, c, q); if (last < 0 && S.vz >= 0) ups.push(S.t); last = S.vz; }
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
  const travel = zeta => { c.zeta = zeta; let lo = 9, hi = -9; run(c, 12, 0, S => { if (S.t > 6) { lo = Math.min(lo, S.z); hi = Math.max(hi, S.z); } }); return hi - lo; };
  assert.ok(travel(0) > travel(0.3) * 1.4);
});
test('a thin bar breaks', () => {
  const c = makeSetup('tank'); c.L = 1.6; c.d = 0.068; c.road = 'flat'; c.speed = 0; c.zeta = 0; c.M = 5000;
  assert.ok(run(c, 2, 0.8).broken);
});
test('the default station survives its worst road', () => {
  const c = makeSetup('tank'); c.speed = 70; c.height = 0.4;
  for (const r of ['wash', 'logs', 'rough', 'ditch']) { c.road = r; assert.ok(Number.isFinite(run(c, 20).z), r); }
});
test('every piece can be fitted, fasteners straight after their part', () => {
  for (const pick of [0, 1]) {
    const on = ['hull:0'];
    while (offered(on).length) {
      const o = offered(on), p = o[Math.min(pick, o.length - 1)];
      assert.ok(o.length <= 2);
      on.push(`${p.id}:${freeSlots(on, p.id).at(-pick)}`);
      if (p.id === 'anchor') assert.deepEqual(offered(on).map(x => x.id), ['anchorBolt']);
    }
    assert.equal(on.length, PIECES + 1);
    assert.deepEqual(validOrder(on), on);
  }
});
test('a damaged saved order is cut back to its valid start', () => {
  assert.deepEqual(validOrder(['hull:0', 'anchor:0', 'wheel:0', 'arm:0']), ['hull:0', 'anchor:0']);
  assert.deepEqual(validOrder(['hull:0', 'anchor:0', 'anchorBolt:9']), ['hull:0', 'anchor:0']);
  assert.deepEqual(validOrder(null), ['hull:0']);
});
test('the shock can telescope over the whole arm travel', () => {
  const c = makeSetup('tank'), min = shockLength(c.a, HARD), max = shockLength(c.a, (c.free + 6) * Math.PI / 180);
  assert.ok(2 * min - 0.08 - max > 0.03, `${min} ${max}`); // rod still 3 cm inside the body
});
