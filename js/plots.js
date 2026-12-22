// Drawing: arrow marks, shot patterns, heat maps and the trend charts.
// Colors and fonts come from the current theme (see THEMES).

import { drawFace, CM } from './targets.js';

export const THEMES = {
  glass: {
    bg: '#ffffff', ink: '#0b0d12', inkSoft: '#6b7280',
    rule: 'rgba(15, 23, 42, 0.08)', ruleStrong: 'rgba(15, 23, 42, 0.32)',
    accent: '#0a6cff', accentEdge: '#0647b3', flagLine: 'rgba(10,108,255,0.55)',
    flyer: '#dc2626', flyerFill: '#ffffff', markRing: '#fff', glow: 'rgba(10, 108, 255, 0.22)',
    pin: '#0a6cff', guide: 'rgba(10,108,255,.75)',
    labelFont: 'Inter, -apple-system, sans-serif', axisFont: 'Inter, -apple-system, sans-serif',
    spots: { TL: '#d97706', TR: '#2563eb', BR: '#7c3aed', BL: '#db2777', C: '#059669', T: '#d97706', M: '#059669', B: '#7c3aed' },
    series: { miss: '#0a6cff', spread: '#7c3aed', lr: '#0a6cff', hl: '#f97316' },
    // One hue (blue), pale and see-through to deep.
    heat: [
      [0.0, [120, 170, 255, 0]], [0.12, [120, 170, 255, 80]], [0.35, [60, 130, 250, 150]],
      [0.65, [20, 90, 230, 205]], [1.0, [8, 40, 140, 240]],
    ],
    reticle: false, wire: null, solid: true, biasInk: '#f97316',
  },
  sherwood: {
    bg: '#efe3c4', ink: '#2a1d12', inkSoft: '#6b5a43',
    rule: 'rgba(74, 52, 28, 0.28)', ruleStrong: 'rgba(74,52,28,0.55)',
    accent: '#c9a24a', accentEdge: '#6d5320', flagLine: 'rgba(140,100,30,0.75)',
    flyer: '#8e2a22', flyerFill: '#f4ead2', markRing: '#fff', glow: 'rgba(240, 205, 110, 0.45)',
    pin: '#f0cf72', guide: 'rgba(255,240,200,.6)',
    labelFont: 'Cinzel, Georgia, serif', axisFont: '"EB Garamond", Georgia, serif',
    spots: { TL: '#b07a1e', TR: '#2c6a8a', BR: '#7d3c86', BL: '#b5512a', C: '#2f6f3a', T: '#b07a1e', M: '#2f6f3a', B: '#7d3c86' },
    series: { miss: '#6b3f16', spread: '#2f6f3a', lr: '#2c6a8a', hl: '#b5512a' },
    heat: [
      [0.0, [244, 214, 190, 0]], [0.12, [236, 180, 150, 90]], [0.35, [214, 120, 88, 170]],
      [0.65, [170, 62, 44, 215]], [1.0, [104, 22, 18, 240]],
    ],
    reticle: false, wire: null,
  },
  nightops: {
    bg: '#081014', ink: '#d6f5f0', inkSoft: '#6f9a96',
    rule: 'rgba(62, 230, 208, 0.16)', ruleStrong: 'rgba(62, 230, 208, 0.5)',
    accent: '#3ee6d0', accentEdge: '#0b3b36', flagLine: 'rgba(255,176,32,0.8)',
    flyer: '#ff4d3a', flyerFill: '#1a0a08', markRing: '#061014', glow: 'rgba(62, 230, 208, 0.35)',
    pin: '#3ee6d0', guide: 'rgba(62,230,208,.7)',
    labelFont: '"JetBrains Mono", Menlo, monospace', axisFont: '"JetBrains Mono", Menlo, monospace',
    spots: { TL: '#ffb020', TR: '#4aa8ff', BR: '#c58bff', BL: '#ff7a45', C: '#3ee6a0', T: '#ffb020', M: '#3ee6a0', B: '#c58bff' },
    series: { miss: '#3ee6d0', spread: '#ffb020', lr: '#4aa8ff', hl: '#ff7a45' },
    // One hue (cyan), dark and see-through to bright.
    heat: [
      [0.0, [20, 80, 80, 0]], [0.12, [24, 120, 116, 90]], [0.35, [36, 190, 176, 165]],
      [0.65, [90, 236, 220, 215]], [1.0, [220, 255, 250, 245]],
    ],
    reticle: true,
    wire: { bg: '#081014', line: 'rgba(62,230,208,0.55)', faint: 'rgba(62,230,208,0.18)', paper: 'rgba(62,230,208,0.35)' },
  },
  treestand: {
    bg: '#262b1b', ink: '#ece5cf', inkSoft: '#a9a283',
    rule: 'rgba(236, 229, 207, 0.14)', ruleStrong: 'rgba(236, 229, 207, 0.45)',
    accent: '#ff6a13', accentEdge: '#7a2e00', flagLine: 'rgba(255,106,19,0.85)',
    flyer: '#ff3b30', flyerFill: '#1b1d12', markRing: '#11130b', glow: 'rgba(255, 106, 19, 0.4)',
    pin: '#ff6a13', guide: 'rgba(255,106,19,.75)',
    labelFont: '"Saira Condensed", "Arial Narrow", sans-serif', axisFont: '"Saira Condensed", "Arial Narrow", sans-serif',
    spots: { TL: '#ffc93d', TR: '#62b6ff', BR: '#d394ff', BL: '#ff9a52', C: '#a6e35f', T: '#ffc93d', M: '#a6e35f', B: '#d394ff' },
    series: { miss: '#ff6a13', spread: '#e8dfc0', lr: '#62b6ff', hl: '#ffc93d' },
    // One hue (blaze orange), dark and see-through to bright.
    heat: [
      [0.0, [90, 40, 10, 0]], [0.12, [140, 60, 14, 90]], [0.35, [220, 96, 20, 170]],
      [0.65, [255, 140, 50, 220]], [1.0, [255, 226, 170, 245]],
    ],
    reticle: true, wire: null, biasInk: '#f4efdc',
  },
};

