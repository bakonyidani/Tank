// M4A3 Sherman powertrain. Steering lives in main.js (updateDrive).
// Ford GAA V8 → dry clutch → 5-speed synchromesh → controlled differential → final drives → sprockets.
// The clutch slips while it bites, so dropping it in a high gear from rest, or stopping in gear, stalls the engine.

/** Gearbox ratios (theshermantank.com). Reverse turns the other way. @type {Record<string, number>} */
export const GEARS = {R:-5.65, N:0, 1:7.56, 2:3.11, 3:1.78, 4:1.11, 5:0.73};

const P = {
  mass:30300,           // kg, M4A3(75)W combat loaded
  sprocketR:0.326,      // m, drive sprocket pitch radius
  // Differential bevel × final drive. Calibrated so 5th at the 2,600 rpm governor gives 26 mph, the quoted top speed.
  final:10.47,
  efficiency:0.88,
  engineJ:2.2,          // kg·m², crank, flywheel and clutch
  idleRpm:500,
  governorRpm:2600,
  stallRpm:280,
  clutchMax:2600,       // N·m, more than the engine can make, so a fully engaged clutch never slips under power
  clutchBite:0.7,       // s for the clutch to come fully in after you let go of the gear lever
  rollingCoeff:0.035,   // tracks on firm ground
  trackDrag:600,        // N per m/s, internal track and suspension losses
  airDrag:5,            // N per (m/s)²
  brakeG:0.6,           // full braking with both levers, in g
  grip:0.65,            // tracks' grip on firm ground: the most pull (or engine braking) the tracks can pass, in g.
                        // With rolling resistance this caps climbing at about 60 % (31°), the M4's rated grade.
  starterTorque:260,    // N·m
  starterCatchRpm:200,
  fuelLitres:636,       // 168 US gal
  fuelAtFullLoad:230    // l/h at full throttle and governed speed (~1 US gal per mile on roads)
};

/** Full-throttle torque (N·m) of the GAA against rpm. @type {[number, number][]} */
const TORQUE = [[0, 0], [400, 700], [1000, 1150], [1600, 1350], [2200, 1410], [2600, 1300], [2800, 1050]];

/** @param {number} rpm */
function fullTorque(rpm) {
  for (let i = 1; i < TORQUE.length; i++) {
    const [r1, t1] = TORQUE[i];
    if (rpm <= r1) {
      const [r0, t0] = TORQUE[i - 1];
      return t0 + (t1 - t0) * (rpm - r0) / (r1 - r0);
    }
  }
  return TORQUE[TORQUE.length - 1][1];
}

/** Pumping and friction losses (N·m), always against rotation. @param {number} rpm */
const friction = (rpm) => (rpm > 1 ? 45 + 0.055 * rpm : 0);

const RPM = 60 / (2 * Math.PI);

/**
 * @typedef {Object} Engine
 * @property {boolean} running
 * @property {number} omega      crank speed, rad/s
 * @property {number} clutchCap  current clutch torque capacity, N·m
 * @property {number} biteTime   seconds since the clutch was let out
 * @property {number} crank      seconds of cranking above catch speed
 * @property {number} fuel       0..1
 */

/** @returns {Engine} */
export function createEngine() {
  return {running:false, omega:0, clutchCap:0, biteTime:0, crank:0, fuel:0.85};
}

/**
 * @typedef {Object} DriveInput
 * @property {string} gear
 * @property {boolean} clutch   held in (lever being moved)
 * @property {number} throttle  0..1
 * @property {number} brake     0..1
 * @property {boolean} starter  starter button held
 * @property {number} [grade]   sine of the ground slope along the hull, + nose uphill (0 on the flat)
 * @property {number} [drag]    extra resistance, in g (a thrown track dragging), opposing motion
 */

/**
 * Advance the powertrain. Returns the new ground speed (m/s, + forward) and any event.
 * @param {Engine} e @param {DriveInput} inp @param {number} v ground speed, m/s @param {number} dt
 * @returns {{v:number, event:null|'stall'|'start'|'empty'}}
 */
