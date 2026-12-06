// Procedural textures, drawn once on canvases at start: no image files. Value noise in a few octaves,
// tileable, so a small texture can repeat across a big surface without seams.
import * as THREE from 'three';

/** Seeded random numbers, 0..1 (mulberry32). Shared with world.js. @param {number} seed @returns {() => number} */
export function rng(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/**
 * Tileable value noise: a period×period lattice of random values, smoothly interpolated.
 * @param {number} period lattice cells across the tile @param {number} seed
 * @returns {(u:number, v:number) => number} u, v in 0..1 (wraps), result 0..1
 */
function valueNoise(period, seed) {
  const r = rng(seed);
  const lat = new Float32Array(period * period).map(() => r());
  /** @param {number} t */
  const s = (t) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * period, y = (((v % 1) + 1) % 1) * period;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = s(x - x0), fy = s(y - y0);
    const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
    const a = lat[y0 * period + x0], b = lat[y0 * period + x1], c = lat[y1 * period + x0], d = lat[y1 * period + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

/**
 * Sum of octaves, normalised to about 0..1.
 * @param {number} base lattice cells of the first octave @param {number} octaves @param {number} seed
 * @returns {(u:number, v:number) => number}
 */
export function fbm(base, octaves, seed) {
  const layers = Array.from({length:octaves}, (_, i) => valueNoise(base << i, seed + i * 101));
  let total = 0;
  for (let i = 0; i < octaves; i++) total += 0.5 ** i;
  return (u, v) => {
    let n = 0;
    for (let i = 0; i < octaves; i++) n += layers[i](u, v) * 0.5 ** i;
    return n / total;
  };
}

/**
 * Paint a size×size texture pixel by pixel.
 * @param {number} size @param {(u:number, v:number) => [number, number, number]} paint rgb 0..255
 * @param {number} [repeat] how often it repeats across a surface whose UVs run 0..1
 * @returns {THREE.CanvasTexture}
 */
function paintTexture(size, paint, repeat = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, gr, b] = paint(x / size, y / size);
    const i = (y * size + x) * 4;
    img.data[i] = r; img.data[i + 1] = gr; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

/** @param {number} v @returns {number} */
const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));

/**
 * Ground detail: grass and dirt grain, close to white so the ground's vertex colours carry the hue.
 * Meant to repeat every few metres.
 */
export function groundDetail() {
  const n = fbm(8, 5, 11), clump = fbm(4, 3, 12);
  return paintTexture(256, (u, v) => {
    const k = 0.86 + 0.24 * n(u, v) + (clump(u, v) > 0.62 ? -0.07 : 0);
    return [byte(255 * k * 1.0), byte(255 * k * 0.98), byte(255 * k * 0.9)];
  });
}

/**
 * Grime for painted steel: mottling, rain streaks running down the faces (v), darker dirt near the
 * edges of every face. Near white, multiplied by the material colour.
 * @param {number} seed @param {boolean} [edges] darken near the face edges (plate) or not (cast)
 */
export function grime(seed, edges = true) {
  const mottle = fbm(4, 4, seed), streak = fbm(16, 2, seed + 7), fine = fbm(32, 2, seed + 13);
  return paintTexture(256, (u, v) => {
    const edge = Math.min(u, 1 - u, v, 1 - v);
    const dirt = edges && edge < 0.12 ? (0.12 - edge) / 0.12 * 0.28 : 0;
    // Streaks: noise stretched along v, strongest towards the bottom of a face.
    const s = Math.max(0, streak(u, v * 0.06) - 0.55) * 0.9 * (0.4 + v);
    const k = 0.86 + 0.22 * (mottle(u, v) - 0.5) + 0.1 * (fine(u, v) - 0.5) - dirt - s;
    return [byte(255 * k), byte(255 * k * 0.99), byte(255 * k * 0.95)];
  });
}

/** Rusted, weathered hulk: patches of rust brown over faded grey-green, already coloured (material white). */
export function rust() {
  const big = fbm(4, 4, 31), fine = fbm(32, 2, 32);
  return paintTexture(256, (u, v) => {
    const r = big(u, v), f = fine(u, v) - 0.5;
    const t = Math.max(0, Math.min(1, (r - 0.45) * 4)); // 0 paint, 1 rust
    const paint = [92, 96, 76], ox = [118, 66, 38];
    const k = 1 + 0.25 * f;
    return [byte((paint[0] + (ox[0] - paint[0]) * t) * k), byte((paint[1] + (ox[1] - paint[1]) * t) * k), byte((paint[2] + (ox[2] - paint[2]) * t) * k)];
  });
}

/** Faded canvas: a fine weave and blotches. Near white, multiplied by the material colour. */
export function canvasCloth() {
  const blot = fbm(4, 3, 41), fine = fbm(64, 1, 42);
  return paintTexture(256, (u, v) => {
    const weave = ((Math.floor(u * 128) + Math.floor(v * 128)) & 1) ? 0.04 : -0.04;
    const k = 0.9 + 0.25 * (blot(u, v) - 0.5) + 0.12 * (fine(u, v) - 0.5) + weave;
    return [byte(255 * k), byte(255 * k * 0.98), byte(255 * k * 0.92)];
  });
}

/** Burnt-out: black with brown-grey ash patches, already coloured. */
export function charred() {
  const n = fbm(4, 4, 51), fine = fbm(32, 2, 52);
  return paintTexture(256, (u, v) => {
    const a = n(u, v), f = fine(u, v) - 0.5;
    const k = 1 + 0.4 * f;
    return a > 0.58 ? [byte(78 * k), byte(66 * k), byte(56 * k)] : [byte(30 * k), byte(27 * k), byte(24 * k)];
  });
}

/** Soft dark blob for fake contact shadows: a radial fade, used as an alpha-blended decal. */
export function blob() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const grd = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(0.6, 'rgba(0,0,0,0.3)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