export let T = THEMES.sherwood;
export function setChartTheme(name) { T = THEMES[name] || THEMES.sherwood; }

// Each spot keeps one color everywhere (fixed order, never re-dealt).
export const spotColor = (key) => T.spots[key] || '#888';
// Arrows are numbered, not colored by spot: one color for all of them.
export const arrowColor = () => T.arrow || T.spots.C;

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
    ctx.fillStyle = T.glow;
    ctx.fill();
  }
  // Exact point the mark stands for.
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.globalAlpha = suggested ? 0.75 : 1;
  ctx.fillStyle = flyer ? T.flyerFill : color;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = (flyer ? 3 : 2) / s;
  ctx.strokeStyle = flyer ? T.flyer : T.markRing;
  if (suggested) ctx.setLineDash([4 / s, 3 / s]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (label != null) {
    ctx.fillStyle = flyer ? T.flyer : T.markRing === '#fff' ? '#fff' : '#061014';
    ctx.font = `700 ${12 / s}px ${T.labelFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(label), x, y + 0.5 / s);
  }
  ctx.beginPath();
  ctx.arc(x, y, 1.2 / s, 0, Math.PI * 2);
  ctx.fillStyle = flyer ? T.flyer : 'rgba(0,0,0,0.85)';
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
  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = T.rule;
  ctx.fillStyle = T.inkSoft;
  ctx.lineWidth = 1;
  ctx.font = `${T.reticle ? 10 : 11}px ${T.axisFont}`;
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
  if (T.reticle) reticleTicks(ctx, c, k, R, mode, units, size);
  if (mini) return { c, k };
  ctx.fillStyle = T.inkSoft;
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
  ctx.strokeStyle = strong ? T.ruleStrong : T.rule;
  ctx.setLineDash(strong || T.reticle || T.solid ? [] : [3, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
}

// Scope-style tick marks along the cross hairs, one per ring step.
function reticleTicks(ctx, c, k, R, mode, units, size) {
  const step = mode === 'rel' ? 0.25 : niceStep(R, units) / 2;
  ctx.save();
  ctx.strokeStyle = T.ruleStrong;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let d = step, i = 1; d * k < size / 2 - 6; d += step, i++) {
    const t = i % 2 ? 2.5 : 5;
    for (const sgn of [-1, 1]) {
      const p = c + sgn * d * k;
      ctx.moveTo(p, c - t); ctx.lineTo(p, c + t);
      ctx.moveTo(c - t, p); ctx.lineTo(c + t, p);
    }
  }
  ctx.stroke();
  // Corner brackets.
  const b = 12, m = 3;
  ctx.strokeStyle = T.accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const [x, y, dx, dy] of [[m, m, 1, 1], [size - m, m, -1, 1], [m, size - m, 1, -1], [size - m, size - m, -1, -1]]) {
    ctx.moveTo(x + dx * b, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * b);
  }
  ctx.stroke();
  ctx.restore();
}

function biasMark(ctx, c, k, bias, R, mode, r) {
  if (!bias) return;
  const f = mode === 'rel' ? 1 / r : 1;
  const x = c + bias.dx * f * k, y = c - bias.dy * f * k;
  const ink = T.biasInk || (T.reticle ? T.accent : T.ink);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(c, c); ctx.lineTo(x, y);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = T.reticle ? T.bg : '#fff';
  cross(ctx, x, y, 8);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = ink;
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
    drawMark(ctx, x, y, 1, { color: arrowColor(), flyer: p.flyer, size: 5.5 });
  }
  biasMark(ctx, c, k, bias, R, mode, pts[0]?.r || 1);
  return { R };
}

// Heat map, two ways:
//  'dots'  every hit as its own small dot (slightly see-through, so piles darken);
//  'cloud' a smoothed density, light blue where arrows are sparse through to
//          deep crimson where they pile up.
const CLOUD = [
  [0.0, [150, 200, 255, 0]], [0.08, [150, 200, 255, 95]], [0.3, [80, 145, 235, 165]],
  [0.52, [135, 85, 200, 195]], [0.76, [205, 40, 60, 220]], [1.0, [118, 0, 22, 245]],
];
function cloudAt(t) {
  for (let i = 1; i < CLOUD.length; i++) {
    if (t <= CLOUD[i][0]) {
      const [t0, a] = CLOUD[i - 1], [t1, b] = CLOUD[i];
      const f = (t - t0) / (t1 - t0);
      return a.map((v, j) => Math.round(v + (b[j] - v) * f));
    }
  }
  return CLOUD[CLOUD.length - 1][1];
}
export function cloudCss() {
  const stops = CLOUD.slice(1).map(([t, [r, g, b, a]]) => `rgba(${r},${g},${b},${(a / 255).toFixed(2)}) ${Math.round(t * 100)}%`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

export function drawHeat(canvas, pts, { size = 320, units = 'in', mode = 'abs', bias = null, style = 'dots' } = {}) {
  const ctx = sizeCanvas(canvas, size, size);
  const R = extentOf(pts, mode);
  const { c, k } = frame(ctx, size, R, { units, mode });
  if (!pts.length) return { R };
  const at = (p) => { const f = mode === 'rel' ? 1 / p.r : 1; return [c + p.dx * f * k, c - p.dy * f * k]; };

  if (style === 'cloud') {
    const G = 120, cell = size / G;
    const grid = new Float32Array(G * G);
    const sigma = Math.max(size * 0.035, size * 0.11 * Math.pow(pts.length, -0.2));
    const s2 = 2 * sigma * sigma, reach = Math.ceil((sigma * 3) / cell);
    for (const p of pts) {
      const [x, y] = at(p);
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
      const [r, g, b, a] = cloudAt(grid[i] / max);
      img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = a;
    }
    const tmp = document.createElement('canvas');
    tmp.width = G; tmp.height = G;
    tmp.getContext('2d').putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tmp, 0, 0, size, size);
    // Cross hairs back on top of the color.
    ctx.strokeStyle = T.reticle ? T.ruleStrong : 'rgba(42,29,18,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(c, 8); ctx.lineTo(c, size - 8);
    ctx.moveTo(8, c); ctx.lineTo(size - 8, c);
    ctx.stroke();
    // Flyers (when shown) as rings on top, so they aren't lost in the cloud.
    for (const p of pts) {
      if (!p.flyer) continue;
      const [x, y] = at(p);
      ctx.beginPath(); ctx.arc(x, y, Math.max(2, size * 0.0085), 0, Math.PI * 2);
      ctx.lineWidth = 1.4; ctx.strokeStyle = T.flyer; ctx.stroke();
    }
  } else {
    const [r, g, b] = T.heat[T.heat.length - 2][1];
    const rad = Math.max(2, size * 0.0085);
    for (const p of pts) {
      const [x, y] = at(p);
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      if (p.flyer) { ctx.lineWidth = 1.4; ctx.strokeStyle = T.flyer; ctx.stroke(); }
      else { ctx.fillStyle = `rgba(${r},${g},${b},0.6)`; ctx.fill(); }
    }
  }
  biasMark(ctx, c, k, bias, R, mode, pts[0]?.r || 1);
  return { R };
}

export function dotCss() {
  const [r, g, b] = T.heat[T.heat.length - 2][1];
  return `rgb(${r},${g},${b})`;
}

// ---------- The face with arrows where they landed ----------

export function drawFaceArrows(canvas, face, arrows, { width = 300, labels = true, size = 6 } = {}) {
  const ppi = width / face.width;
  const height = Math.round(face.height * ppi);
  const ctx = sizeCanvas(canvas, width, height);
  drawFace(ctx, face, ppi, T.wire ? { wire: T.wire } : {});
  arrows.forEach((a, i) => {
    drawMark(ctx, a.x * ppi, a.y * ppi, 1, {
      color: arrowColor(), flyer: a.flyer, label: labels ? (a.n ?? i + 1) : null, size,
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
  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, width, height);
  const conv = (v) => (units === 'cm' ? v * CM : v);
  const vals = rows.flatMap((r) => series.map((s) => r.values[s.key]).filter((v) => v != null)).map(conv);
  let lo = zero ? Math.min(0, ...vals) : 0, hi = Math.max(0.5, ...vals);
  if (zero) { const m = Math.max(Math.abs(lo), Math.abs(hi), 0.5); lo = -m; hi = m; }
  const step = niceTick((hi - lo) / 4);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const X = (i) => pad.l + (rows.length <= 1 ? W / 2 : (i / (rows.length - 1)) * W);
  const Y = (v) => pad.t + H - ((v - lo) / (hi - lo)) * H;

  ctx.font = `${T.reticle ? 10 : 11}px ${T.axisFont}`;
  ctx.fillStyle = T.inkSoft;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let v = lo; v <= hi + 1e-9; v += step) {
    ctx.strokeStyle = Math.abs(v) < 1e-9 && zero ? T.ruleStrong : T.rule;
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
  ctx.fillStyle = T.inkSoft;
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
    ctx.lineWidth = s.lineWidth || 2;
    ctx.setLineDash(s.dash || []);
    ctx.beginPath();
    let started = false;
    rows.forEach((r, i) => {
      const v = r.values[s.key];
      if (v == null) { started = false; return; }
      const x = X(i), y = Y(conv(v));
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    });
    if (s.line !== false) ctx.stroke();
    ctx.setLineDash([]);
    rows.forEach((r, i) => {
      const v = r.values[s.key];
      if (v == null) return;
      const x = X(i), y = Y(conv(v));
      hits.push({ x, y, row: i, key: s.key });
      if (s.dots === false) return;
      ctx.beginPath();
      ctx.arc(x, y, s.dotSize || 4, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = T.bg;
      ctx.stroke();
    });
  }
  return { hits, X, pad, W, H };
}

function flag(ctx, x, top, bottom) {
  ctx.save();
  ctx.strokeStyle = T.flagLine;
  ctx.setLineDash([2, 3]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, top); ctx.lineTo(x, bottom);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = T.reticle ? '#ffb020' : T.accent;
  ctx.strokeStyle = T.reticle ? '#5a3c00' : T.accentEdge;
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
