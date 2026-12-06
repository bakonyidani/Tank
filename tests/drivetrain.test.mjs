// Powertrain: start, idle, stall, top speed, brakes, fuel.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEngine, stepDrivetrain, rpmOf, GEARS} from '../js/drivetrain.js';

const MPH = 0.44704, DT = 1 / 60;
/** @param {any} e @param {any} inp @param {number} v @param {number} t */
function drive(e, inp, v, t) {
  const events = [];
  for (let i = 0; i < Math.round(t / DT); i++) { const r = stepDrivetrain(e, inp, v, DT); v = r.v; if (r.event) events.push(r.event); }
  return {v, events};
}
const input = (o) => ({gear:'N', clutch:false, throttle:0, brake:0, starter:false, ...o});
function started() {
  const e = createEngine();
  drive(e, input({starter:true}), 0, 2);
  drive(e, input(), 0, 3);
  return e;
}

test('engine starts off and only cranks in neutral (or with the clutch in)', () => {
  const e = createEngine();
  assert.equal(e.running, false);
  drive(e, input({gear:'1', starter:true}), 0, 2);
  assert.equal(e.running, false);
  const r = drive(e, input({starter:true}), 0, 2);
  assert.equal(e.running, true);
  assert.ok(r.events.includes('start'));
});

test('idles at about 500 rpm', () => {
  const e = started();
  const rpm = rpmOf(e);
  assert.ok(rpm > 420 && rpm < 600, `${rpm}`);
});

test('pulling away in 5th from rest stalls; restart works after', () => {
  const e = started();
  const r = drive(e, input({gear:'5', throttle:0.2}), 0, 3);
  assert.ok(r.events.includes('stall'));
  drive(e, input({starter:true}), 0, 2);
  assert.equal(e.running, true);
});

test('pulls away in 1st, and tops out near 26 mph in 5th', () => {
  const e = started();
  let v = 0;
  for (const g of ['1', '2', '3', '4', '5']) {
    v = drive(e, input({gear:g, clutch:true, throttle:1}), v, 0.3).v;
    v = drive(e, input({gear:g, throttle:1}), v, g === '5' ? 90 : 12).v;
    assert.ok(e.running, `running in ${g}`);
  }
  assert.ok(Math.abs(v / MPH - 26) < 1.5, `${(v / MPH).toFixed(1)} mph`);
});

test('reverse goes backwards', () => {
  const e = started();
  const {v} = drive(e, input({gear:'R', throttle:0.5}), 0, 5);
  assert.ok(v < -0.5, `${v}`);
  assert.ok(GEARS.R < 0);
});

test('both brakes stop a moving tank and it stays put', () => {
  const e = started();
  const {v} = drive(e, input({gear:'N', brake:1}), 10, 4);
  assert.equal(v, 0);
});

test('fuel goes down while running, not while off', () => {
  const e = started(), f0 = e.fuel;
  drive(e, input({throttle:1}), 0, 10);
  assert.ok(e.fuel < f0);
  const off = createEngine(), f1 = off.fuel;
  drive(off, input(), 0, 10);
  assert.equal(off.fuel, f1);
});

// Slopes. grade is the sine of the slope; a percent grade p is sin(atan(p)).
const slope = (p) => Math.sin(Math.atan(p));

test('rolls down a slope in neutral and speeds up; the brakes hold it', () => {
  const e = started();
  const r = drive(e, input({grade:-slope(0.2)}), 0, 5);
  assert.ok(r.v > 4, `${r.v}`);
  const held = drive(e, input({grade:-slope(0.2), brake:1}), 0, 5);
  assert.equal(held.v, 0);
});

test('climbs 55 % in 1st, not in 3rd', () => {
  const e = started();
  const up = drive(e, input({gear:'1', throttle:1, grade:slope(0.55)}), 0, 8);
  assert.ok(up.v > 0.3, `1st: ${up.v}`);
  assert.ok(!up.events.includes('stall'));
  const e3 = started();
  const r3 = drive(e3, input({gear:'3', throttle:1, grade:slope(0.55)}), 2, 6);
  assert.ok(r3.v <= 0.05 || r3.events.includes('stall'), `3rd: ${r3.v}`);
});

test('engine braking holds the speed down a hill in 2nd', () => {
  const coast = drive(started(), input({grade:-slope(0.15)}), 2, 15).v;
  const e = started();
  const geared = drive(e, input({gear:'2', grade:-slope(0.15)}), 2, 15).v;
  assert.ok(geared < coast / 2, `in 2nd ${geared}, coasting ${coast}`);
});

test('grade table: steeper in lower gears, about 60 % in 1st', async () => {
  const {gradeTable} = await import('../js/drivetrain.js');
  const t = gradeTable();
  assert.ok(t['1'].grade > 0.55 && t['1'].grade < 0.66, `${t['1'].grade}`);
  for (const [a, b] of [['1', '2'], ['2', '3'], ['3', '4'], ['4', '5']]) assert.ok(t[a].grade > t[b].grade);
});
