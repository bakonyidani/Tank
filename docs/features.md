# What the game does so far

Single-player prototype of a WW2 **M4 Sherman (75)** crew. One tank, five views: commander, gunner, driver, bow gunner and outside. Landscape phone first; it runs inline as the Claude artifact "Sherman crew" and on GitHub Pages.

## Common

- **Orientation icon** (top left): tap opens the one-row station picker; double-tap toggles **fullscreen** (sights as large as possible on black, controls overlaid at 50%).
- **?** (top right) opens help. A small **fps tag** sits left of it (for testing).
- Messages (hits, engine, loader) appear at the **top centre**.

## Commander

- Six cupola vision blocks (70°, 60° apart), stepped with ‹ ›. Vane sight on the roof ahead of block 1.
- **Traverse override** handle bottom right: wins over the gunner, up to 24°/s.
- **Loading orders** bottom left: AP/HE switch, LOAD, AUTO (reloads the selected type after each shot while any are left), counts of AP, HE and .30 boxes, loader status. A banner shows what the loader is doing.
- **Hull compass** top right; the amber mark shows the bearing of the current block.
- **MAP** (top middle): 1:25,000 sheet of the test field, north up, 1 km grid, 20 m contours, firing range, compass rose, red grease pencil, pan/pinch. It does **not** show own position (navigation is gameplay); `?dev` in the address shows the tank for testing. Map mode hides the other commander controls.

## Gunner

- M4A1 periscope (unity 50° window) with the M38A2 1.44× telescope (9°, mil reticle with AP/HE range marks). Tap a sight to switch to the M70 3× telescope on the gun.
- Elevation handle left (−10° to +25°, hand wheel speed), **FIRE** just inboard of it, traverse handle right (24°/s power).
- Centre: 75 mm / COAX switch and the loader's ready light (off empty, blinking loading, green up). The gunner is **not** told which round is up.
- 75 mm: the safety is on while loading (4–5.5 s), so trigger and power traverse are dead. Coax: hold FIRE.

## Driver

- Edge tillers (pull down) steer through the controlled differential: about 9.4 m minimum radius, no neutral steer, both levers brake.
- Brass hand throttle, gear gate with 7 sticky zones (M4 pattern 1-2-4 / R-3-5, R needs a 0.8 s hold), clutch is automatic while the thumb is on the gate.
- Engine starts off; START cranks only in N. Stalls if you pull away in a high gear or stop in gear.
- Dials: speedometer (mph) with odometer, rev counter, fuel; hull compass top right.
- Powertrain: Ford GAA torque curve, real gearbox ratios, 26 mph top speed in 5th.

## Bow gunner

- Fixed M6 periscope, no sight. One pad for the right thumb: touching it fires, dragging swings the gun (±20°, −10°/+15°); the gun stays where it is left. Aim by tracer.
- Changes his own belts (7–9 s, pad dead meanwhile). Glow under the periscope when firing.

## Ballistics and effects

- Live G1 point-mass flight for every round at 1/200 s: 75 mm M61 APC and M48 HE (fitted to period data, see `ballistics.md`), .30 M2 ball and M25 tracer (every 5th) at 500 rpm. First impact on a target or the ground.
- Range to the north: at 200 m to 2.5 km a tank hulk (hard) and a truck (soft) with a range board.
- AP: a direct hit destroys hulk or truck, 1.5 m blast vs trucks. HE: 6 m blast vs trucks, nothing vs armour. MG: dust only.
- Bursts, craters (kept, up to 120), burning and smoking wrecks, muzzle flashes.
- Hull motion: recoil rocking (~3 s), squat on start/stop, bounce with speed; elevation stabilizer (60%, 0.2 s lag).

## Stowage (US Army M4 (75) table)

- 97 × 75 mm (we start half AP, half HE; no smoke yet), 27 boxes × 250 rounds .30 (one belt in each gun at the start).
- The loader changes the coax belt (a 75 mm order waits); the bow gunner changes his own.

## Looks

- Procedural textures only (no image files): ground in fields with damp and dry patches, multi-scale grain to hide tiling; grime on the tank and buildings, rust on hulks, canvas on trucks, charred wrecks; soft contact shadows; exponential haze.

## Main menu and scenarios

- Tap the tank icon, then Menu: a full-screen main menu; the game is paused while it is up. Resume, the scenarios, the crew manual.
- Firing range: the test field above, starting at the commander.
- Driver training (first cut): a straight 10 m dirt track 420 m north, marker posts every 20 m both sides, four buildings beside it and a barn across the end. Starts at the driver, engine off, in N.
- Collisions (training): the tank's footprint (5.91 × 2.62 m) against boxes. Kinds: none / crush / solid / trap. Posts fold under the tracks. Buildings are solid: the tank stops dead, cannot knock them down; above 1 m/s it is a crash (hull pitches hard), and the engine stalls unless the clutch is in.
- Czech hedgehogs (14: nine on the track, alternating sides, five beside it). Touching one while moving breaks the track on that side (no stall); the other track still drives and the hull pivots about the broken one (centre at half the good track's speed, yaw = v / 2.11 m). Both broken: immobile until the scenario restarts.
- Trenches (js/trench.js, start moved 220 m south to put them first): 1.2, 1.8 and 2.0 m full width; 2.2 m (right half) crossable; 3.2 m (left half) and 3.6 m (right half) too wide. The leading track end is followed; over a gap for 2.3 m with no far lip = tip in, pivoting on the near lip until the hull end hits the floor; engine stalls, stuck. Drawn as real holes with the stencil buffer (opening marks the stencil after the ground; the inside box draws only there, ignoring the ground's depth).
- Hills (js/terrain.js): three sine humps across the track, 12 %, 30 % and 55 % steepest grade, yellow grade boards at the foot. The track, posts, buildings and traps follow the ground; the hull sits on it, pitched and rolled from four sample points, with the suspension motion on top.
- Slopes in the drivetrain: gravity along the hull, track grip 0.65 g (caps climbing near the M4's rated 60 %), engine braking through the gears. Steady-climb table (drivetrain.js gradeTable): 1st 61 %, 2nd 35 %, 3rd 17 %, 4th 8 %, 5th 3 %.
- Shots stop where their path meets the hills; the guns fire along the tilted hull.
- Not yet on slopes: HE craters (bursts on hills leave none), the commander's map does not show the course.
- Sherman M4A3 (75) cross-country limits, for the coming course features: trench 2.30 m (90 in), vertical step 0.61 m (24 in), 60% grade, fording 0.91 m (36 in), ground clearance 0.43 m.

## Bow gun range

- First of the separate gun ranges (each its own level in the menu). Starts at the driver, engine off; all stations are open.
- Nobody drives for you: this will be a multiplayer game, and until then one player hops seats. The road bends very gently (over 700 m radius) so the tank keeps to it for a while with throttle and gear left set. About 610 m to the red and white poles; past them a card shows hits and rounds fired, with Again and Menu.
- 20 soldier-sized plates (0.5 × 1.75 m) pop up 38–62 m ahead and 6–20 m off the road, side, place, moment and time up (5–8 s) random every run, but inside the ball mount's reach for a tank going along the road at about 8 mph. One round knocks one down; missed ones drop by themselves.
- Belts are filled at the start of a run; belt changes work as elsewhere.

## Not built yet / ideas

Radio and interphone (SCR-508/528 discussed, parked), smoke and canister rounds, MG damage, range reset, terrain, multiplayer crew.
