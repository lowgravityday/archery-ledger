// Auto-suggest: finds likely arrows in the flattened photo of the paper.
//
// 1. Each printed spot is found precisely: its rings are circles, so the
//    center (and size) that makes every ring the most even color all the
//    way round is where the spot really is. This soaks up small errors in
//    where the pins were put.
// 2. Inside a spot, the "expected" color at each distance from its center is
//    the median color of that ring (arrows cover only a small slice of it).
//    On bare paper it's the average of the paper around it.
// 3. Arrows, nocks and holes are small patches that differ from what's
//    expected. Near a ring edge a pixel may match either ring's color, since
//    being a hair off there changes the color a lot.
//
// It's a suggestion: the archer checks every mark before saving.

const WORK_PPI = 22;

function prepare(flat, flatPpi) {
  const k = Math.min(1, WORK_PPI / flatPpi);
  const ppi = flatPpi * k;
  const w = Math.max(8, Math.round(flat.width * k));
  const h = Math.max(8, Math.round(flat.height * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.drawImage(flat, 0, 0, w, h);
  return { ...channels(cx.getImageData(0, 0, w, h).data, w, h), ppi };
}

export function channels(px, w, h) {
  const N = w * h;
  const L = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
    L[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    A[i] = (r - g) * 0.7;
    B[i] = ((r + g) / 2 - b) * 0.7;
  }
  return { L, A, B, w, h };
}

// How uneven the rings are if the spot sits at (x, y) with radius r (pixels).
function unevenness(img, x, y, r, binW, stride = 1) {
  const { L, A, B, w, h } = img;
  const nb = Math.ceil(r / binW) + 1;
  const n = new Float64Array(nb), s = new Float64Array(nb * 3), q = new Float64Array(nb * 3);
  const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(w - 1, Math.ceil(x + r));
  const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(h - 1, Math.ceil(y + r));
  const r2 = r * r;
  for (let yy = y0; yy <= y1; yy += stride) {
    const dy = yy + 0.5 - y;
    for (let xx = x0 + ((yy >> 1) % stride); xx <= x1; xx += stride) {
      const dx = xx + 0.5 - x;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      const b = (Math.sqrt(d2) / binW) | 0;
      const i = yy * w + xx;
      n[b]++;
      const l = L[i], a = A[i], c = B[i];
      s[b * 3] += l; s[b * 3 + 1] += a; s[b * 3 + 2] += c;
      q[b * 3] += l * l; q[b * 3 + 1] += a * a; q[b * 3 + 2] += c * c;
    }
  }
  let tot = 0, cnt = 0;
  for (let b = 0; b < nb; b++) {
    if (!n[b]) continue;
    cnt += n[b];
    for (let k = 0; k < 3; k++) tot += q[b * 3 + k] - (s[b * 3 + k] * s[b * 3 + k]) / n[b];
  }
  return cnt ? tot / cnt : Infinity;
}

// Finds where each spot really is in the flattened picture. Returns, per
// spot, its corrected center and radius in inches, and how sure we are.
export function locateSpots(flat, flatPpi, face, img = null, { reach = null } = {}) {
  img ||= prepare(flat, flatPpi);
  const ppi = img.ppi;
  const binW = Math.max(1, 0.05 * ppi);
  return face.spots.map((sp) => {
    const r0 = sp.r * ppi * 0.97;
    let best = { x: sp.x * ppi, y: sp.y * ppi, k: 1 };
    const base = unevenness(img, best.x, best.y, r0, binW);
    let bestV = base;
    const search = (cx, cy, far, step, scales, stride) => {
      let b = null, bv = stride > 1 ? Infinity : bestV;
      for (const k of scales) {
        for (let dy = -far; dy <= far + 1e-9; dy += step) {
          for (let dx = -far; dx <= far + 1e-9; dx += step) {
            const v = unevenness(img, cx + dx * ppi, cy + dy * ppi, r0 * k, binW, stride);
            if (v < bv) { bv = v; b = { x: cx + dx * ppi, y: cy + dy * ppi, k }; }
          }
        }
      }
      if (b) {
        // Coarse passes only sample; confirm against the full count.
        const full = stride > 1 ? unevenness(img, b.x, b.y, r0 * b.k, binW) : bv;
        if (full < bestV) { bestV = full; best = b; }
      }
    };
    const far = reach ?? Math.min(1.6, sp.r * 0.5);
    search(best.x, best.y, far, 0.15, [0.94, 1, 1.06], 2);
    search(best.x, best.y, 0.15, 0.05, [best.k * 0.98, best.k, best.k * 1.02], 1);
    search(best.x, best.y, 0.04, 0.02, [best.k], 1);
    return {
      key: sp.key,
      x: best.x / ppi, y: best.y / ppi, r: (sp.r * best.k),
      shift: Math.hypot(best.x / ppi - sp.x, best.y / ppi - sp.y),
      gain: base > 0 ? 1 - bestV / base : 0,
    };
  });
}

export function suggestArrows(flat, flatPpi, face, count, { avoid = [], minScore = 2.5, minPeak = 55 } = {}) {
  const img = prepare(flat, flatPpi);
  const found = locateSpots(flat, flatPpi, face, img);
  const spots = face.spots.map((s, i) => (found[i].gain > 0.05 ? { ...s, x: found[i].x, y: found[i].y, r: found[i].r } : s));
  return findBlobs(img, spots, count, avoid, { minScore, minPeak });
}

export function findBlobs(img, faceSpots, count, avoid = [], { minScore = 2.5, minPeak = 55 } = {}) {
  const { L: Lc, A: Ac, B: Bc, w, h, ppi } = img;
  const N = w * h;

  // Which spot (if any) each pixel belongs to, and its radius bin.
  const binW = Math.max(1, 0.04 * ppi);
  const spotOf = new Int16Array(N).fill(-1);
  const binOf = new Int32Array(N);
  const dist = new Float32Array(N);
  const spots = faceSpots.map((s) => ({ x: s.x * ppi, y: s.y * ppi, r: s.r * ppi, R: s.r * ppi * 1.06 }));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      for (let s = 0; s < spots.length; s++) {
        const d = Math.hypot(x + 0.5 - spots[s].x, y + 0.5 - spots[s].y);
        if (d <= spots[s].R) { spotOf[i] = s; binOf[i] = Math.floor(d / binW); dist[i] = d; break; }
      }
    }
  }

  // Expected color inside spots: the median color at each distance from
  // the center (a profile of the rings, one entry per thin band).
  const expL = new Float32Array(N), expA = new Float32Array(N), expB = new Float32Array(N);
  const groups = spots.map(() => []);
  for (let i = 0; i < N; i++) {
    const s = spotOf[i];
    if (s < 0) continue;
    (groups[s][binOf[i]] ||= []).push(i);
  }
  const profiles = groups.map((bins) =>
    Array.from(bins, (idx) => idx && [median(idx.map((i) => Lc[i])), median(idx.map((i) => Ac[i])), median(idx.map((i) => Bc[i]))]));

  // Expected color on bare paper: average of nearby paper pixels only
  // (worked out everywhere, since the band just outside a spot needs it too).
  const R = Math.max(2, Math.round(0.7 * ppi));
  const out = (i) => (spotOf[i] < 0 ? 1 : 0);
  const sumM = integral(w, h, out);
  const sumL = integral(w, h, (i) => out(i) * Lc[i]);
  const sumA = integral(w, h, (i) => out(i) * Ac[i]);
  const sumB = integral(w, h, (i) => out(i) * Bc[i]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const m = boxSum(sumM, w, h, x, y, R) || 1;
      expL[i] = boxSum(sumL, w, h, x, y, R) / m;
      expA[i] = boxSum(sumA, w, h, x, y, R) / m;
      expB[i] = boxSum(sumB, w, h, x, y, R) / m;
    }
  }

  // How unexpected each pixel is. Inside a spot, a pixel is only unexpected
  // if it matches none of the ring colors within a hair of its distance,
  // so a ring edge that's slightly off doesn't light up, but a green nock
  // on a black/white edge still does.
  const edge = 0.45 * ppi, reach = Math.max(1, Math.round((0.09 * ppi) / binW));
  const an = new Float32Array(N);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x < edge || y < edge || x > w - edge || y > h - edge) continue;
      const s = spotOf[i];
      let v;
      if (s >= 0) {
        const prof = profiles[s], b = binOf[i];
        v = Infinity;
        for (let o = -reach; o <= reach; o++) {
          const p = prof[b + o];
          if (!p) continue;
          const dL = Lc[i] - p[0], dA = Ac[i] - p[1], dB = Bc[i] - p[2];
          v = Math.min(v, Math.sqrt(dL * dL + dA * dA + dB * dB));
        }
        // Beyond the rim the band mixes in the paper's color too.
        if (dist[i] > spots[s].r * 0.97) {
          const dL = Lc[i] - expL[i], dA = Ac[i] - expA[i], dB = Bc[i] - expB[i];
          v = Math.min(v, Math.sqrt(dL * dL + dA * dA + dB * dB) || Infinity);
        }
      } else {
        const dL = Lc[i] - expL[i], dA = Ac[i] - expA[i], dB = Bc[i] - expB[i];
        v = Math.sqrt(dL * dL + dA * dA + dB * dB);
      }
      an[i] = Number.isFinite(v) ? v : 0;
    }
  }

  // Threshold well above the typical level of difference.
  const sample = [];
  for (let i = 0; i < N; i += 3) sample.push(an[i]);
  const med = median(sample);
  const mad = median(sample.map((v) => Math.abs(v - med))) * 1.4826;
  const T = Math.max(med + 6 * mad, 28);

  // Connected patches above the threshold.
  const seen = new Uint8Array(N);
  const blobs = [];
  const stack = [];
  for (let i0 = 0; i0 < N; i0++) {
    if (seen[i0] || an[i0] < T) continue;
    let n = 0, sx = 0, sy = 0, sw = 0, peak = 0, minx = w, maxx = 0, miny = h, maxy = 0;
    stack.push(i0); seen[i0] = 1;
    while (stack.length) {
      const i = stack.pop();
      const x = i % w, y = (i - x) / w;
      const v = an[i];
      n++; sw += v; sx += v * x; sy += v * y;
      if (v > peak) peak = v;
      if (x < minx) minx = x; if (x > maxx) maxx = x;
      if (y < miny) miny = y; if (y > maxy) maxy = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (!seen[j] && an[j] >= T * 0.6) { seen[j] = 1; stack.push(j); }
        }
      }
    }
    const area = n / (ppi * ppi);
    const bw = (maxx - minx + 1) / ppi, bh = (maxy - miny + 1) / ppi;
    const long = Math.max(bw, bh);
    const fill = n / ((maxx - minx + 1) * (maxy - miny + 1));
    if (area < 0.015 || area > 4 || long > 3) continue;
    if (long > 0.8 && fill < 0.22) continue; // a stray arc of ring line
    // Strength in color-difference x square inches, the same at any resolution.
    const score = sw / (ppi * ppi);
    if (score < minScore || peak < minPeak) continue;
    blobs.push({ x: (sx / sw + 0.5) / ppi, y: (sy / sw + 0.5) / ppi, score, area, peak });
  }

  // Old holes from earlier ends count for less.
  for (const b of blobs) {
    if (avoid.some((a) => Math.hypot(a.x - b.x, a.y - b.y) < 0.3)) b.score *= 0.3;
  }

  blobs.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const b of blobs) {
    if (picked.length >= count) break;
    if (picked.length && b.score < picked[0].score * 0.12) break;
    if (picked.some((p) => Math.hypot(p.x - b.x, p.y - b.y) < 0.6)) continue;
    picked.push(b);
  }
  return picked;
}

function median(arr) {
  if (!arr.length) return 0;
  const a = Float32Array.from(arr).sort();
  return a[a.length >> 1];
}

function integral(w, h, f) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += f(y * w + x);
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row;
    }
  }
  return I;
}

function boxSum(I, w, h, x, y, R) {
  const x0 = Math.max(0, x - R), y0 = Math.max(0, y - R);
  const x1 = Math.min(w, x + R + 1), y1 = Math.min(h, y + R + 1);
  const W = w + 1;
  return I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
}
