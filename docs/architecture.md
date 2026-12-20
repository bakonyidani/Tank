# Architecture

Plain ES modules loaded straight by the browser. No build, no TypeScript (JSDoc types only), no classes: state is plain objects, behaviour is functions that take the state. Three.js 0.170 from jsdelivr via the import map in `index.html` is the only dependency.

## Coordinates and units

- World: metres, y up, **north = -Z, east = +X**. Headings and bearings are degrees clockwise from north.
- Turret traverse is degrees clockwise relative to the hull; gun elevation is degrees, + up.
- Speeds in m/s internally; the driver's dials show mph and the odometer miles.
- Map sheet: 1 km grid numbered from 50/50 at the start point; screen up = north.

## Modules

| File | What it owns | DOM / Three.js? |
|---|---|---|
| `js/main.js` | Game state object, layout of the sights per station, station switching, fullscreen, keyboard, turret drives, driving (steering), guns wiring, HUD text, the frame loop and rendering | both |
| `js/ballistics.js` | G1 point-mass flight, drag tables, range-table helpers, round definitions (75 mm AP/HE, .30 ball/tracer) | neither (pure) |
| `js/shots.js` | Shots in flight, all in one preallocated Float64Array used as a sliding-window ring (no garbage per round or step): steps them at 1/200 s, hit tests against range targets (sphere pre-check, then box in the target's frame), tracer heads and streaks | Three.js |
| `js/loader.js` | Ammunition stowage, 75 mm loading with the safety, AUTO, coax and bow belt changes | pure |
| `js/mg.js` | M1919 rate of fire, tracer mix, spread | pure |
| `js/drivetrain.js` | Ford GAA torque curve, clutch bite and slip, gearbox, stall/start, fuel, slope and track grip, grade table | pure |
| `js/hullmotion.js` | Hull pitch/roll/heave springs (recoil, squat, bounce) and the elevation gyrostabilizer | pure |
| `js/driver.js` | Driver controls: tillers are handles in main.js; here the hand throttle, gear gate (sticky zones), starter, dials | DOM |
| `js/bowgunner.js` | Bow gunner's aim-and-trigger pad | DOM |
| `js/handle.js` | Thumb handles (spring-centred, pull, set) | DOM |
| `js/gauges.js`, `js/compass.js` | SVG dials and the hull compass | DOM |
| `js/orientation.js` | Top-left hull/turret/vision-block icon (also the station and fullscreen button) | DOM |
| `js/reticle.js` | Gunner's telescope reticle SVG; range marks computed from ballistics.js | DOM |
| `js/map.js` | Commander's 1:25,000 map sheet on a 2D canvas, grease pencil, pan/zoom. Redraws only when something changes | DOM |
| `js/world.js` | Test field: ground, haze, props, firing range targets, map data, contact-shadow blobs | Three.js |
| `js/textures.js` | Procedural canvas textures (ground grain, grime, rust, canvas, charred, shadow blob) | Three.js |
| `js/fx.js` | Muzzle flashes, HE/AP bursts, craters, dust puffs, burning wrecks | Three.js |
| `js/terrain.js` | Ground height (flat, plus sine hills on the training course), hull tilt from four sample points | neither (pure) |
| `js/collide.js` | Ground-plane collisions: tank footprint vs oriented boxes; obstacle kinds none / crush / solid / trap | neither (pure) |
| `js/training.js` | Driver training course: dirt track, marker posts (crushable), buildings (solid), Czech hedgehogs (trap) and their collision boxes | Three.js |
| `js/sherman.js` | Low-poly M4A3 (75) model, rigged turret/gun/bow MG, named mounts for every crew sight and muzzle | Three.js |
| `js/panzer4.js` | Low-poly Panzer IV Ausf. H for NPC tanks (model only, not in the game yet): rigged turret/gun/bow MG, Schürzen toggle, mounts for commander, gunner sight, driver and muzzles. Viewer `panzer4.html` | Three.js, modelkit.js |
| `js/stug3.js` | Low-poly StuG III Ausf. G for NPC assault guns (model only): casemate gun with ±10° traverse, Schürzen toggle, mounts for commander, gunner periscope, driver, roof MG and gun muzzle. Viewer `stug3.html` | Three.js, modelkit.js |
| `js/panther.js` | Low-poly Panther Ausf. G for NPC tanks (model only): interleaved running gear, rigged turret/gun/bow MG, Schürzen toggle, mounts for commander, gunner sight, driver/radio periscopes and muzzles. Viewer `panther.html` | Three.js, modelkit.js |
| `js/tiger.js` | Low-poly Tiger I Ausf. E (mid production) for NPC tanks (model only): interleaved running gear, horseshoe turret, rigged turret/gun/bow MG, mounts for commander, gunner sight, driver, radio operator and muzzles. Viewer `tiger.html` | Three.js, modelkit.js |
| `js/modelkit.js` | Shared model helpers: profile extrusion, convex lofts, tangent-wrapped track belts, decals (Balkenkreuz, turret numbers), part placement, wheels, named mounts and their markers | Three.js |

## Frame order (main.js `frame`)

1. `updateTurret` – handles/keys → traverse and elevation rates (power traverse dead while loading).
2. `updateDrive` – drivetrain step, steering (controlled differential), position, collisions (training only), hull motion, odometer.
3. `applyTank` – write state into the Three.js rig.
4. `updateGuns` – loader, coax and bow MG.
5. `shots.update`, `fx.update`.
6. Render the station's view(s) with scissor rectangles on the one canvas (map mode draws the 2D map instead).
7. `updateHud` – text, lamps, compasses (writes only when the text changes).

## Station views

| Station | View | Mount |
|---|---|---|
| Commander | one of 6 cupola blocks, 70° | `commander0..5` |
| Gunner | M4A1 periscope 50° + M38A2 1.44× 9° circle; tap for M70 3× on the gun | `gunnerPeriscope`, `gunnerTelescope` |
| Driver / bow gunner | fixed M6 periscope 60° | `driver`, `bowGunner` |
| Outside | orbit camera following the tank | – |

## Tests

`node --test` from the repo root (plain Node 22, no packages; it finds `tests/*.test.mjs`). They cover the pure modules: ballistics fits and integrator accuracy, loader timings and belt logic, MG rate and tracer mix, drivetrain start/stall/top speed/brakes/fuel, hull motion decay and stabilizer sign, compass readout.

Visual checks are done by hand (or with Playwright and a local copy of three) against the Claude artifact "Sherman crew".
