// The loader, as game state: what is in the breech, what he is loading, and the ammunition left.
// While he loads he holds the safety: the trigger and the power traverse are dead until he is done.
// The commander picks the round type, orders a load, and can set AUTO so the loader reloads the
// selected type after every shot while any are left.

/** @typedef {'ap'|'he'} MainRound */

/**
 * @typedef {Object} Loader
 * @property {Record<MainRound, number>} ammo   rounds left in the racks
 * @property {number} mg                         .30 cal rounds left (coax and bow share the stowage)
 * @property {MainRound|null} breech             loaded round, or null
 * @property {{type:MainRound, left:number, total:number}|null} loading
 * @property {MainRound} select                  the commander's round switch
 * @property {boolean} auto                      reload the selected type after each shot
 */

/** M4A3 (75) wet stowage: 104 rounds of 75 mm, about 6,250 rounds of .30. */
export const STOWAGE = {main:104, mg:6250};
/**
 * Seconds to load one round. The M3's breech opens and throws out the case on recoil; the loader takes a
 * round from the rack, rams it (the breech closes itself) and lets go of the safety. About 4–5.5 s from the
 * ready racks, so a good crew manages about a dozen rounds a minute.
 */
const LOAD_TIME = {min:4, max:5.5};

/** @param {number} apShare 0..1 of the main-gun stowage that is AP @returns {Loader} */
export function createLoader(apShare = 0.5) {
  const ap = Math.round(STOWAGE.main * apShare);
  return {ammo:{ap, he:STOWAGE.main - ap}, mg:STOWAGE.mg, breech:null, loading:null, select:'he', auto:false};
}

/** Refill the racks to a new split. Whatever is in the breech stays. @param {Loader} l @param {number} apCount */
export function setLoadout(l, apCount) {
  const ap = Math.max(0, Math.min(STOWAGE.main, Math.round(apCount)));
  l.ammo = {ap, he:STOWAGE.main - ap};
  l.mg = STOWAGE.mg;
}

/** Order a load of the selected type. Returns a reason if the loader can't. @param {Loader} l @returns {string|null} */
export function orderLoad(l) {
  if (l.loading) return 'Already loading';
  if (l.breech) return `${l.breech.toUpperCase()} is already loaded`;
  if (l.ammo[l.select] <= 0) return `No ${l.select.toUpperCase()} left`;
  l.ammo[l.select]--;
  const total = LOAD_TIME.min + Math.random() * (LOAD_TIME.max - LOAD_TIME.min);
  l.loading = {type:l.select, left:total, total};
  return null;
}

/** @param {Loader} l @param {number} dt @returns {boolean} true on the frame the round is up */
export function stepLoader(l, dt) {
  if (!l.loading) return false;
  l.loading.left -= dt;
  if (l.loading.left > 0) return false;
  l.breech = l.loading.type;
  l.loading = null;
  return true;
}

/** The safety is on while loading: no firing, no power traverse. @param {Loader} l */
export const safetyOn = (l) => !!l.loading;

/** Fire: empties the breech and, on AUTO, starts the next load. @param {Loader} l @returns {MainRound|null} the round fired */
export function fireBreech(l) {
  if (!l.breech || l.loading) return null;
  const r = l.breech;
  l.breech = null;
  if (l.auto) orderLoad(l);
  return r;
}
