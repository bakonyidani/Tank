// Commander's map: the test field drawn like a 1944 US Army 1:25,000 sheet. Cream paper, a black
// 1,000 m grid with two-digit easting and northing numbers, brown contours (every 20 m, index every 100 m),
// black buildings, green tree symbols, a title block, scale bar and north arrow. The map does NOT show where
// we are: navigation is part of the game (add ?dev to the page address to see the tank for testing). Over it lies a clear acetate overlay you can mark with a red grease pencil,
// the way commanders drew on their maps. Drag to pan, pinch to zoom.

/** @typedef {import('./world.js').MapData} MapData */
/** @typedef {{x:number, z:number, heading:number, turretDeg:number}} MapTank */

const PAPER = '#efe7cf', INK = '#1d1b17', GRID = 'rgba(29,27,23,.55)', CONTOUR = '#9a6b3c', WOOD = '#4f7a3a',
  WATER = '#3b6fa8', FRIEND = '#1f4fa0', PENCIL = '#c8241c';
const FONT = '"Saira Condensed", "Arial Narrow", sans-serif';
/** Grid numbering: the 1 km lines through our origin are 50 easting and 50 northing. */
const GRID_ORIGIN = 50;
/** Dev only: show our own tank on the map. */
const SHOW_TANK = new URLSearchParams(location.search).has('dev');

/**
 * @param {HTMLCanvasElement} canvas @param {MapData} data @param {() => MapTank} getTank
 * @returns {{draw:() => void, resize:() => void, setPencil:(on:boolean) => void, clear:() => void, centre:() => void}}
 */
