// M1919: rate of fire, tracer mix, ammo cut-off.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMg, stepMg, M1919} from '../js/mg.js';

test('about 500 rounds a minute, every fifth a tracer, frame-rate independent', () => {
  for (const fps of [30, 60, 144]) {
    const g = createMg();
    let n = 0, tracers = 0;
    for (let i = 0; i < 60 * fps; i++) stepMg(g, true, 1 / fps, () => true, (t) => { n++; if (t) tracers++; });
    assert.ok(Math.abs(n - M1919.rpm) <= 1, `${fps} fps: ${n}`);
    assert.equal(tracers, Math.floor(n / 5));
  }
});

test('stops when the belt is empty', () => {
  const g = createMg();
  let left = 7, n = 0;
  for (let i = 0; i < 600; i++) stepMg(g, true, 1 / 60, () => left > 0, () => { left--; n++; });
  assert.equal(n, 7);
});

test('a released trigger does not bank shots for the next burst', () => {
  const g = createMg();
  for (let i = 0; i < 600; i++) stepMg(g, false, 1 / 60, () => true, () => assert.fail('fired'));
  let n = 0;
  stepMg(g, true, 1 / 60, () => true, () => n++);
  assert.equal(n, 1);
});

test('spread stays within the 1 mil limit', () => {
  const g = createMg(), lim = M1919.spreadMils * Math.PI / 3200;
  for (let i = 0; i < 600; i++) stepMg(g, true, 1 / 60, () => true, (_, sx, sy) => assert.ok(Math.abs(sx) <= lim && Math.abs(sy) <= lim));
});
