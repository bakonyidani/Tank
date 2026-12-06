// Loader: stowage, load times, safety, AUTO, belt changes.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLoader, orderLoad, stepLoader, safetyOn, fireBreech, STOWAGE} from '../js/loader.js';

/** Step a loader in 1/60 s frames for t seconds and collect what finished. */
function run(l, t) {
  const done = {up:0, coax:0, bow:0};
  for (let i = 0; i < Math.round(t * 60); i++) {
    const d = stepLoader(l, 1 / 60);
    for (const k of /** @type {const} */ (['up', 'coax', 'bow'])) if (d[k]) done[k]++;
  }
  return done;
}

test('starts empty but unblocked, with stowage per the M4 table', () => {
  const l = createLoader();
  assert.equal(l.ammo.ap + l.ammo.he, STOWAGE.main);
  assert.equal(l.breech, null);
  assert.equal(safetyOn(l), false);
  assert.equal(l.boxes, STOWAGE.boxes - 2);
  assert.equal(l.coax, STOWAGE.belt);
  assert.equal(l.bow, STOWAGE.belt);
});

test('a load takes 4 to 5.5 s, with the safety on meanwhile', () => {
  const l = createLoader();
  l.select = 'ap';
  const before = l.ammo.ap;
  assert.equal(orderLoad(l), null);
  assert.equal(l.ammo.ap, before - 1);
  assert.equal(safetyOn(l), true);
  run(l, 3.9);
  assert.equal(l.breech, null);
  run(l, 1.7);
  assert.equal(l.breech, 'ap');
  assert.equal(safetyOn(l), false);
});

test('orderLoad refuses when busy, loaded or out of that type', () => {
  const l = createLoader();
  orderLoad(l);
  assert.equal(orderLoad(l), 'Already loading');
  run(l, 6);
  assert.equal(orderLoad(l), 'Already loaded');
  fireBreech(l);
  l.ammo.he = 0;
  assert.match(/** @type {string} */ (orderLoad(l)), /No HE/);
});

test('fireBreech: nothing without a round; AUTO reloads the selected type', () => {
  const l = createLoader();
  assert.equal(fireBreech(l), null);
  orderLoad(l); run(l, 6);
  assert.equal(fireBreech(l), 'he');
  assert.equal(l.loading, null, 'no auto: stays empty');
  l.auto = true;
  orderLoad(l); run(l, 6);
  fireBreech(l);
  assert.ok(l.loading, 'auto: next load started');
});

test('coax belt change: one box, 7 to 9 s, and a 75 mm order waits for it', () => {
  const l = createLoader();
  l.coax = 0;
  run(l, 0.1);
  assert.equal(l.boxes, STOWAGE.boxes - 3);
  assert.equal(orderLoad(l), null);
  assert.equal(l.pending, true);
  assert.equal(l.loading, null);
  run(l, 6.8);
  assert.equal(l.coax, 0);
  const d = run(l, 2.2);
  assert.equal(d.coax, 1);
  assert.equal(l.coax, STOWAGE.belt);
  assert.ok(l.loading, 'pending load started after the belt');
});

test('coax change waits while a 75 mm load is under way', () => {
  const l = createLoader();
  orderLoad(l);
  l.coax = 0;
  run(l, 1);
  assert.equal(l.coaxReload, 0);
  run(l, 5);
  assert.ok(l.coaxReload > 0);
});

test('bow belt changes on its own, and nothing happens with no boxes left', () => {
  const l = createLoader();
  l.bow = 0;
  const d = run(l, 9.2);
  assert.equal(d.bow, 1);
  assert.equal(l.bow, STOWAGE.belt);
  l.boxes = 0; l.bow = 0; l.coax = 0;
  run(l, 10);
  assert.equal(l.bow, 0);
  assert.equal(l.coax, 0);
});
