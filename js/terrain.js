// Mini contour maps of the land around a place.
//
// Heights come from the free "Terrarium" elevation tiles in the AWS Terrain
// open dataset: map tiles whose pixel colors encode meters above sea level
// (about 30 m per pixel at zoom 12). Tiles are kept on the device once
// fetched, so a map, and any place inside an area already saved, can be
// drawn later with no connection. Nothing but the tile numbers (a few miles
// square each) is sent anywhere.
import * as db from './store.js';

const Z = 12;
const TILE = 256;
const HALF_M = 4828;            // 3 miles each way: a 6 × 6 mile map
const URL = (x, y) => `https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${Z}/${x}/${y}.png`;
const M_FT = 3.28084;

const world = (lat, lon) => {
  const n = TILE * 2 ** Z;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lon + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
};
const mpp = (lat) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** Z;

// ---------- Tiles ----------
const mem = new Map();          // decoded tiles: "x/y" -> Float32Array of meters
const key = (x, y) => `tile:${Z}/${x}/${y}`;

async function decode(blob) {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = TILE; c.height = TILE;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const px = ctx.getImageData(0, 0, TILE, TILE).data;
  const h = new Float32Array(TILE * TILE);
  for (let i = 0; i < h.length; i++) h[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
  return h;
}

// A tile's heights: from memory, then the device, then (if allowed) the network.
async function tile(x, y, { fetchOk = navigator.onLine } = {}) {
  const k = `${x}/${y}`;
  if (mem.has(k)) return mem.get(k);
  let blob = await db.kvGet(key(x, y));
  if (!blob && fetchOk) {
    try {
      const r = await fetch(URL(x, y));
      if (r.ok) { blob = await r.blob(); await db.kvSet(key(x, y), blob); }
    } catch { /* offline or blocked */ }
  }
  if (!blob) return null;
  const h = await decode(blob);
  mem.set(k, h);
  return h;
}

function tileRange(lat, lon, extraTiles = 0) {
  const c = world(lat, lon);
  const half = HALF_M / mpp(lat) + extraTiles * TILE;
  return {
    c, half: HALF_M / mpp(lat),
    x0: Math.floor((c.x - half) / TILE), x1: Math.floor((c.x + half) / TILE),
    y0: Math.floor((c.y - half) / TILE), y1: Math.floor((c.y + half) / TILE),
  };
}

// Heights around a place: { w, h, data (meters), mpp, origin } or null if
// some tiles aren't on the device and can't be fetched now.
export async function grid(lat, lon, opts = {}) {
  const r = tileRange(lat, lon);
  const side = Math.round(r.half * 2);
  const ox = Math.round(r.c.x - r.half), oy = Math.round(r.c.y - r.half);
  const tiles = {};
  for (let ty = r.y0; ty <= r.y1; ty++) for (let tx = r.x0; tx <= r.x1; tx++) {
    const t = await tile(tx, ty, opts);
    if (!t) return null;
    tiles[`${tx}/${ty}`] = t;
  }
  const data = new Float32Array(side * side);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const gx = ox + i, gy = oy + j;
    const t = tiles[`${Math.floor(gx / TILE)}/${Math.floor(gy / TILE)}`];
    data[j * side + i] = t[(gy % TILE) * TILE + (gx % TILE)];
  }
  return { w: side, h: side, data, mpp: mpp(lat), ox, oy, lat, lon };
}

// Ground elevation (feet) at a point, if its tile is available.
export async function elevationFt(lat, lon, opts = {}) {
  const c = world(lat, lon);
  const tx = Math.floor(c.x / TILE), ty = Math.floor(c.y / TILE);
  const t = await tile(tx, ty, opts);
  if (!t) return null;
  return t[Math.floor(c.y - ty * TILE) * TILE + Math.floor(c.x - tx * TILE)] * M_FT;
}

// Keep a wider area on the device so places inside it work offline.
// ring 2 = about 23 × 23 miles. Returns how many tiles are now saved.
export async function saveArea(lat, lon, ring = 2, onProgress) {
  const r = tileRange(lat, lon, ring);
  const all = [];
  for (let ty = r.y0; ty <= r.y1; ty++) for (let tx = r.x0; tx <= r.x1; tx++) all.push([tx, ty]);
  let done = 0, ok = 0;
  for (const [tx, ty] of all) {
    if (await tile(tx, ty, { fetchOk: true })) ok++;
    onProgress?.(++done, all.length);
  }
  const milesAcross = Math.round(((r.x1 - r.x0 + 1) * TILE * mpp(lat)) / 1609.34);
  return { ok, total: all.length, milesAcross };
}

// Is the map for this point already drawable with no connection?
export async function onDevice(lat, lon) {
  const r = tileRange(lat, lon);
  for (let ty = r.y0; ty <= r.y1; ty++) for (let tx = r.x0; tx <= r.x1; tx++) {
    if (!mem.has(`${tx}/${ty}`) && !(await db.kvGet(key(tx, ty)))) return false;
  }
  return true;
}

