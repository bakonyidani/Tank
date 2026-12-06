import {test} from 'node:test';
import assert from 'node:assert/strict';
import {overlap, touching, tankBox} from '../js/collide.js';

const house = {kind:'solid', name:'house', x:0, z:-20, hw:4, hl:4, heading:0};

test('tank box clear of a house, then touching its south wall', () => {
  assert.equal(touching({x:0, z:-10, heading:0}, [house]).solid, null);
  // Tank front is 2.955 m ahead of centre; house south wall at z = -16.
  assert.equal(touching({x:0, z:-12.9, heading:0}, [house]).solid, null);
  assert.equal(touching({x:0, z:-13.1, heading:0}, [house]).solid, house);
});

test('turned boxes: a corner gap passes, a rotated overlap is caught', () => {
  // Tank side by side with the house, 0.2 m gap, heading north.
  assert.equal(overlap(tankBox({x:4 + 1.31 + 0.2, z:-20, heading:0}), house), false);
  // Turn the tank 45°: its corners now reach into the house.
  assert.equal(overlap(tankBox({x:4 + 1.31 + 0.2, z:-20, heading:45}), house), true);
  // A house turned 45° near the tank's corner diagonal: separated along the diamond's edge.
  const diamond = {x:0, z:-10, hw:2, hl:2, heading:45};
  assert.equal(overlap(tankBox({x:0, z:-10 + 2.83 + 2.955 + 0.1, heading:0}), diamond), false);
  assert.equal(overlap(tankBox({x:0, z:-10 + 2.83 + 2.955 - 0.1, heading:0}), diamond), true);
});

test('posts are crushed once, "none" is ignored', () => {
  const post = {kind:'crush', name:'post', x:1, z:0, hw:0.1, hl:0.1, heading:0};
  const bush = {kind:'none', name:'bush', x:0, z:0, hw:1, hl:1, heading:0};
  const a = touching({x:0, z:0, heading:0}, [post, bush]);
  assert.deepEqual(a.crushed, [post]);
  assert.equal(a.solid, null);
  post.hit = true;
  assert.deepEqual(touching({x:0, z:0, heading:0}, [post]).crushed, []);
});

test('a tank trap is reported apart from solids', () => {
  const hog = {kind:'trap', name:'tank trap', x:0, z:-5, hw:0.9, hl:0.9, heading:30};
  const r = touching({x:0, z:-2, heading:0}, [hog]);
  assert.equal(r.trap, hog);
  assert.equal(r.solid, null);
  assert.equal(touching({x:4, z:-2, heading:0}, [hog]).trap, null);
});