export function createMap(canvas, data, getTank) {
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  // View: world point at the centre of the screen, and pixels per metre.
  const view = {x:0, z:-1000, s:0.12};
  let pencil = false;
  /** Grease-pencil strokes, in world metres so they stay put on the map. @type {number[][][]} */
  const strokes = [];
  let dpr = 1;
  /** Redraw only when something changed (pan, zoom, pencil, resize); the sheet is static otherwise. */
  let dirty = true;

  const sx = (/** @type {number} */ x) => (x - view.x) * view.s + canvas.clientWidth / 2;
  const sy = (/** @type {number} */ z) => (z - view.z) * view.s + canvas.clientHeight / 2;
  const wx = (/** @type {number} */ px) => (px - canvas.clientWidth / 2) / view.s + view.x;
  const wz = (/** @type {number} */ py) => (py - canvas.clientHeight / 2) / view.s + view.z;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    dirty = true;
  }

  function contours() {
    for (const h of data.hills) {
      for (let e = 20; e < h.base + h.h; e += 20) {
        if (e < h.base) continue;
        const r = h.r * (1 - (e - h.base) / h.h);
        if (r * view.s < 1.5) continue;
        const index = e % 100 === 0;
        g.strokeStyle = CONTOUR;
        g.lineWidth = index ? 1.6 : 0.8;
        g.beginPath();
        g.arc(sx(h.x), sy(h.z), r * view.s, 0, Math.PI * 2);
        g.stroke();
        if (index && r * view.s > 30) {
          g.fillStyle = CONTOUR;
          g.font = `600 11px ${FONT}`;
          g.textAlign = 'center';
          g.fillText(String(e), sx(h.x), sy(h.z) - r * view.s + 4);
        }
      }
      // Spot height on the summit.
      const top = Math.round(h.base + h.h);
      g.fillStyle = INK;
      g.beginPath();
      g.arc(sx(h.x), sy(h.z), 1.6, 0, Math.PI * 2);
      g.fill();
      g.font = `600 11px ${FONT}`;
      g.textAlign = 'left';
      g.fillText(String(top), sx(h.x) + 4, sy(h.z) + 4);
    }
  }

  function grid() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    const x0 = Math.floor(wx(0) / 1000) * 1000, x1 = wx(W), z0 = Math.floor(wz(0) / 1000) * 1000, z1 = wz(H);
    g.strokeStyle = GRID;
    g.lineWidth = 1;
    g.fillStyle = INK;
    g.font = `700 13px ${FONT}`;
    for (let x = x0; x <= x1; x += 1000) {
      g.beginPath(); g.moveTo(sx(x), 0); g.lineTo(sx(x), H); g.stroke();
      g.textAlign = 'center';
      g.fillText(String(GRID_ORIGIN + x / 1000).padStart(2, '0'), sx(x) + 10, H - 6);
    }
    for (let z = z0; z <= z1; z += 1000) {
      g.beginPath(); g.moveTo(0, sy(z)); g.lineTo(W, sy(z)); g.stroke();
      g.textAlign = 'left';
      g.fillText(String(GRID_ORIGIN - z / 1000).padStart(2, '0'), 4, sy(z) - 4);
    }
  }

  function features() {
    const k = Math.max(0.6, Math.min(2, view.s / 0.12)); // symbols grow a little when zoomed in
    for (const f of data.features) {
      const x = sx(f.x), y = sy(f.z);
      if (f.kind === 'house') {
        // Buildings: solid black squares, to scale once big enough.
        const s = Math.max(3.5 * k, 8 * f.size * view.s);
        g.save(); g.translate(x, y); g.rotate(-f.rot); g.fillStyle = INK; g.fillRect(-s / 2, -s / 2, s, s); g.restore();
      } else if (f.kind === 'tree') {
        // Trees: the small round tree sign in green.
        g.strokeStyle = WOOD; g.fillStyle = 'rgba(79,122,58,.25)'; g.lineWidth = 1.2;
        g.beginPath(); g.arc(x, y, 3 * k, 0, Math.PI * 2); g.fill(); g.stroke();
      } else if (f.kind === 'silo') {
        g.fillStyle = INK; g.beginPath(); g.arc(x, y, 3 * k, 0, Math.PI * 2); g.fill();
        g.fillStyle = PAPER; g.beginPath(); g.arc(x, y, 1.2 * k, 0, Math.PI * 2); g.fill();
      } else if (f.kind === 'tower') {
        // Tower: open square with a dot, a landmark worth a label.
        g.strokeStyle = INK; g.lineWidth = 1.4; g.strokeRect(x - 3.5 * k, y - 3.5 * k, 7 * k, 7 * k);
        g.fillStyle = INK; g.beginPath(); g.arc(x, y, 1.2 * k, 0, Math.PI * 2); g.fill();
        g.font = `italic 600 11px ${FONT}`; g.textAlign = 'left'; g.fillText('Tr', x + 5 * k, y - 4 * k);
      } else if (f.kind === 'rock') {
        g.fillStyle = CONTOUR; g.beginPath(); g.arc(x, y, 2 * k, 0, Math.PI * 2); g.fill();
      }
      // Knocked-out vehicles are not on the sheet.
    }
  }

  function range() {
    // The firing range: a dashed danger-area boundary, the stations marked with their range in metres.
    g.strokeStyle = PENCIL; g.setLineDash([8, 6]); g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(sx(0), sy(0));
    g.arc(sx(0), sy(0), 2800 * view.s, -Math.PI / 2 - 50 * Math.PI / 180, -Math.PI / 2 + 50 * Math.PI / 180);
    g.closePath(); g.stroke(); g.setLineDash([]);
    g.fillStyle = PENCIL; g.font = `700 13px ${FONT}`; g.textAlign = 'center';
    g.fillText('FIRING RANGE', sx(-1250), sy(-1900));
    g.fillText('DANGER AREA', sx(-1250), sy(-1900) + 15);
    g.font = `600 11px ${FONT}`;
    for (const r of data.ranges) {
      g.fillStyle = INK;
      g.fillRect(sx(r.x) - 2, sy(r.z) - 2, 4, 4);
      g.fillText(String(r.dist), sx(r.x), sy(r.z) - 6);
    }
  }

  function tank() {
    const t = getTank();
    const x = sx(t.x), y = sy(t.z);
    const a = t.heading * Math.PI / 180, ta = (t.heading + t.turretDeg) * Math.PI / 180;
    // Turret line out to 1,500 m.
    g.strokeStyle = FRIEND; g.lineWidth = 1.2; g.setLineDash([4, 4]);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(ta) * 1500 * view.s, y - Math.cos(ta) * 1500 * view.s); g.stroke();
    g.setLineDash([]);
    // Friendly vehicle: blue arrow along the hull.
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = FRIEND; g.strokeStyle = PAPER; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -11); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  function overlay() {
    g.strokeStyle = PENCIL; g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const s of strokes) {
      g.beginPath();
      s.forEach((p, i) => (i ? g.lineTo(sx(p[0]), sy(p[1])) : g.moveTo(sx(p[0]), sy(p[1]))));
      g.stroke();
    }
  }

  function margin() {
    const W = canvas.clientWidth;
    // Title block, top right of the sheet.
    const bw = 236, bx = W - bw - 58, by = 8; // left of the help button
    g.fillStyle = PAPER; g.strokeStyle = INK; g.lineWidth = 1.5;
    g.fillRect(bx, by, bw, 50); g.strokeRect(bx, by, bw, 50);
    g.fillStyle = INK; g.textAlign = 'left';
    g.font = `700 15px ${FONT}`; g.fillText('TEST FIELD', bx + 8, by + 18);
    g.font = `500 11px ${FONT}`; g.fillText('SHEET 1944 · 1:25,000 · GRID 1,000 m', bx + 8, by + 32);
    g.fillText('CONTOURS 20 m · ELEVATIONS IN METRES', bx + 8, by + 45);
    // Scale bar: 0–1 km at the current zoom.
    const len = 1000 * view.s, x0 = bx, y0 = by + 70;
    g.fillStyle = INK;
    for (let i = 0; i < 4; i++) if (i % 2 === 0) g.fillRect(x0 + i * len / 4, y0, len / 4, 4);
    g.strokeRect(x0, y0, len, 4);
    g.font = `600 11px ${FONT}`; g.textAlign = 'center';
    g.fillText('0', x0, y0 + 16); g.fillText('1 km', x0 + len, y0 + 16);
    // North arrow, left of the title block.
    const nx = bx - 22, ny = by + 26;
    g.beginPath(); g.moveTo(nx, ny - 18); g.lineTo(nx + 7, ny + 8); g.lineTo(nx, ny + 3); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(nx, ny - 18); g.lineTo(nx - 7, ny + 8); g.lineTo(nx, ny + 3); g.closePath(); g.stroke();
    g.font = `700 13px ${FONT}`; g.fillText('N', nx, ny + 22);
    rose();
  }

  /** Compass rose, bottom left of the sheet: north is straight up, degrees clockwise, like the vehicle compass. */
  function rose() {
    const H = canvas.clientHeight, r = 46;
    const cx = 18 + r, cy = H - 18 - r;
    g.fillStyle = 'rgba(239,231,207,.9)'; g.strokeStyle = INK; g.lineWidth = 1.2;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.arc(cx, cy, r - 13, 0, Math.PI * 2); g.lineWidth = 0.6; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let d = 0; d < 360; d += 10) {
      const a = d * Math.PI / 180, sx = Math.sin(a), sy = -Math.cos(a);
      const r2 = d % 30 === 0 ? r - 7 : r - 4;
      g.lineWidth = d % 30 === 0 ? 1.2 : 0.6;
      g.beginPath(); g.moveTo(cx + sx * r, cy + sy * r); g.lineTo(cx + sx * r2, cy + sy * r2); g.stroke();
      if (d % 30 === 0 && d % 90 !== 0) {
        g.fillStyle = INK; g.font = `500 8px ${FONT}`;
        g.fillText(String(d), cx + sx * (r - 13), cy + sy * (r - 13));
      }
    }
    // Four-point star; the north point is solid red, the rest half filled like a printed rose.
    for (let q = 0; q < 4; q++) {
      const a = q * Math.PI / 2, len = r - 20, w = 5;
      const tip = [Math.sin(a) * len, -Math.cos(a) * len];
      const left = [Math.sin(a - Math.PI / 2) * w, -Math.cos(a - Math.PI / 2) * w];
      g.fillStyle = q === 0 ? '#c8241c' : INK;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + tip[0], cy + tip[1]); g.lineTo(cx + left[0], cy + left[1]); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + tip[0], cy + tip[1]); g.lineTo(cx - left[0], cy - left[1]); g.closePath();
      g.strokeStyle = q === 0 ? '#c8241c' : INK; g.lineWidth = 1; g.stroke();
    }
    g.fillStyle = INK; g.font = `700 11px ${FONT}`;
    const lab = /** @type {[string, number, number][]} */ ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]]);
    for (const [t, x, y] of lab) {
      g.fillStyle = t === 'N' ? '#c8241c' : INK;
      g.fillText(t, cx + x * (r - 13), cy + y * (r - 13));
    }
    g.textBaseline = 'alphabetic';
  }

  function draw() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr)) resize();
    if (!dirty && !SHOW_TANK) return; // with ?dev the tank moves, so keep drawing
    dirty = false;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = PAPER;
    g.fillRect(0, 0, W, H);
    contours();
    grid();
    range();
    features();
    if (SHOW_TANK) tank();
    overlay();
    margin();
  }

  /* ---------- touch: one finger pans (or draws with the pencil), two fingers pinch ---------- */
  /** @type {Map<number, {x:number, y:number}>} */
  const pts = new Map();
  /** @type {number[][]|null} */
  let stroke = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, {x:e.offsetX, y:e.offsetY});
    if (pencil && pts.size === 1) { stroke = [[wx(e.offsetX), wz(e.offsetY)]]; strokes.push(stroke); }
    if (pts.size > 1) stroke = null;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    dirty = true;
    if (pts.size === 1) {
      if (stroke) stroke.push([wx(e.offsetX), wz(e.offsetY)]);
      else { view.x -= (e.offsetX - p.x) / view.s; view.z -= (e.offsetY - p.y) / view.s; }
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      p.x = e.offsetX; p.y = e.offsetY;
      const [c, d] = [...pts.values()];
      const after = Math.hypot(c.x - d.x, c.y - d.y);
      if (before > 10) view.s = Math.max(0.04, Math.min(1.5, view.s * after / before));
      return;
    }
    p.x = e.offsetX; p.y = e.offsetY;
  });
  const up = (/** @type {PointerEvent} */ e) => { pts.delete(e.pointerId); if (!pts.size) stroke = null; };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); view.s = Math.max(0.04, Math.min(1.5, view.s * Math.exp(-e.deltaY * 0.001))); dirty = true; }, {passive:false});
  // The web font may arrive after the first draw.
  document.fonts?.ready.then(() => { dirty = true; });

  return {
    draw, resize,
    setPencil:(on) => { pencil = on; },
    clear:() => { strokes.length = 0; dirty = true; },
    // Back to the middle of the sheet (where the start is), never to the tank: that would give away our position.
    centre:() => { view.x = 0; view.z = -900; dirty = true; }
  };
}
