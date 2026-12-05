# Tank

Mobile web tank simulator: a WW2 M4 Sherman crewed by commander, gunner, driver and bow gunner.
Plain JS, no build step, JSDoc types, no classes. Three.js from a CDN is the only dependency.

- `index.html` + `js/main.js` – single-player crew prototype: commander (cupola blocks, override), gunner (M4A1 periscope + M38A2 telescope with mil reticle, traverse, elevation, weapon switch), outside view.
- `js/drivetrain.js`, `js/driver.js` – M4A3 powertrain (GAA torque curve, slipping clutch, real gear ratios, stall/restart, fuel) and the driver controls.
- `js/ballistics.js`, `js/reticle.js`, `js/handle.js` – shot ballistics and range lines, reticle SVG, spring-loaded thumb handles.
- `model.html` – orbit viewer for the Sherman model.
- `js/sherman.js` – low-poly M4A3 (75) built from Three.js primitives, rigged turret, gun and bow MG, named crew view mounts.
- `js/world.js` – the test field (props at 30 m–1.8 km around the origin).
- `js/orientation.js` – top-down hull/turret orientation icon.
- `periscope/` – first experiment: gyro-driven periscope.

Served with GitHub Pages from `main`.