export function stepDrivetrain(e, inp, v, dt) {
  /** @type {null|'stall'|'start'|'empty'} */
  let event = null;
  const steps = Math.max(1, Math.ceil(dt / (1 / 300)));
  const h = dt / steps;
  for (let s = 0; s < steps; s++) {
    const rpm = e.omega * RPM;

    // Clutch: out of the way while the lever moves, then bites back in over a moment.
    if (inp.clutch || inp.gear === 'N') e.biteTime = 0;
    else e.biteTime = Math.min(P.clutchBite, e.biteTime + h);
    const bite = e.biteTime / P.clutchBite;
    e.clutchCap = inp.gear === 'N' || inp.clutch ? 0 : P.clutchMax * bite * bite;

    // Engine torque: hand throttle, an idle governor that holds ~500 rpm, and the 2,600 rpm governor.
    let te = 0;
    if (e.running) {
      const idle = Math.max(0, Math.min(0.35, (P.idleRpm + 60 - rpm) / 300));
      const gov = Math.max(0, Math.min(1, (P.governorRpm + 80 - rpm) / 120));
      te = Math.max(inp.throttle, idle) * gov * fullTorque(rpm);
    }
    if (inp.starter && !e.running && e.fuel > 0 && (inp.gear === 'N' || inp.clutch)) te += P.starterTorque * Math.max(0, 1 - rpm / 400);
    te -= friction(rpm);

    // Forces on the hull: rolling and internal losses, air, brakes, all against motion; and gravity along a slope.
    const sign = Math.sign(v);
    const grade = inp.grade || 0, cos = Math.sqrt(1 - grade * grade), mg = P.mass * 9.81;
    const hold = (P.rollingCoeff * cos + inp.brake * P.brakeG + (inp.drag || 0)) * mg; // what keeps a stopped tank stopped
    const resist = hold + P.trackDrag * Math.abs(v) + P.airDrag * v * v;
    const gravity = -grade * mg;               // pulls back down the slope, whichever way we move
    const grip = P.grip * cos * mg;            // the tracks cannot push (or hold back) harder than this

    const g = GEARS[inp.gear] || 0;
    const gt = g * P.final;                    // engine turns per sprocket turn, signed
    const wWheel = gt !== 0 ? v * gt / P.sprocketR : 0; // ground speed seen at the crank

    let locked = false;
    if (gt !== 0 && e.clutchCap > 0 && Math.abs(e.omega - wWheel) < 3) {
      // Try the clutch locked: engine and tank move as one.
      const k = P.sprocketR / gt;              // m/s of ground speed per rad/s of crank
      const jEq = P.engineJ + P.mass * k * k;
      // Pull at the tracks from the engine, limited by grip (the tracks would slip).
      const pull = Math.max(-grip, Math.min(grip, te * P.efficiency / k));
      let alpha = ((pull - sign * resist + gravity) * k) / jEq;
      // Standing still: no creep unless the drive and the slope together beat rolling resistance and brakes.
      if (Math.abs(v) < 0.05 && Math.abs(pull + gravity) < hold) alpha = Math.min(0, alpha);
      const tClutch = te - P.engineJ * alpha;
      if (Math.abs(tClutch) <= e.clutchCap) {
        locked = true;
        e.omega = Math.max(0, e.omega + alpha * h);
        v = e.omega * k;
      }
    }
    if (!locked) {
      // Slipping (or no gear): the clutch passes at most its capacity, from the faster side to the slower.
      // The clutch passes at most its capacity, and no more than the tracks can put down: past that they slip
      // and the engine runs free of the load instead of being dragged down.
      const tcMax = gt !== 0 ? Math.min(e.clutchCap, grip * P.sprocketR / Math.abs(gt) / P.efficiency) : 0;
      const tc = tcMax * Math.sign(e.omega - wWheel);
      e.omega = Math.max(0, e.omega + (te - tc) / P.engineJ * h);
      const drive = gt !== 0 ? Math.max(-grip, Math.min(grip, tc * gt / P.sprocketR * P.efficiency)) : 0;
      const push = drive + gravity;
      if (Math.abs(v) < 0.05 && Math.abs(push) <= hold) {
        v = 0; // static friction and brakes hold it
      } else {
        const nv = v + (push - sign * resist) / P.mass * h;
        v = sign !== 0 && Math.sign(nv) !== sign && Math.abs(push) < resist ? 0 : nv;
      }
    }

    // Stalling, starting and running dry.
    const nrpm = e.omega * RPM;
    if (e.running && nrpm < P.stallRpm) { e.running = false; event = 'stall'; }
    if (!e.running && inp.starter && e.fuel > 0 && nrpm > P.starterCatchRpm) {
      e.crank += h;
      if (e.crank > 0.5) { e.running = true; e.crank = 0; event = 'start'; }
    } else if (!inp.starter) e.crank = 0;
    if (e.running) {
      const load = Math.max(inp.throttle, 0.08) * Math.min(1, nrpm / P.governorRpm);
      e.fuel = Math.max(0, e.fuel - P.fuelAtFullLoad * load / 3600 / P.fuelLitres * h);
      if (e.fuel === 0) { e.running = false; event = 'empty'; }
    }
  }
  return {v, event};
}

/**
 * Steepest grade (as a fraction, 0.3 = 30 %) the tank can climb at a steady crawl in each gear at full
 * throttle: the best pull the engine gives in that gear (at its torque peak, within the governor),
 * limited by grip, against rolling resistance and the slope. Speed-dependent losses are counted at the
 * speed of that torque peak.
 * @returns {Record<string, {grade:number, mph:number}>}
 */
export function gradeTable() {
  /** @type {Record<string, {grade:number, mph:number}>} */
  const out = {};
  for (const g of ['1', '2', '3', '4', '5', 'R']) {
    let best = {grade:0, mph:0};
    for (let rpm = 600; rpm <= P.governorRpm; rpm += 50) {
      const k = P.sprocketR / Math.abs(GEARS[g] * P.final), v = rpm / RPM * k;
      const losses = P.trackDrag * v + P.airDrag * v * v;
      const pull = (fullTorque(rpm) - friction(rpm)) * P.efficiency / k - losses;
      // Solve pull = mg (sin + c·cos) and pull ≤ grip·mg·cos for the angle.
      const mg = P.mass * 9.81;
      let lo = 0, hi = Math.PI / 2.5;
      for (let i = 0; i < 40; i++) {
        const a = (lo + hi) / 2;
        const need = mg * (Math.sin(a) + P.rollingCoeff * Math.cos(a));
        if (need <= Math.min(pull, P.grip * mg * Math.cos(a) - losses)) lo = a; else hi = a;
      }
      if (Math.tan(lo) > best.grade) best = {grade:Math.tan(lo), mph:v * 2.237};
    }
    out[g] = best;
  }
  return out;
}

export const rpmOf = (/** @type {Engine} */ e) => e.omega * RPM;
