// Parts of one torsion bar wheel station, in the order you would fit them.

/**
 * @typedef {'spring'|'control'|'last'} Tier spring = it stands up and rolls; control = it behaves; last = it survives.
 * @typedef {{id:string, name:string, tier:Tier, needs:string[], does:string, without:string}} Part
 */

/** @type {Part[]} */
export const PARTS = [
  { id: 'hull', name: 'Hull section with arm housing', tier: 'spring', needs: [],
    does: 'Carries everything. The housing is a thick tube welded through the side plate, and the arm pivots inside it.',
    without: 'There is nothing to mount the rest on.' },
  { id: 'anchor', name: 'Bar anchor', tier: 'spring', needs: ['hull'],
    does: 'An internally splined socket bolted to the far side of the hull. It stops the far end of the bar from turning, so the bar has to twist.',
    without: 'The whole bar just spins with the arm. There is no spring at all.' },
  { id: 'bushes', name: 'Arm bushings (2)', tier: 'spring', needs: ['hull'],
    does: 'Two plain sleeve bearings, set wide apart. The wheel hangs outboard and tries to lever the arm out of line, and the spacing resists that.',
    without: 'Steel grinds on steel. Friction is high and the arm sits loose.' },
  { id: 'spacer', name: 'Bushing spacer tube', tier: 'last', needs: ['bushes'],
    does: 'Holds the two bushings apart and leaves a grease chamber between them.',
    without: 'The bushings creep together, so the arm starts to rock.' },
  { id: 'armSeal', name: 'Arm oil seal', tier: 'last', needs: ['hull'],
    does: 'A spring-loaded rubber lip on the pivot tube. Keeps grease in and mud and water out.',
    without: 'Grease works out, grit gets in and friction climbs.' },
  { id: 'arm', name: 'Swing arm with spindle', tier: 'spring', needs: ['hull'],
    does: 'A lever. Its hollow pivot tube is splined inside to grip the bar, and the wheel spindle is at the other end. It trails behind the pivot so bumps push it up and back.',
    without: 'The wheel has nothing to hang on.' },
  { id: 'retainer', name: 'Arm retainer ring', tier: 'last', needs: ['arm'],
    does: 'Screwed to the inner end of the pivot tube. It stops the arm from sliding out of the housing.',
    without: 'The arm walks outward a little with every bump.' },
  { id: 'bar', name: 'Torsion bar', tier: 'spring', needs: ['arm'],
    does: 'The spring. A spring-steel bar as long as the hull is wide, splined at both ends. It slides in from outside, through the arm and into the anchor.',
    without: 'The hull drops onto the bump stops.' },
  { id: 'plug', name: 'Bar end plug', tier: 'last', needs: ['bar'],
    does: 'Screws into the arm over the end of the bar. Holds the bar in its splines and keeps dirt out.',
    without: 'The bar creeps outward until the splines let go.' },
  { id: 'bump', name: 'Rubber bump stop', tier: 'control', needs: ['hull'],
    does: 'Catches the arm softly at the top of its travel. It also protects the bar, because it limits how far the bar can twist.',
    without: 'The arm hits the steel bracket and the hull takes the shock.' },
  { id: 'pins', name: 'Shock mounting bolts (2)', tier: 'control', needs: ['arm'],
    does: 'One on the hull and one on the arm. The shock hangs between them.',
    without: 'The shock has nothing to hang on.' },
  { id: 'tubes', name: 'Shock crush tubes (2)', tier: 'last', needs: ['pins'],
    does: 'Steel sleeves inside the rubber eyes. The bolt clamps hard on the tube, so it can be tight while the rubber still flexes.',
    without: 'The bolt squashes the rubber, never gets tight and starts to knock.' },
  { id: 'shock', name: 'Shock absorber', tier: 'control', needs: ['pins'],
    does: 'A bar stores energy and gives nearly all of it back. The shock turns it into heat by pushing oil through small holes.',
    without: 'The hull keeps bouncing long after the bump.' },
  { id: 'hubSeal', name: 'Hub oil seal', tier: 'last', needs: ['arm'],
    does: 'Seals the inboard side of the hub, where the spindle goes in.',
    without: 'Hub oil leaks out and the bearings run hot.' },
  { id: 'brgIn', name: 'Inner taper bearing', tier: 'spring', needs: ['arm'],
    does: 'Tapered rollers carry weight and side load together. The inner one takes most of the load.',
    without: 'The wheel runs on the bare spindle and tilts.' },
  { id: 'sleeve', name: 'Crush sleeve', tier: 'last', needs: ['arm'],
    does: 'A thin steel tube between the two bearings. The nut squashes it slightly, and its push-back keeps a steady squeeze on the bearings. Many heavy hubs use a solid spacer instead.',
    without: 'Nothing holds the setting, so the nut pinches the bearings directly.' },
  { id: 'wheel', name: 'Road wheel and hub', tier: 'spring', needs: ['arm'],
    does: 'Two rubber-tyred rims with a gap between them for the track guide teeth.',
    without: 'There is nothing to roll on.' },
  { id: 'brgOut', name: 'Outer taper bearing', tier: 'spring', needs: ['wheel'],
    does: 'Faces the opposite way to the inner one, so the pair locks the wheel in both directions.',
    without: 'The wheel wobbles on the inner bearing alone.' },
  { id: 'washer', name: 'Key washer', tier: 'last', needs: ['wheel'],
    does: 'A tab sits in a slot in the spindle and another is bent over the nut, so the nut cannot turn.',
    without: 'The nut slowly unscrews.' },
  { id: 'nut', name: 'Hub nut', tier: 'spring', needs: ['wheel'],
    does: 'Holds the wheel on and sets the bearing squeeze.',
    without: 'The wheel walks off the spindle.' },
  { id: 'cap', name: 'Hub cap and oil', tier: 'last', needs: ['wheel'],
    does: 'Closes the outboard end and holds the oil bath.',
    without: 'The oil runs out and dirt gets in.' },
];

/** Parts of the bare minimum that still stands up and rolls. */
export const MINIMUM = PARTS.filter(p => p.tier === 'spring').map(p => p.id);

/** @param {string} id */
export const partById = id => /** @type {Part} */ (PARTS.find(p => p.id === id));

/** All parts that cannot stay on once `id` comes off, including `id`.
 * @param {string} id @returns {string[]} */
export function dependents(id) {
  const out = [id];
  for (let i = 0; i < out.length; i++)
    for (const p of PARTS) if (p.needs.includes(out[i]) && !out.includes(p.id)) out.push(p.id);
  return out;
}

/** Everything `id` needs before it can go on, in fitting order, including `id`.
 * @param {string} id @returns {string[]} */
export function prerequisites(id) {
  const need = new Set([id]);
  for (const x of need) for (const n of partById(x).needs) need.add(n);
  return PARTS.filter(p => need.has(p.id)).map(p => p.id);
}
