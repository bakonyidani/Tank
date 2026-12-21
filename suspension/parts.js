// Parts of one torsion bar wheel station, in the order you would fit them.

/** `needs` lists the parts that must be on first, because of how the station goes together.
 * @typedef {{id:string, name:string, needs:string[], does:string, without:string}} Part */

/** @type {Part[]} */
export const PARTS = [
  { id: 'hull', name: 'Hull section with arm housing', needs: [],
    does: 'Carries everything. The housing is a thick tube welded through the side plate, and the arm pivots inside it.',
    without: 'There is nothing to mount the rest on.' },
  { id: 'anchor', name: 'Bar anchor', needs: ['hull'],
    does: 'An internally splined socket bolted to the far side of the hull. It stops the far end of the bar from turning, so the bar has to twist.',
    without: 'The whole bar just spins with the arm. There is no spring at all.' },
  { id: 'bushIn', name: 'Inner arm bushing', needs: ['hull'],
    does: 'A plain sleeve bearing, pushed to the inner end of the housing. The arm turns in it.',
    without: 'Steel grinds on steel, and the arm sits loose.' },
  { id: 'spacer', name: 'Bushing spacer tube', needs: ['bushIn'],
    does: 'Holds the two bushings apart and leaves a grease chamber between them.',
    without: 'The bushings creep together, so the arm starts to rock.' },
  { id: 'bushOut', name: 'Outer arm bushing', needs: ['spacer'],
    does: 'The second sleeve bearing, set well apart from the first. The wheel hangs outboard and tries to lever the arm out of line, and the spacing resists that.',
    without: 'The arm rocks in its housing.' },
  { id: 'armSeal', name: 'Arm oil seal', needs: ['bushOut'],
    does: 'A spring-loaded rubber lip on the pivot tube. Keeps grease in and mud and water out.',
    without: 'Grease works out, grit gets in and friction climbs.' },
  { id: 'arm', name: 'Swing arm with spindle', needs: ['armSeal'],
    does: 'A lever. Its hollow pivot tube is splined inside to grip the bar, and the wheel spindle is at the other end. It trails behind the pivot so bumps push it up and back.',
    without: 'The wheel has nothing to hang on.' },
  { id: 'retainer', name: 'Arm retainer ring', needs: ['arm'],
    does: 'Screwed to the inner end of the pivot tube. It stops the arm from sliding out of the housing.',
    without: 'The arm walks outward a little with every bump.' },
  { id: 'bar', name: 'Torsion bar', needs: ['anchor', 'retainer'],
    does: 'The spring. A spring-steel bar as long as the hull is wide, splined at both ends. It slides in from outside, through the arm and into the anchor.',
    without: 'The hull drops onto the bump stops.' },
  { id: 'plug', name: 'Bar end plug', needs: ['bar'],
    does: 'Screws into the arm over the end of the bar. Holds the bar in its splines and keeps dirt out.',
    without: 'The bar creeps outward until the splines let go.' },
  { id: 'bump', name: 'Rubber bump stop', needs: ['hull'],
    does: 'Catches the arm softly at the top of its travel. It also protects the bar, because it limits how far the bar can twist.',
    without: 'The arm hits the steel bracket and the hull takes the shock.' },
  { id: 'shock', name: 'Shock absorber', needs: ['arm'],
    does: 'A bar stores energy and gives nearly all of it back. The shock turns it into heat by pushing oil through small holes.',
    without: 'The hull keeps bouncing long after the bump.' },
  { id: 'tubes', name: 'Shock crush tubes (2)', needs: ['shock'],
    does: 'Steel sleeves inside the rubber eyes. The bolt clamps hard on the tube, so it can be tight while the rubber still flexes.',
    without: 'The bolt squashes the rubber, never gets tight and starts to knock.' },
  { id: 'pins', name: 'Shock mounting bolts (2)', needs: ['tubes'],
    does: 'One into the hull and one into the arm, pushed through the eyes of the shock.',
    without: 'The shock has nothing to hang on.' },
  { id: 'hubSeal', name: 'Hub oil seal', needs: ['arm'],
    does: 'Seals the inboard side of the hub, where the spindle goes in.',
    without: 'Hub oil leaks out and the bearings run hot.' },
  { id: 'brgIn', name: 'Inner taper bearing', needs: ['hubSeal'],
    does: 'Tapered rollers carry weight and side load together. The inner one takes most of the load.',
    without: 'The wheel runs on the bare spindle and tilts.' },
  { id: 'sleeve', name: 'Crush sleeve', needs: ['brgIn'],
    does: 'A thin steel tube between the two bearings. The nut squashes it slightly, and its push-back keeps a steady squeeze on the bearings. Many heavy hubs use a solid spacer instead.',
    without: 'Nothing holds the setting, so the nut pinches the bearings directly.' },
  { id: 'wheel', name: 'Road wheel and hub', needs: ['sleeve', 'pins', 'bump', 'plug'],
    does: 'Two rubber-tyred rims with a gap between them for the track guide teeth.',
    without: 'There is nothing to roll on.' },
  { id: 'brgOut', name: 'Outer taper bearing', needs: ['wheel'],
    does: 'Faces the opposite way to the inner one, so the pair locks the wheel in both directions.',
    without: 'The wheel wobbles on the inner bearing alone.' },
  { id: 'washer', name: 'Key washer', needs: ['brgOut'],
    does: 'A tab sits in a slot in the spindle and another is bent over the nut, so the nut cannot turn.',
    without: 'The nut slowly unscrews.' },
  { id: 'nut', name: 'Hub nut', needs: ['washer'],
    does: 'Holds the wheel on and sets the bearing squeeze.',
    without: 'The wheel walks off the spindle.' },
  { id: 'cap', name: 'Hub cap and oil', needs: ['nut'],
    does: 'Closes the outboard end and holds the oil bath.',
    without: 'The oil runs out and dirt gets in.' },
];

/** @param {string} id */
export const partById = id => /** @type {Part} */ (PARTS.find(p => p.id === id));

/** The one or two parts to offer next, given what is already on.
 * @param {string[]} fitted @returns {Part[]} */
export function offered(fitted) {
  return PARTS.filter(p => !fitted.includes(p.id) && p.needs.every(n => fitted.includes(n))).slice(0, 2);
}

/** Longest start of a saved fitting order that is still valid. Always begins with the hull.
 * @param {unknown} saved @returns {string[]} */
export function validOrder(saved) {
  const out = ['hull'];
  if (Array.isArray(saved)) for (const id of saved.slice(1)) {
    const p = partById(id);
    if (!p || out.includes(id) || !p.needs.every(n => out.includes(n))) break;
    out.push(id);
  }
  return out;
}
