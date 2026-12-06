import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTerrain, heightAt, tiltAt, maxGrade, lengthFor, FLAT} from '../js/terrain.js';

const hill = {z:-100, height:7, length:lengthFor(7, 0.3), halfWidth:40, fade:30};
const T = createTerrain([hill]);
const tilt = {y:0, pitch:0, roll:0, grade:0};

test('hill: zero at the feet, full height on top, steepest grade as asked', () => {
  assert.equal(maxGrade(hill).toFixed(3), '0.300');
  assert.equal(heightAt(T, 0, hill.z + hill.length / 2), 0);
  assert.ok(Math.abs(heightAt(T, 0, hill.z) - 7) < 1e-9);
  // Numerical slope at mid-flank (a quarter of the way up from the south foot).
  const zq = hill.z + hill.length / 4, e = 0.01;
  const s = (heightAt(T, 0, zq - e) - heightAt(T, 0, zq + e)) / (2 * e);
  assert.ok(Math.abs(s - 0.3) < 1e-3, `${s}`);
  // Fades out to the side and is never negative.
  assert.equal(heightAt(T, 80, hill.z), 0);
  for (let x = -90; x <= 90; x += 7) for (let z = -160; z <= -40; z += 3) assert.ok(heightAt(T, x, z) >= 0);
  assert.equal(heightAt(FLAT, 3, -100), 0);
});

test('tilt: nose up driving north into the hill, nose down driving south off it, level across', () => {
  const zq = hill.z + hill.length / 4;
  tiltAt(T, 0, zq, 0, tilt);
  assert.ok(tilt.pitch > 0.25 && tilt.grade > 0.25, `${tilt.pitch}`);
  assert.ok(Math.abs(tilt.roll) < 1e-6);
  tiltAt(T, 0, zq, 180, tilt);
  assert.ok(tilt.pitch < -0.25);
  // Side-on (heading east): the slope rolls the hull; the north side (left) is higher, so right side down.
  tiltAt(T, 0, zq, 90, tilt);
  assert.ok(tilt.roll < -0.2 && Math.abs(tilt.pitch) < 1e-6, `${tilt.roll}`);
});
