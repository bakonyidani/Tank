// Compass readout and rotation, with stand-in elements (no DOM needed).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setCompass} from '../js/compass.js';

const fake = () => {
  const attrs = (o) => Object.assign(o, {setAttribute(k, v) { this[k] = v; }});
  return {card:attrs({}), mark:attrs({style:{display:''}}), read:{textContent:''}};
};

test('readout wraps to 000–359 and pads to three digits', () => {
  const c = /** @type {any} */ (fake());
  for (const [h, s] of [[0, '000°'], [7, '007°'], [-10, '350°'], [359.6, '000°'], [725, '005°']]) {
    setCompass(c, h);
    assert.equal(c.read.textContent, s, `heading ${h}`);
  }
});

test('the card turns against the heading; the mark is hidden without a bearing', () => {
  const c = /** @type {any} */ (fake());
  setCompass(c, 90);
  assert.equal(c.card.transform, 'rotate(-90.0)');
  assert.equal(c.mark.style.display, 'none');
  setCompass(c, 90, 150);
  assert.equal(c.mark.style.display, '');
  assert.equal(c.mark.transform, 'rotate(60.0)');
});
