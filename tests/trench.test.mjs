import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTrenchState, stepTrench} from '../js/trench.js';

const narrow = {x1:-9, x2:9, zs:-10, width:2, depth:1.8};
const wide = {x1:-9, x2:9, zs:-10, width:3.2, depth:2.2};

/** Drive north from z = 0 in 5 cm steps for `dist` metres; return the events. */
function drive(list, dist, s = createTrenchState()) {
  const ev = [];
  for (let z = 0; z > -dist; z -= 0.05) { const e = stepTrench(s, list, 0, z - 0.05, 0, 0.05, 2.3); if (e) ev.push(e); }
  return {ev, s};
}

test('a 2 m trench is bridged: dip in, climb out, not stuck', () => {
  const {ev, s} = drive([narrow], 20);
  assert.deepEqual(ev, ['dip', 'climb']);
  assert.equal(s.stuck, false);
});

test('a 3.2 m trench: the tank tips in nose first and stays stuck', () => {
  const {ev, s} = drive([wide], 20);
  assert.deepEqual(ev, ['dip', 'tip']);
  assert.equal(s.stuck, true);
  assert.equal(s.tipDir, 1);
  // Pivots with the centre about 0.4 m past the lip, nose on the 2.2 m deep floor: roughly 30–40°.
  const deg = s.tipTarget * 180 / Math.PI;
  assert.ok(deg > 30 && deg < 42, `${deg}`);
});

test('driving past the end of a half-width trench misses it', () => {
  const half = {x1:2, x2:12, zs:-10, width:3.6, depth:2.2};
  assert.deepEqual(drive([half], 20).ev, []);
});
