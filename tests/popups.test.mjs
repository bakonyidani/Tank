import test from 'node:test';
import assert from 'node:assert/strict';
import {planPopups, stepPopups, stepRoad, hitPopup, score, bearingFrom, roadX, roadHeading, POPUPS, ROAD_SPEED, ROAD_END, MAX_BEARING} from '../js/popups.js';
import {BOW_LIMITS} from '../js/bowgunner.js';

test('every pop-up stays inside the bow gun\'s arc, off the road and ahead for as long as it is up', () => {
  assert.ok(MAX_BEARING < BOW_LIMITS.right);
  for (let run = 0; run < 200; run++) {
    const list = planPopups();
    assert.equal(list.length, POPUPS);
    for (const p of list) {
      assert.ok(Math.abs(p.x - roadX(-p.z)) >= 5.9);
      for (let s = 0; s <= p.upFor + 0.35; s += 0.5) {
        const u = p.popAt + s * ROAD_SPEED;
        assert.ok(Math.abs(bearingFrom(u, p.x, p.z)) < 20, `bearing ${bearingFrom(u, p.x, p.z)}`);
        assert.ok(-p.z - u > 9, `only ${-p.z - u} m ahead`);
      }
    }
  }
});

test('both sides are used and no two runs are alike', () => {
  const a = planPopups(), b = planPopups();
  assert.notDeepEqual(a.map((p) => p.x), b.map((p) => p.x));
  const many = Array.from({length:20}, () => planPopups()).flat();
  const right = many.filter((p) => p.x > roadX(-p.z)).length / many.length;
  assert.ok(right > 0.35 && right < 0.65);
});

test('a whole run: the tank reaches the end and stops, every target shows once, hits are counted', () => {
  const list = planPopups(), d = {u:0, v:0, accel:0}, s = {hits:0, shown:0};
  let t = 0;
  while (t < 400 && !(d.v === 0 && d.u > ROAD_END)) {
    stepRoad(d, 1 / 60); stepPopups(list, d.u, 1 / 60); t += 1 / 60;
    if (list[3].state === 'up') { assert.equal(hitPopup(list[3]), true); assert.equal(hitPopup(list[3]), false); }
  }
  assert.ok(t > 120 && t < 240, `${t} s`);
  assert.ok(list.every((p) => p.state === 'done'));
  assert.deepEqual(score(list, s), {hits:1, shown:POPUPS});
});

test('the heading follows the road', () => {
  for (let u = 0; u < ROAD_END; u += 20) {
    const h = Math.atan2(roadX(u + 0.01) - roadX(u - 0.01), 0.02) * 180 / Math.PI;
    assert.ok(Math.abs(h - roadHeading(u)) < 0.01);
  }
});