// ---------- Drawing ----------
// Contour segments for one level by marching squares over a (sub-sampled) grid.
function contour(g, step, level, out) {
  const { w, h, data } = g;
  const at = (i, j) => data[j * w + i];
  for (let j = 0; j + step < h; j += step) for (let i = 0; i + step < w; i += step) {
    const a = at(i, j), b = at(i + step, j), c = at(i + step, j + step), d = at(i, j + step);
    const idx = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
    if (idx === 0 || idx === 15) continue;
    const lerp = (v0, v1) => (level - v0) / (v1 - v0);
    const T = [i + step * lerp(a, b), j], R = [i + step, j + step * lerp(b, c)];
    const B = [i + step * lerp(d, c), j + step], L = [i, j + step * lerp(a, d)];
    const seg = {
      1: [[L, B]], 2: [[B, R]], 3: [[L, R]], 4: [[T, R]], 5: [[T, L], [B, R]], 6: [[T, B]], 7: [[T, L]],
      8: [[T, L]], 9: [[T, B]], 10: [[T, R], [L, B]], 11: [[T, R]], 12: [[L, R]], 13: [[B, R]], 14: [[L, B]],
    }[idx];
    for (const s of seg) out.push(s);
  }
}

function hillshade(g, pal) {
  const { w, h, data, mpp: m } = g;
  const img = new ImageData(w, h);
  // Light from the northwest, 45° up (the usual for shaded relief).
  const azm = (135 * Math.PI) / 180, alt = (45 * Math.PI) / 180;
  const flat = Math.sin(alt);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const z = (x, y) => data[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
    const dzdx = (z(i + 1, j) - z(i - 1, j)) / (2 * m) * 1.6;
    const dzdy = (z(i, j + 1) - z(i, j - 1)) / (2 * m) * 1.6;
    const slope = Math.atan(Math.hypot(dzdx, dzdy));
    const aspect = Math.atan2(dzdy, -dzdx);
    const v = Math.cos(alt) * Math.sin(slope) * Math.cos(azm - aspect) + Math.sin(alt) * Math.cos(slope) - flat;
    const [col, a] = v < 0 ? [pal.shade, Math.min(1, -v * 2.2) * pal.shadeA] : [pal.light, Math.min(1, v * 2.2) * pal.lightA];
    const p = (j * w + i) * 4;
    img.data[p] = col[0]; img.data[p + 1] = col[1]; img.data[p + 2] = col[2]; img.data[p + 3] = Math.round(a * 255);
  }
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').putImageData(img, 0, 0);
  return c;
}

const FT_STEPS = [10, 20, 40, 80, 100, 200, 400, 1000];

function frame(ctx, size, pal) {
  ctx.fillStyle = pal.paper;
  ctx.fillRect(0, 0, size, size);
}

function northArrow(ctx, size, pal, small) {
  if (small) return;
  const x = size - 22, y = 26;
  ctx.fillStyle = pal.text; ctx.strokeStyle = pal.text; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x + 6, y + 6); ctx.lineTo(x, y + 2); ctx.lineTo(x - 6, y + 6); ctx.closePath(); ctx.fill();
  ctx.font = `600 11px ${pal.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText('N', x, y + 8);
}

function scaleBar(ctx, size, pxPerM, pal, small) {
  if (small) return;
  const mile = 1609.34 * pxPerM;
  const x = 12, y = size - 14;
  ctx.fillStyle = pal.paper; ctx.globalAlpha = 0.8;
  ctx.fillRect(x - 6, y - 20, mile + 12, 26); ctx.globalAlpha = 1;
  ctx.strokeStyle = pal.text; ctx.fillStyle = pal.text; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x, y); ctx.lineTo(x + mile, y); ctx.lineTo(x + mile, y - 4); ctx.stroke();
  ctx.font = `600 11px ${pal.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.fillText('1 mi', x + mile / 2, y - 3);
}

function marker(ctx, x, y, pal, main, label, small) {
  const r = main ? (small ? 3.5 : 6) : 3.5;
  ctx.beginPath(); ctx.arc(x, y, r + 2, 0, Math.PI * 2); ctx.fillStyle = pal.paper; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = main ? pal.marker : pal.text; ctx.fill();
  if (main && !small) {
    ctx.beginPath(); ctx.arc(x, y, r + 7, 0, Math.PI * 2); ctx.strokeStyle = pal.marker; ctx.lineWidth = 1.5; ctx.stroke();
  }
  if (label && !small) {
    ctx.font = `${main ? 700 : 600} ${main ? 13 : 11}px ${pal.font}`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.5; ctx.strokeStyle = pal.paper; ctx.lineJoin = 'round';
    ctx.strokeText(label, x + r + 10, y); ctx.fillStyle = pal.text; ctx.fillText(label, x + r + 10, y);
  }
}

