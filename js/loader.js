// Ammunition and the people who handle it, as game state.
// The loader feeds the 75 mm and the coax. While he loads the 75 mm he holds the safety: trigger and power
// traverse are dead until he is done. When the coax belt runs out he changes it, and a 75 mm load ordered
// meanwhile waits for him. The bow gunner changes his own belts, and his gun is out of action while he does.
// The commander picks the round type, orders a load, and can set AUTO so the loader reloads the selected type
// after every shot while any are left.

/** @typedef {'ap'|'he'} MainRound */

/**
 * @typedef {Object} Loader
 * @property {Record<MainRound, number>} ammo   75 mm rounds left in the racks
 * @property {MainRound|null} breech             loaded round, or null
 * @property {{type:MainRound, left:number}|null} loading
 * @property {boolean} pending                   a 75 mm load is waiting for the coax belt change
 * @property {MainRound} select                  the commander's round switch
 * @property {boolean} auto                      reload the selected type after each shot
 * @property {number} boxes                      full 250-round .30 boxes left in the tank
 * @property {number} coax                       rounds left on the coax belt
 * @property {number} bow                        rounds left on the bow gun belt
 * @property {number} coaxReload                 s left changing the coax belt (0 = not)
 * @property {number} bowReload                  s left changing the bow gun belt (0 = not)
 */

/**
 * M4 (75) stowage, from the US Army stowage table: 97 rounds of 75 mm (issued as 50% HE, 40% AP, 10% WP smoke;
 * we have no smoke yet, so we start half and half) and 6,750 rounds of .30 in 27 boxes of 250, one box on each
 * gun's ready rack. The later wet-stowage M4A3 (75) W carried 104.
 */
export const STOWAGE = {main:97, boxes:27, belt:250};
/**
 * Seconds to load one 75 mm round. The M3's breech opens and throws out the case on recoil; the loader takes a
 * round from the rack, rams it (the breech closes itself) and lets go of the safety. About 4–5.5 s from the
 * ready racks, so a good crew manages about a dozen rounds a minute.
 */
const LOAD_TIME = {min:4, max:5.5};
/** Changing a .30 belt: open the cover, lay in the new belt, close, pull the charging handle twice. */
const BELT_TIME = {min:7, max:9};

const between = (/** @type {{min:number, max:number}} */ r) => r.min + Math.random() * (r.max - r.min);

/** Both machine guns start with a belt in; the 75 mm starts empty. @param {number} apShare 0..1 @returns {Loader} */
export function createLoader(apShare = 0.5) {
  const ap = Math.round(STOWAGE.main * apShare);
  return {ammo:{ap, he:STOWAGE.main - ap}, breech:null, loading:null, pending:false, select:'he', auto:false,
    boxes:STOWAGE.boxes - 2, coax:STOWAGE.belt, bow:STOWAGE.belt, coaxReload:0, bowReload:0};
}

/** Dev only: refill to a new split. @param {Loader} l @param {number} apCount */
export function setLoadout(l, apCount) {
  const ap = Math.max(0, Math.min(STOWAGE.main, Math.round(apCount)));
  l.ammo = {ap, he:STOWAGE.main - ap};
  l.boxes = STOWAGE.boxes - 2;
}

/** @param {Loader} l */
function startMainLoad(l) {
  l.ammo[l.select]--;
  l.loading = {type:l.select, left:between(LOAD_TIME)};
}

/** Order a 75 mm load of the selected type. Returns a reason if the loader can't. @param {Loader} l @returns {string|null} */
export function orderLoad(l) {
  if (l.loading || l.pending) return 'Already loading';
  if (l.breech) return 'Already loaded';
  if (l.ammo[l.select] <= 0) return `No ${l.select.toUpperCase()} left`;
  if (l.coaxReload > 0) { l.pending = true; return null; } // after the belt
  startMainLoad(l);
  return null;
}

/**
 * Advance the crew's hands. Returns what finished this frame.
 * @param {Loader} l @param {number} dt @returns {{up:boolean, coax:boolean, bow:boolean}}
 */
export function stepLoader(l, dt) {
  const done = {up:false, coax:false, bow:false};
  if (l.loading) {
    l.loading.left -= dt;
    if (l.loading.left <= 0) { l.breech = l.loading.type; l.loading = null; done.up = true; }
  }
  // Coax belt: the loader changes it once he is not busy with the 75 mm.
  if (l.coax === 0 && l.coaxReload === 0 && !l.loading && l.boxes > 0) { l.boxes--; l.coaxReload = between(BELT_TIME); }
  if (l.coaxReload > 0) {
    l.coaxReload = Math.max(0, l.coaxReload - dt);
    if (l.coaxReload === 0) {
      l.coax = STOWAGE.belt;
      done.coax = true;
      if (l.pending) { l.pending = false; if (!l.breech && l.ammo[l.select] > 0) startMainLoad(l); }
    }
  }
  // Bow gun: its gunner changes the belt himself.
  if (l.bow === 0 && l.bowReload === 0 && l.boxes > 0) { l.boxes--; l.bowReload = between(BELT_TIME); }
  if (l.bowReload > 0) {
    l.bowReload = Math.max(0, l.bowReload - dt);
    if (l.bowReload === 0) { l.bow = STOWAGE.belt; done.bow = true; }
  }
  return done;
}

/** The safety is on while the 75 mm is being loaded: no firing, no power traverse. @param {Loader} l */
export const safetyOn = (l) => !!l.loading;

/** Fire the 75 mm: empties the breech and, on AUTO, starts the next load. @param {Loader} l @returns {MainRound|null} */
export function fireBreech(l) {
  if (!l.breech || l.loading) return null;
  const r = l.breech;
  l.breech = null;
  if (l.auto) orderLoad(l);
  return r;
}
