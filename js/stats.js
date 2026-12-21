// How far arrows land from what they were aimed at, and the shape of a group.
// Offsets are in inches with x to the right and y up.

import { CM } from './targets.js';

export function offsetOf(face, arrow) {
  const s = face.spots.find((sp) => sp.key === arrow.spot) || face.spots[0];
  const dx = arrow.x - s.x, dy = s.y - arrow.y;
  return { dx, dy, d: Math.hypot(dx, dy), r: s.r, spot: s.key, group: s.group, flyer: !!arrow.flyer };
}

export function offsets(face, arrows) {
  return arrows.map((a) => offsetOf(face, a));
}

// pts: offsets. Flyers are left out of the group numbers.
export function summarize(pts) {
  const kept = pts.filter((p) => !p.flyer);
  const n = kept.length;
  const res = { n, flyers: pts.length - n, total: pts.length, avgMiss: null, bias: null, spread: null };
  if (!n) return res;
  const mx = kept.reduce((a, p) => a + p.dx, 0) / n;
  const my = kept.reduce((a, p) => a + p.dy, 0) / n;
  res.avgMiss = kept.reduce((a, p) => a + p.d, 0) / n;
  res.bias = { dx: mx, dy: my, d: Math.hypot(mx, my) };
  res.spread = kept.reduce((a, p) => a + Math.hypot(p.dx - mx, p.dy - my), 0) / n;
  return res;
}

export function clock(dx, dy) {
  let deg = (Math.atan2(dx, dy) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  const h = Math.round(deg / 30) % 12;
  return `${h === 0 ? 12 : h} o’clock`;
}

export function direction(dx, dy, small = 0.15) {
  const d = Math.hypot(dx, dy);
  if (d < small) return 'dead center';
  const v = Math.abs(dy) > d * 0.38 ? (dy > 0 ? 'high' : 'low') : '';
  const h = Math.abs(dx) > d * 0.38 ? (dx > 0 ? 'right' : 'left') : '';
  return [v, h].filter(Boolean).join('-');
}

export function fmtLen(inches, units = 'in', digits = 1) {
  if (inches == null || Number.isNaN(inches)) return '–';
  return units === 'cm' ? `${(inches * CM).toFixed(digits)} cm` : `${inches.toFixed(digits)} in`;
}

// "1.2 in low-left (7 o'clock)"
export function fmtBias(bias, units) {
  if (!bias) return '–';
  const dir = direction(bias.dx, bias.dy);
  if (dir === 'dead center') return 'centered';
  return `${fmtLen(bias.d, units)} ${dir}`;
}

export function fmtArrow(off, units) {
  if (off.d < 0.1) return 'dead center';
  return `${fmtLen(off.d, units)} at ${clock(off.dx, off.dy)}`;
}
