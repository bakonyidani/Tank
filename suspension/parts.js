// Parts of one torsion bar wheel station, in the order you would fit them.

/** `n` is how many identical pieces there are. `of` is the part a fastener comes with, or ''.
 * `needs` lists what must be on first, because of how the station goes together.
 * @typedef {{id:string, name:string, n:number, of:string, needs:string[], does:string, without:string}} Part */

/** @type {Part[]} */
export const PARTS = [
  { id: 'hull', name: 'Hull section with arm housing', n: 1, of: '', needs: [],
    does: 'Carries everything. The housing is a thick tube welded through the side plate, and the arm pivots inside it.',
    without: 'There is nothing to mount the rest on.' },
  { id: 'anchor', name: 'Bar anchor', n: 1, of: '', needs: ['hull'],
    does: 'An internally splined socket bolted to the far side of the hull. It stops the far end of the bar from turning, so the bar has to twist.',
    without: 'The whole bar just spins with the arm. There is no spring at all.' },
  { id: 'anchorBolt', name: 'Anchor bolt', n: 6, of: 'anchor', needs: ['anchor'],
    does: 'Goes in from inside the hull, through the anchor flange and the side plate. The six bolts share the whole twisting load of the bar.',
    without: 'The anchor turns, and the bar loses its grip on the hull.' },
  { id: 'anchorWasher', name: 'Anchor washer', n: 6, of: 'anchor', needs: ['anchorBolt'],
    does: 'Goes on the bolt outside the hull. It spreads the squeeze of the nut over the plate.',
    without: 'The nut digs into the plate and works loose.' },
  { id: 'anchorNut', name: 'Anchor nut', n: 6, of: 'anchor', needs: ['anchorWasher'],
    does: 'Clamps the anchor flange to the plate, so friction between them carries most of the load.',
    without: 'The bolts can simply slide out.' },
  { id: 'anchorPin', name: 'Anchor split pin', n: 6, of: 'anchor', needs: ['anchorNut'],
    does: 'Goes through a slot in the castle nut and a hole in the bolt. The ends are then bent open, so the nut cannot turn.',
    without: 'Vibration can slowly unscrew the nut.' },
  { id: 'bushIn', name: 'Inner arm bushing', n: 1, of: '', needs: ['hull'],
    does: 'A plain sleeve bearing for the arm. It is pressed tightly into the housing until it stops against a shoulder at the inner end.',
    without: 'Steel grinds on steel, and the arm sits loose.' },
  { id: 'spacer', name: 'Bushing spacer tube', n: 1, of: '', needs: ['bushIn'],
    does: 'Sets the distance between the two bushings, so neither can slide towards the other, and leaves a grease chamber between them.',
    without: 'The bushings creep together, so the arm starts to rock.' },
  { id: 'bushOut', name: 'Outer arm bushing', n: 1, of: '', needs: ['spacer'],
    does: 'The second sleeve bearing, pressed in up to the spacer and set well apart from the first. The wheel hangs outboard and tries to lever the arm out of line, and the spacing resists that.',
    without: 'The arm rocks in its housing.' },
  { id: 'snapRing', name: 'Bushing snap ring', n: 1, of: '', needs: ['bushOut'],
    does: 'A springy open ring that clicks into a groove in the housing. It traps the bushings and spacer against the shoulder at the inner end.',
    without: 'The outer bushing can creep out and push the seal off.' },
  { id: 'armSeal', name: 'Arm oil seal', n: 1, of: '', needs: ['snapRing'],
    does: 'A spring-loaded rubber lip on the pivot tube. Keeps grease in and mud and water out.',
    without: 'Grease works out, grit gets in and friction climbs.' },
  { id: 'arm', name: 'Swing arm with spindle', n: 1, of: '', needs: ['armSeal'],
    does: 'A lever. Its hollow pivot tube is splined inside to grip the bar, and the wheel spindle is at the other end. It trails behind the pivot so bumps push it up and back.',
    without: 'The wheel has nothing to hang on.' },
  { id: 'retainer', name: 'Arm retainer ring', n: 1, of: '', needs: ['arm'],
    does: 'Screwed to the inner end of the pivot tube. It stops the arm from sliding out of the housing.',
    without: 'The arm walks outward a little with every bump.' },
  { id: 'retScrew', name: 'Retainer screw', n: 6, of: 'retainer', needs: ['retainer'],
    does: 'Screws into the end of the arm’s pivot tube and holds the retainer ring on.',
    without: 'The ring falls off and the arm can slide out.' },
  { id: 'bar', name: 'Torsion bar', n: 1, of: '', needs: ['anchor', 'retainer'],
    does: 'The spring. A spring-steel bar as long as the hull is wide, splined at both ends. It slides in from outside, through the arm and into the anchor.',
    without: 'The hull drops onto the bump stops.' },
  { id: 'plug', name: 'Bar end plug', n: 1, of: '', needs: ['bar'],
    does: 'Screws into the arm over the end of the bar. Holds the bar in its splines and keeps dirt out.',
    without: 'The bar creeps outward until the splines let go.' },
  { id: 'bump', name: 'Rubber bump stop', n: 1, of: '', needs: ['hull'],
    does: 'Catches the arm softly at the top of its travel. It also protects the bar, because it limits how far the bar can twist.',
    without: 'The arm hits the steel bracket and the hull takes the shock.' },
  { id: 'bumpWasher', name: 'Bump stop washer', n: 1, of: 'bump', needs: ['bump'],
    does: 'Sits on top of the bracket, under the nut.',
    without: 'The nut digs into the bracket.' },
  { id: 'bumpNut', name: 'Bump stop nut', n: 1, of: 'bump', needs: ['bumpWasher'],
    does: 'The rubber has a steel stud moulded into it. This nut pulls the stud up tight.',
    without: 'The rubber drops off its bracket.' },
  { id: 'bumpPin', name: 'Bump stop split pin', n: 1, of: 'bump', needs: ['bumpNut'],
    does: 'Locks the castle nut to the stud, just like on the anchor.',
    without: 'The nut can shake loose and the rubber drops off.' },
  { id: 'bracket', name: 'Shock hull bracket', n: 1, of: '', needs: ['hull'],
    does: 'A thick steel foot with a pin on it. It carries the upper end of the shock and stands it far enough out to clear the hull and the bump stop.',
    without: 'The upper end of the shock has nothing to hang on.' },
  { id: 'brWasher', name: 'Bracket lock washer', n: 4, of: 'bracket', needs: ['bracket'],
    does: 'A split spring washer. It keeps pushing on the screw head and helps to stop it from turning.',
    without: 'The screws can shake loose.' },
  { id: 'brScrew', name: 'Bracket screw', n: 4, of: 'bracket', needs: ['brWasher'],
    does: 'Screws into a threaded hole in the hull plate and clamps the bracket down.',
    without: 'The bracket comes off the hull.' },
  { id: 'inSeal', name: 'Shock inner seal', n: 2, of: '', needs: ['arm', 'brScrew'],
    does: 'A rubber ring on the pin, behind the eye of the shock. Keeps mud and water out of the eye. One goes on the hull bracket and one on the arm.',
    without: 'Grit gets in and wears out the eye.' },
  { id: 'tubes', name: 'Shock crush tube', n: 2, of: '', needs: ['inSeal'],
    does: 'A steel sleeve on the pin that ends up inside the rubber eye. It is a little longer than the eye, so the nut clamps hard on the tube while the rubber can still flex.',
    without: 'The nut squashes the rubber, never gets tight and starts to knock.' },
  { id: 'shock', name: 'Shock absorber', n: 1, of: '', needs: ['tubes'],
    does: 'A bar stores energy and gives nearly all of it back. The shock turns it into heat by pushing oil through small holes. Its rubber-lined eyes slide over the two pins.',
    without: 'The hull keeps bouncing long after the bump.' },
  { id: 'outSeal', name: 'Shock outer seal', n: 2, of: 'shock', needs: ['shock'],
    does: 'The matching rubber ring in front of the eye.',
    without: 'Grit gets in and wears out the eye.' },
  { id: 'shWasher', name: 'Shock washer', n: 2, of: 'shock', needs: ['outSeal'],
    does: 'A large washer that presses on the crush tube. It is wider than the eye’s steel tube, so the shock cannot slip off the pin.',
    without: 'The eye can work its way off over the nut.' },
  { id: 'shNut', name: 'Shock castle nut', n: 2, of: 'shock', needs: ['shWasher'],
    does: 'Clamps the washer and crush tube against the shoulder of the pin.',
    without: 'The shock slides off its pin.' },
  { id: 'shPin', name: 'Shock split pin', n: 2, of: 'shock', needs: ['shNut'],
    does: 'Locks the castle nut to the pin.',
    without: 'Vibration can slowly unscrew the nut.' },
  { id: 'hubSeal', name: 'Hub oil seal', n: 1, of: '', needs: ['arm'],
    does: 'Seals the inboard side of the hub, where the spindle goes in.',
    without: 'Hub oil leaks out and the bearings run hot.' },
  { id: 'brgIn', name: 'Inner taper bearing', n: 1, of: '', needs: ['hubSeal'],
    does: 'Tapered rollers carry weight and side load together. The inner one takes most of the load.',
    without: 'The wheel runs on the bare spindle and tilts.' },
  { id: 'sleeve', name: 'Crush sleeve', n: 1, of: '', needs: ['brgIn'],
    does: 'A thin steel tube between the two bearings. The nut squashes it slightly, and its push-back keeps a steady squeeze on the bearings. Many heavy hubs use a solid spacer instead.',
    without: 'Nothing holds the setting, so the nut pinches the bearings directly.' },
  { id: 'wheel', name: 'Road wheel and hub', n: 1, of: '', needs: ['sleeve', 'shock', 'bump', 'plug'],
    does: 'Two rubber-tyred rims with a gap between them for the track guide teeth.',
    without: 'There is nothing to roll on.' },
  { id: 'brgOut', name: 'Outer taper bearing', n: 1, of: '', needs: ['wheel'],
    does: 'Faces the opposite way to the inner one, so the pair locks the wheel in both directions.',
    without: 'The wheel wobbles on the inner bearing alone.' },
  { id: 'washer', name: 'Key washer', n: 1, of: '', needs: ['brgOut'],
    does: 'A tab sits in a slot in the spindle and another is bent over the nut, so the nut cannot turn.',
    without: 'The nut slowly unscrews.' },
  { id: 'nut', name: 'Hub nut', n: 1, of: '', needs: ['washer'],
    does: 'Holds the wheel on and sets the bearing squeeze.',
    without: 'The wheel walks off the spindle.' },
  { id: 'cap', name: 'Hub cap and oil', n: 1, of: '', needs: ['nut'],
    does: 'Closes the outboard end and holds the oil bath.',
    without: 'The oil runs out and dirt gets in.' },
  { id: 'capScrew', name: 'Hub cap screw', n: 6, of: 'cap', needs: ['cap'],
    does: 'Clamps the cap to the hub so the oil stays in.',
    without: 'The cap comes loose and the oil leaks out.' },
];

