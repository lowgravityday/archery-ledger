// Drawing: arrow marks, shot patterns, heat maps and the trend charts.

import { drawFace, CM } from './targets.js';

export const INK = '#2a1d12';
export const INK_SOFT = '#6b5a43';
export const RULE = 'rgba(74, 52, 28, 0.28)';
export const PARCH = '#efe3c4';
export const GOLD = '#c9a24a';
export const CRIMSON = '#8e2a22';

// Each spot keeps one color everywhere (fixed order, never re-dealt).
export const SPOT_COLORS = {
  TL: '#b07a1e', TR: '#2c6a8a', BR: '#7d3c86', BL: '#b5512a', C: '#2f6f3a',
  T: '#b07a1e', M: '#2f6f3a', B: '#7d3c86',
};
export const spotColor = (key) => SPOT_COLORS[key] || '#555';

export function sizeCanvas(canvas, w, h) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

// One arrow, drawn the same size on screen whatever the zoom (s = scale).
export function drawMark(ctx, x, y, s, { color, label, flyer, suggested, selected, size = 11 }) {
  const r = size / s;
  ctx.save();
  if (selected) {
    ctx.beginPath();
    ctx.arc(x, y, r * 1.75, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(240, 205, 110, 0.45)';
    ctx.fill();
  }
  // Exact point the mark stands for.
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.globalAlpha = suggested ? 0.75 : 1;
  ctx.fillStyle = flyer ? '#f4ead2' : color;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = (flyer ? 3 : 2) / s;
  ctx.strokeStyle = flyer ? CRIMSON : '#fff';
  if (suggested) ctx.setLineDash([4 / s, 3 / s]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (label != null) {
    ctx.fillStyle = flyer ? CRIMSON : '#fff';
    ctx.font = `700 ${12 / s}px Cinzel, Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(label), x, y + 0.5 / s);
  }
  ctx.beginPath();
  ctx.arc(x, y, 1.2 / s, 0, Math.PI * 2);
  ctx.fillStyle = flyer ? CRIMSON : 'rgba(0,0,0,0.85)';
  if (label == null) ctx.fill();
  ctx.restore();
}

// ---------- Shot pattern: every arrow placed relative to its own aim point ----------

function niceStep(R, units) {
  const u = units === 'cm' ? R * CM : R;
  const steps = [0.25, 0.5, 1, 2, 3, 5, 10, 20];
  const step = steps.find((s) => u / s <= 5) || 20;
  return units === 'cm' ? step / CM : step;
}

export function extentOf(pts, mode) {
  // Flyers don't set the scale; they're pinned to the edge if they're past it.
  const kept = pts.filter((p) => !p.flyer);
  const ds = (kept.length ? kept : pts).map((p) => (mode === 'rel' ? p.d / p.r : p.d)).sort((a, b) => a - b);
  const p95 = ds.length ? ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.95))] : 0;
  return Math.max(mode === 'rel' ? 1.2 : 2, p95 * 1.2);
}

function frame(ctx, size, R, { units, mode }) {
  const mini = size < 120;
  const c = size / 2, k = (size / 2 - (mini ? 5 : 14)) / R;
  ctx.fillStyle = PARCH;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = RULE;
  ctx.fillStyle = INK_SOFT;
  ctx.lineWidth = 1;
  ctx.font = '11px "EB Garamond", Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  if (mode === 'rel') {
    for (const f of [0.5, 1, 1.5, 2, 3, 4].filter((f) => f <= R * 1.05)) {
      ring(ctx, c, c, f * k, f === 1);
      if (!mini) ctx.fillText(f === 1 ? 'spot edge' : `${f}×`, c + f * k * 0.707 + 3, c - f * k * 0.707 - 1);
    }
  } else {
    const step = niceStep(R, units);
    const last = Math.floor((R * 1.02) / step) * step;
    for (let d = step; d <= R * 1.02; d += step) {
      ring(ctx, c, c, d * k, false);
      if (mini || (size < 200 && Math.abs(d - last) > 1e-9)) continue;
      const lab = units === 'cm' ? `${Math.round(d * CM * 10) / 10} cm` : `${Math.round(d * 100) / 100}″`;
      ctx.fillText(lab, c + d * k * 0.707 + 3, c - d * k * 0.707 - 1);
    }
  }
  ctx.beginPath();
  ctx.moveTo(c, 8); ctx.lineTo(c, size - 8);
  ctx.moveTo(8, c); ctx.lineTo(size - 8, c);
  ctx.stroke();
  if (mini) return { c, k };
  ctx.fillStyle = INK_SOFT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('high', c, 2);
  ctx.textBaseline = 'bottom';
  ctx.fillText('low', c, size - 2);
  return { c, k };
}

function ring(ctx, x, y, r, strong) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = strong ? 'rgba(74,52,28,0.55)' : RULE;
  ctx.setLineDash(strong ? [] : [3, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function biasMark(ctx, c, k, bias, R, mode, r) {
  if (!bias) return;
  const f = mode === 'rel' ? 1 / r : 1;
  const x = c + bias.dx * f * k, y = c - bias.dy * f * k;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(c, c); ctx.lineTo(x, y);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#fff';
  cross(ctx, x, y, 8);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = INK;
  cross(ctx, x, y, 7);
}

function cross(ctx, x, y, a) {
  ctx.beginPath();
  ctx.moveTo(x - a, y); ctx.lineTo(x + a, y);
  ctx.moveTo(x, y - a); ctx.lineTo(x, y + a);
  ctx.stroke();
}

export function drawPattern(canvas, pts, { size = 300, units = 'in', mode = 'abs', bias = null, R = null } = {}) {
  const ctx = sizeCanvas(canvas, size, size);
  R = R || extentOf(pts, mode);
  const { c, k } = frame(ctx, size, R, { units, mode });
  const order = [...pts].sort((a, b) => Number(a.flyer) - Number(b.flyer));
  for (const p of order) {
    const f = mode === 'rel' ? 1 / p.r : 1;
    let x = c + p.dx * f * k, y = c - p.dy * f * k;
    const off = Math.hypot(x - c, y - c) > size / 2 - 8;
    if (off) { // past the edge: pin to the rim, pointing the way it went
      const a = Math.atan2(y - c, x - c);
      x = c + Math.cos(a) * (size / 2 - 9); y = c + Math.sin(a) * (size / 2 - 9);
    }
    drawMark(ctx, x, y, 1, { color: spotColor(p.spot), flyer: p.flyer, size: 5.5 });
  }
  biasMark(ctx, c, k, bias, R, mode, pts[0]?.r || 1);
  return { R };
}

// Heat map: one hue (ember), pale to dark with density.
export function drawHeat(canvas, pts, { size = 320, units = 'in', mode = 'abs', bias = null } = {}) {
  const ctx = sizeCanvas(canvas, size, size);
  const R = extentOf(pts, mode);
  const { c, k } = frame(ctx, size, R, { units, mode });
  if (!pts.length) return { R };
  const G = 120, cell = size / G;
  const grid = new Float32Array(G * G);
  const sigma = Math.max(size * 0.035, (size * 0.11) * Math.pow(pts.length, -0.2));
  const s2 = 2 * sigma * sigma, reach = Math.ceil((sigma * 3) / cell);
  for (const p of pts) {
    const f = mode === 'rel' ? 1 / p.r : 1;
    const x = c + p.dx * f * k, y = c - p.dy * f * k;
    const gi = Math.floor(x / cell), gj = Math.floor(y / cell);
    for (let j = gj - reach; j <= gj + reach; j++) {
      if (j < 0 || j >= G) continue;
      for (let i = gi - reach; i <= gi + reach; i++) {
        if (i < 0 || i >= G) continue;
        const dx = (i + 0.5) * cell - x, dy = (j + 0.5) * cell - y;
        grid[j * G + i] += Math.exp(-(dx * dx + dy * dy) / s2);
      }
    }
  }
  let max = 0;
  for (const v of grid) if (v > max) max = v;
  const img = ctx.createImageData(G, G);
  for (let i = 0; i < G * G; i++) {
    const t = grid[i] / max;
    const [r, g, b, a] = ember(t);
    img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = a;
  }
  const tmp = document.createElement('canvas');
  tmp.width = G; tmp.height = G;
  tmp.getContext('2d').putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tmp, 0, 0, size, size);
  // Redraw the cross hairs over the color.
  ctx.strokeStyle = 'rgba(42,29,18,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(c, 8); ctx.lineTo(c, size - 8);
  ctx.moveTo(8, c); ctx.lineTo(size - 8, c);
  ctx.stroke();
  biasMark(ctx, c, k, bias, R, mode, pts[0]?.r || 1);
  return { R };
}

// Sequential ramp in one hue (ember red): pale and see-through to deep.
const EMBER = [
  [0.0, [244, 214, 190, 0]],
  [0.12, [236, 180, 150, 90]],
  [0.35, [214, 120, 88, 170]],
  [0.65, [170, 62, 44, 215]],
  [1.0, [104, 22, 18, 240]],
];
function ember(t) {
  for (let i = 1; i < EMBER.length; i++) {
    if (t <= EMBER[i][0]) {
      const [t0, a] = EMBER[i - 1], [t1, b] = EMBER[i];
      const f = (t - t0) / (t1 - t0);
      return a.map((v, j) => Math.round(v + (b[j] - v) * f));
    }
  }
  return EMBER[EMBER.length - 1][1];
}
export const EMBER_CSS = 'linear-gradient(90deg, rgba(244,214,190,0), rgb(236,180,150) 12%, rgb(214,120,88) 35%, rgb(170,62,44) 65%, rgb(104,22,18))';

// ---------- The face with arrows where they landed ----------

export function drawFaceArrows(canvas, face, arrows, { width = 300, labels = true, size = 6 } = {}) {
  const ppi = width / face.width;
  const height = Math.round(face.height * ppi);
  const ctx = sizeCanvas(canvas, width, height);
  drawFace(ctx, face, ppi);
  arrows.forEach((a, i) => {
    drawMark(ctx, a.x * ppi, a.y * ppi, 1, {
      color: spotColor(a.spot), flyer: a.flyer, label: labels ? (a.n ?? i + 1) : null, size,
    });
  });
}

// ---------- Trend charts ----------
// rows: [{ t, label, values: { key: number } }], series: [{ key, name, color, dash }]
// pins: [time]. Returns point positions for hover.

export function drawTrend(canvas, rows, series, pins, { width = 340, height = 190, units = 'in', zero = false } = {}) {
  const ctx = sizeCanvas(canvas, width, height);
  const pad = { l: 40, r: 12, t: 14, b: 24 };
  const W = width - pad.l - pad.r, H = height - pad.t - pad.b;
  ctx.fillStyle = PARCH;
  ctx.fillRect(0, 0, width, height);
  const conv = (v) => (units === 'cm' ? v * CM : v);
  const vals = rows.flatMap((r) => series.map((s) => r.values[s.key]).filter((v) => v != null)).map(conv);
  let lo = zero ? Math.min(0, ...vals) : 0, hi = Math.max(0.5, ...vals);
  if (zero) { const m = Math.max(Math.abs(lo), Math.abs(hi), 0.5); lo = -m; hi = m; }
  const step = niceTick((hi - lo) / 4);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const X = (i) => pad.l + (rows.length <= 1 ? W / 2 : (i / (rows.length - 1)) * W);
  const Y = (v) => pad.t + H - ((v - lo) / (hi - lo)) * H;

  ctx.font = '11px "EB Garamond", Georgia, serif';
  ctx.fillStyle = INK_SOFT;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let v = lo; v <= hi + 1e-9; v += step) {
    ctx.strokeStyle = Math.abs(v) < 1e-9 && zero ? 'rgba(74,52,28,0.6)' : RULE;
    ctx.beginPath();
    ctx.moveTo(pad.l, Y(v)); ctx.lineTo(pad.l + W, Y(v));
    ctx.stroke();
    ctx.fillText(`${+v.toFixed(2)}`, pad.l - 6, Y(v));
  }
  ctx.save();
  ctx.translate(10, pad.t + H / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillText(units, 0, 0);
  ctx.restore();

  // Pin adjustments: a flag between the sessions either side of it.
  ctx.textAlign = 'center';
  for (const t of pins) {
    let x = null;
    if (!rows.length) break;
    if (t <= rows[0].t) x = X(0) - 6;
    else if (t >= rows[rows.length - 1].t) x = X(rows.length - 1) + 6;
    else {
      const i = rows.findIndex((r) => r.t > t);
      const a = rows[i - 1].t, b = rows[i].t;
      x = X(i - 1) + ((t - a) / (b - a || 1)) * (X(i) - X(i - 1));
    }
    x = Math.max(pad.l, Math.min(pad.l + W, x));
    flag(ctx, x, pad.t, pad.t + H);
  }

  // Dates along the bottom, thinned to fit.
  ctx.fillStyle = INK_SOFT;
  ctx.textBaseline = 'top';
  const every = Math.max(1, Math.ceil(rows.length / Math.max(1, Math.floor(W / 52))));
  rows.forEach((r, i) => {
    if (i % every !== 0 && i !== rows.length - 1) return;
    if (i !== rows.length - 1 && rows.length - 1 - i < every * 0.7) return; // would bump the last label
    ctx.textAlign = i === 0 ? 'left' : i === rows.length - 1 ? 'right' : 'center';
    ctx.fillText(r.label, X(i) + (i === 0 ? -4 : i === rows.length - 1 ? 4 : 0), pad.t + H + 6);
  });

  const hits = [];
  for (const s of series) {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2;
    ctx.setLineDash(s.dash || []);
    ctx.beginPath();
    let started = false;
    rows.forEach((r, i) => {
      const v = r.values[s.key];
      if (v == null) { started = false; return; }
      const x = X(i), y = Y(conv(v));
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    rows.forEach((r, i) => {
      const v = r.values[s.key];
      if (v == null) return;
      const x = X(i), y = Y(conv(v));
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = PARCH;
      ctx.stroke();
      hits.push({ x, y, row: i, key: s.key });
    });
  }
  return { hits, X, pad, W, H };
}

function flag(ctx, x, top, bottom) {
  ctx.save();
  ctx.strokeStyle = 'rgba(140,100,30,0.75)';
  ctx.setLineDash([2, 3]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, top); ctx.lineTo(x, bottom);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = '#6d5320';
  ctx.beginPath();
  ctx.moveTo(x, top - 6); ctx.lineTo(x + 10, top - 2); ctx.lineTo(x, top + 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function niceTick(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}
