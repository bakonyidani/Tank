// Hull motion: recoil rocking decays, still tank stays still, stabilizer works against the pitch.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHullMotion, stepHull, recoil} from '../js/hullmotion.js';

/** Peak |pitch| over a time window. */
function peak(m, t, speed = 0, turret = 0) {
  let p = 0;
  for (let i = 0; i < Math.round(t * 60); i++) { stepHull(m, speed, 0, turret, 1 / 60); p = Math.max(p, Math.abs(m.pitch)); }
  return p;
}

test('standing still with nothing happening: no motion', () => {
  const m = createHullMotion();
  assert.equal(peak(m, 5), 0);
});

test('recoil rocks the hull nose-up first and dies out over a few seconds', () => {
  const m = createHullMotion();
  recoil(m, 0);
  stepHull(m, 0, 0, 0, 1 / 60);
  assert.ok(m.pitch > 0, 'nose lifts when firing forward');
  const first = peak(m, 1), later = peak(m, 2), end = peak(m, 4);
  assert.ok(first > 0.5 && first < 3, `first ${first}`);
  assert.ok(end < first * 0.15, `after 3+ s ${end} vs ${first}`);
  assert.ok(later < first);
});

test('firing over the side rolls rather than pitches', () => {
  const m = createHullMotion();
  recoil(m, 90);
  peak(m, 0.3);
  assert.ok(Math.abs(m.roll) > Math.abs(m.pitch) * 5);
});

test('stabilizer pushes the gun against the hull pitch', () => {
  const m = createHullMotion();
  recoil(m, 0);
  peak(m, 0.25);
  assert.ok(Math.sign(m.stab) === -Math.sign(m.pitch) || Math.abs(m.pitch) < 0.05);
});

test('stable at very uneven frame times', () => {
  const m = createHullMotion();
  recoil(m, 30);
  for (let i = 0; i < 200; i++) stepHull(m, 8, i % 2 ? 3 : -3, 30, i % 3 ? 0.1 : 0.001);
  assert.ok(Number.isFinite(m.pitch) && Math.abs(m.pitch) < 10);
});
