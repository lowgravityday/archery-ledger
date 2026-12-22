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

// ---------- Progress over time ----------
// Every arrow is scaled to one reference distance (the same angle of error
// at 20 yd as at 40 yd counts the same), so ends shot at different
// distances can be compared. Precision = group size (average distance of
// arrows from their own group center). Accuracy = how far that center
// sits from the bullseye.

// Sessions in, one row per session out. Each session: { t, id, pts } where
// pts are offsets with nx/ny (scaled to the reference distance), late
// (true for arrows in the second half of the session's ends) and inSpot.
export function progressRows(sessions, minArrows = 3) {
  const rows = [];
  for (const s of sessions) {
    const kept = s.pts.filter((p) => !p.flyer);
    if (kept.length < minArrows) continue;
    const mx = kept.reduce((a, p) => a + p.nx, 0) / kept.length;
    const my = kept.reduce((a, p) => a + p.ny, 0) / kept.length;
    const radii = kept.map((p) => Math.hypot(p.nx - mx, p.ny - my));
    const early = kept.filter((p) => !p.late), late = kept.filter((p) => p.late);
    const spreadOf = (ps) => {
      if (ps.length < 2) return null;
      const cx = ps.reduce((a, p) => a + p.nx, 0) / ps.length, cy = ps.reduce((a, p) => a + p.ny, 0) / ps.length;
      return ps.reduce((a, p) => a + Math.hypot(p.nx - cx, p.ny - cy), 0) / ps.length;
    };
    rows.push({
      t: s.t, id: s.id, n: kept.length, total: s.pts.length,
      prec: radii.reduce((a, r) => a + r, 0) / radii.length,
      acc: Math.hypot(mx, my), bx: mx, by: my, radii,
      inSpot: kept.filter((p) => p.inSpot).length / kept.length,
      flyers: s.pts.length - kept.length,
      earlySpread: spreadOf(early), lateSpread: spreadOf(late),
    });
  }
  return rows.sort((a, b) => a.t - b.t);
}

// Average of the last k values at each point (fewer at the start).
export function rolling(vals, k = 5) {
  return vals.map((_, i) => {
    const w = vals.slice(Math.max(0, i - k + 1), i + 1).filter((v) => v != null);
    return w.length ? w.reduce((a, v) => a + v, 0) / w.length : null;
  });
}

// Two-sided Mann–Whitney U test (normal approximation, tie-corrected).
// Is one set of values generally smaller or larger than the other?
export function mannWhitney(a, b) {
  const all = [...a.map((v) => [v, 0]), ...b.map((v) => [v, 1])].sort((x, y) => x[0] - y[0]);
  const ranks = new Array(all.length);
  let tie = 0;
  for (let i = 0; i < all.length;) {
    let j = i;
    while (j + 1 < all.length && all[j + 1][0] === all[i][0]) j++;
    const r = (i + j) / 2 + 1, t = j - i + 1;
    tie += t * t * t - t;
    for (let k = i; k <= j; k++) ranks[k] = r;
    i = j + 1;
  }
  const n1 = a.length, n2 = b.length, N = n1 + n2;
  const r1 = all.reduce((s, x, i) => s + (x[1] === 0 ? ranks[i] : 0), 0);
  const u = r1 - (n1 * (n1 + 1)) / 2;
  const mu = (n1 * n2) / 2;
  const sd = Math.sqrt((n1 * n2 / 12) * (N + 1 - tie / (N * (N - 1))));
  if (!sd) return { z: 0, p: 1 };
  const z = (u - mu) / sd;
  return { z, p: 2 * (1 - normCdf(Math.abs(z))) };
}
function normCdf(x) {
  // Abramowitz & Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * x / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return 0.5 * (1 + y);
}

// Recent sessions against the same number just before them.
// verdict: 'early' (not enough yet), 'better', 'worse' or 'steady'.
export function compareWindows(rows, { maxWindow = 10, minSessions = 3, minArrows = 20 } = {}) {
  const k = Math.min(maxWindow, Math.floor(rows.length / 2));
  const res = { k, verdict: 'early', recent: null, earlier: null, change: null, p: null };
  if (k < minSessions) return res;
  const recent = rows.slice(-k), earlier = rows.slice(-2 * k, -k);
  const pool = (rs) => rs.flatMap((r) => r.radii);
  const a = pool(recent), b = pool(earlier);
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  res.recent = mean(a);
  res.earlier = mean(b);
  res.change = (res.recent - res.earlier) / res.earlier;
  if (a.length < minArrows || b.length < minArrows) return res;
  res.p = mannWhitney(a, b).p;
  res.verdict = res.p < 0.05 ? (res.recent < res.earlier ? 'better' : 'worse') : 'steady';
  return res;
}