// Draw the map of grid g on a canvas `size` CSS pixels square.
// markers: [{ lat, lon, label, main }]
export function draw(canvas, g, { size, pal, markers = [], small = false }) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(size * dpr); canvas.height = Math.round(size * dpr);
  canvas.style.width = `${size}px`; canvas.style.height = `${size}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  frame(ctx, size, pal);
  const k = size / g.w;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(hillshade(g, pal), 0, 0, size, size);

  // Contour interval: as fine as the relief allows without crowding.
  let lo = Infinity, hi = -Infinity;
  for (const v of g.data) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const reliefFt = (hi - lo) * M_FT;
  const maxLines = small ? 14 : 40;
  const stepFt = FT_STEPS.find((s) => reliefFt / s <= maxLines) || 1000;
  const indexFt = stepFt * 5;
  const step = small ? 3 : Math.max(1, Math.round(g.w / 220));
  const labels = [];
  for (let ft = Math.ceil((lo * M_FT) / stepFt) * stepFt; ft <= hi * M_FT; ft += stepFt) {
    const segs = [];
    contour(g, step, ft / M_FT, segs);
    if (!segs.length) continue;
    const isIndex = ft % indexFt === 0;
    ctx.strokeStyle = isIndex ? pal.index : pal.line;
    ctx.lineWidth = isIndex ? (small ? 0.9 : 1.4) : (small ? 0.5 : 0.7);
    ctx.beginPath();
    for (const [[x1, y1], [x2, y2]] of segs) { ctx.moveTo(x1 * k, y1 * k); ctx.lineTo(x2 * k, y2 * k); }
    ctx.stroke();
    if (isIndex && !small) labels.push({ ft, segs });
  }
  // A few elevation labels on the bold lines, spread out and off the edges.
  if (!small) {
    const placed = [];
    ctx.font = `600 10px ${pal.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const { ft, segs } of labels) {
      let n = 0;
      for (let s = Math.floor(segs.length / 3); s < segs.length && n < 2; s += Math.max(1, Math.floor(segs.length / 5))) {
        const [[x1, y1], [x2, y2]] = segs[s];
        const x = ((x1 + x2) / 2) * k, y = ((y1 + y2) / 2) * k;
        if (x < 30 || y < 30 || x > size - 30 || y > size - 30) continue;
        if (placed.some((p) => Math.hypot(p[0] - x, p[1] - y) < 70)) continue;
        let a = Math.atan2(y2 - y1, x2 - x1);
        if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI;
        const txt = ft.toLocaleString();
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        const tw = ctx.measureText(txt).width + 6;
        ctx.fillStyle = pal.paper; ctx.globalAlpha = 0.85; ctx.fillRect(-tw / 2, -6, tw, 12); ctx.globalAlpha = 1;
        ctx.fillStyle = pal.index; ctx.fillText(txt, 0, 0.5);
        ctx.restore();
        placed.push([x, y]); n++;
      }
    }
  }
  const pxPerM = size / (g.w * g.mpp);
  for (const m of [...markers].sort((a, b) => !!a.main - !!b.main)) {
    const p = world(m.lat, m.lon);
    const x = (p.x - g.ox) * k, y = (p.y - g.oy) * k;
    if (x < 0 || y < 0 || x > size || y > size) continue;
    marker(ctx, x, y, pal, m.main, m.label, small);
  }
  northArrow(ctx, size, pal, small);
  scaleBar(ctx, size, pxPerM, pal, small);
  if (!small) {
    ctx.font = `500 10px ${pal.font}`; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillStyle = pal.text;
    const note = `Contours every ${stepFt} ft`;
    const tw = ctx.measureText(note).width;
    ctx.fillStyle = pal.paper; ctx.globalAlpha = 0.8;
    ctx.fillRect(size - tw - 16, size - 22, tw + 12, 18); ctx.globalAlpha = 1;
    ctx.fillStyle = pal.text;
    ctx.fillText(note, size - 10, size - 8);
  }
  return { stepFt };
}

// No map data yet (no connection): the same frame, honestly empty.
export function placeholder(canvas, { size, pal, label, lines = [], small = false }) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(size * dpr); canvas.height = Math.round(size * dpr);
  canvas.style.width = `${size}px`; canvas.style.height = `${size}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  frame(ctx, size, pal);
  const c = size / 2;
  ctx.setLineDash([4, 5]); ctx.strokeStyle = pal.line; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(c, c, size * 0.34, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  marker(ctx, c, c, pal, true, small ? '' : label, small);
  northArrow(ctx, size, pal, small);
  if (!small) {
    ctx.fillStyle = pal.text; ctx.font = `500 12px ${pal.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    lines.forEach((t, i) => ctx.fillText(t, c, size - 46 + i * 16));
  }
}