/** Number of loose pieces to fit; the hull is there from the start. */
export const PIECES = PARTS.reduce((s, p) => s + p.n, 0) - 1;

/** @param {string} id */
export const partById = id => /** @type {Part} */ (PARTS.find(p => p.id === id));

/** A fitted piece is written 'part:slot', such as 'anchorBolt:3'.
 * @param {string[]} fitted @param {string} id */
export const countOf = (fitted, id) => fitted.reduce((s, x) => s + (x.startsWith(id + ':') ? 1 : 0), 0);

/** Free places for a part. @param {string[]} fitted @param {string} id @returns {number[]} */
export function freeSlots(fitted, id) {
  const out = [];
  for (let i = 0; i < partById(id).n; i++) if (!fitted.includes(`${id}:${i}`)) out.push(i);
  return out;
}

/** What to offer next: the fasteners of the last part first, otherwise one or two parts.
 * @param {string[]} fitted @returns {Part[]} */
export function offered(fitted) {
  const all = id => countOf(fitted, id) === partById(id).n;
  const open = PARTS.filter(p => !all(p.id) && p.needs.every(all));
  const loose = open.find(p => p.of);
  return loose ? [loose] : open.slice(0, 2);
}

/** Longest start of a saved fitting order that is still valid. Always begins with the hull.
 * @param {unknown} saved @returns {string[]} */
export function validOrder(saved) {
  const out = ['hull:0'];
  if (Array.isArray(saved)) for (const x of saved.slice(1)) {
    const [id, slot] = String(x).split(':');
    if (!offered(out).some(p => p.id === id) || !freeSlots(out, id).includes(+slot)) break;
    out.push(`${id}:${+slot}`);
  }
  return out;
}