// ---------- Sight advice ----------
// "Follow the arrow": move a pin toward where the arrows land. A miss of
// m inches at D yards needs the pin moved m × R / D at the sight, where R
// is the distance from your eye to the pin (similar triangles).
// byPin: { [yards]: [{ dx, dy }] } in inches at the target, flyers left out.
const mean = (v) => v.reduce((a, x) => a + x, 0) / v.length;
const sem = (v) => {
  if (v.length < 2) return Infinity;
  const m = mean(v);
  return Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1) / v.length);
};
export const toSightMm = (inches, yards, radius) => (inches * radius) / (yards * 36) * 25.4;

export function sightAdvice(byPin, { radius = 32, mmClick = null, minArrows = 6 } = {}) {
  const clicks = (mm) => (mmClick > 0 ? Math.round(mm / mmClick) : null);
  const pins = Object.keys(byPin).map(Number).sort((a, b) => a - b).map((d) => {
    const pts = byPin[d] || [];
    const row = { d, n: pts.length, status: 'none', dx: null, dy: null, move: null };
    if (!pts.length) return row;
    row.dy = mean(pts.map((p) => p.dy));
    row.dx = mean(pts.map((p) => p.dx));
    if (pts.length < minArrows) { row.status = 'few'; return row; }
    // Only call it a real miss when it's clear of the noise and worth a move.
    const thr = Math.max(2 * sem(pts.map((p) => p.dy)), 0.25 * (d / 20));
    if (Math.abs(row.dy) < thr) { row.status = 'on'; return row; }
    const mm = toSightMm(Math.abs(row.dy), d, radius);
    row.status = 'move';
    row.move = { dir: row.dy < 0 ? 'down' : 'up', mm, clicks: clicks(mm) };
    return row;
  });
  // Windage moves the whole sight, so pool every pin as an angle.
  const ang = Object.keys(byPin).flatMap((d) => (byPin[d] || []).map((p) => p.dx / (d * 36)));
  const windage = { n: ang.length, status: 'none', at20: null, move: null };
  if (ang.length) {
    const a = mean(ang);
    windage.at20 = a * 20 * 36;
    if (ang.length < minArrows) windage.status = 'few';
    else if (Math.abs(a) < Math.max(2 * sem(ang), 0.25 / (20 * 36))) windage.status = 'on';
    else {
      const mm = Math.abs(a) * radius * 25.4;
      windage.status = 'move';
      windage.move = { dir: a > 0 ? 'right' : 'left', mm, clicks: clicks(mm) };
    }
  }
  return { pins, windage };
}

// ---------- Arrow by arrow ----------
// groups: one array of offsets per group, in the order the arrows were shot.
// For arrow k (1..maxK): where the k-th arrow lands, and how big the group
// is after k arrows. Flyers keep their place in the order but are left out
// of the numbers.
export function arrowOrder(groups, maxK = 6) {
  const rows = [];
  for (let k = 1; k <= maxK; k++) {
    const kth = groups.filter((g) => g.length >= k && !g[k - 1].flyer).map((g) => g[k - 1]);
    const sofar = groups.filter((g) => g.length >= k).map((g) => g.slice(0, k).filter((p) => !p.flyer)).filter((g) => g.length >= 2);
    if (!kth.length && !sofar.length) continue;
    const m = kth.length ? summarize(kth) : null;
    rows.push({
      k, n: kth.length, pts: kth,
      avgMiss: m?.avgMiss ?? null, bias: m?.bias ?? null,
      spread: sofar.length ? sofar.reduce((a, g) => a + summarize(g).spread, 0) / sofar.length : null,
    });
  }
  // First arrow against the rest: the cold shot is the one a hunter gets.
  const first = rows.find((r) => r.k === 1);
  const rest = groups.flatMap((g) => g.slice(1, maxK).filter((p) => !p.flyer));
  const cold = first && first.n >= 5 && rest.length >= 10 ? { first: first.avgMiss, rest: summarize(rest).avgMiss } : null;
  return { rows, cold };
}
