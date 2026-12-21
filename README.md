# Tank

Mobile web tank simulator: a WW2 M4 Sherman crewed by commander, gunner, driver and bow gunner.
Plain JS, no build step, JSDoc types, no classes. Three.js from a CDN is the only dependency.

- `index.html` + `js/main.js` – single-player crew prototype: commander, gunner, driver, bow gunner and an outside view. **What it does: `docs/features.md`. How the code fits together: `docs/architecture.md`.**
- `js/drivetrain.js`, `js/driver.js` – M4A3 powertrain (GAA torque curve, slipping clutch, real gear ratios, stall/restart, fuel) and the driver controls.
- `js/ballistics.js`, `js/shots.js` – G1 point-mass ballistics (fits and range table in `docs/ballistics.md`, refit with `node tools/fit-ballistics.mjs`), shots in flight with hits on range targets.
- `js/hullmotion.js` – hull pitch/roll/heave on its springs (recoil rocking, driving bounce, squat) and the elevation gyrostabilizer.
- `js/fx.js` – muzzle flash, HE bursts, burning wrecks.
- `js/bowgunner.js` – bow gunner controls (one pad: aim and trigger).
- `js/loader.js`, `js/mg.js` – loader state (ammo, load times, safety, auto reload) and the M1919 machine guns.
- `js/reticle.js`, `js/handle.js` – reticle SVG with range lines, spring-loaded thumb handles.
- `js/gauges.js`, `js/compass.js` – driver's dials, hull compass.
- `js/textures.js` – procedural canvas textures (ground, grime, rust, canvas, charred, shadow blobs).
- `model.html` – orbit viewer for the Sherman model.
- `js/sherman.js` – low-poly M4A3 (75) built from Three.js primitives, rigged turret, gun and bow MG, named crew view mounts.
- `js/world.js` – the test field: props to the south, a firing range to the north with a tank hulk and a truck at each range from 200 m to 2.5 km.
- `js/map.js` – commander's map: the test field as a 1:25,000 sheet with grid, contours, grease-pencil overlay.
- `js/orientation.js` – top-down hull/turret orientation icon.
- `suspension/` – torsion bar bench, separate from the game: run a complete wheel station over bumps, or build it from the bare hull in the right order (`sim.js` physics, `parts.js` parts list, `model.js` 3D model, `main.js` page).
- `periscope/` – first experiment: gyro-driven periscope.

Tests: `node --test` from the repo root (Node 22, no packages).

Served with GitHub Pages from `main`.
