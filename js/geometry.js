// Perspective maths: a homography maps one plane onto another (here, the
// photo onto the flat paper), worked out from four matching points.

// Returns the 3x3 matrix (as 9 numbers, row-major) taking each src[i] to dst[i].
export function homography(src, dst) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [X, Y] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); b.push(X);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); b.push(Y);
  }
  const h = solve(A, b);
  if (!h) return null;
  return [...h, 1];
}

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (!f) continue;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

export function apply(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

export function invert(H) {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const inv = [
    A, -(b * i - c * h), b * f - c * e,
    B, a * i - c * g, -(a * f - c * d),
    C, -(a * h - b * g), a * e - b * d,
  ].map((v) => v / det);
  return inv.map((v) => v / inv[8]);
}

// True when the four points make a convex, non-crossed quadrilateral.
export function isConvex(pts) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % 4], [cx, cy] = pts[(i + 2) % 4];
    const z = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(z) < 1e-9) return false;
    const s = Math.sign(z);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

// Builds a flat picture of the paper. H maps paper inches -> source pixels.
// src is ImageData; returns ImageData of outW x outH at ppi pixels per inch.
export function warp(src, H, outW, outH, ppi, paper = [236, 228, 207]) {
  const out = new ImageData(outW, outH);
  const o = out.data, s = src.data, sw = src.width, sh = src.height;
  for (let j = 0; j < outH; j++) {
    const Y = (j + 0.5) / ppi;
    for (let i = 0; i < outW; i++) {
      const X = (i + 0.5) / ppi;
      const w = H[6] * X + H[7] * Y + H[8];
      const x = (H[0] * X + H[1] * Y + H[2]) / w - 0.5;
      const y = (H[3] * X + H[4] * Y + H[5]) / w - 0.5;
      const k = (j * outW + i) * 4;
      if (x < 0 || y < 0 || x >= sw - 1 || y >= sh - 1) {
        o[k] = paper[0]; o[k + 1] = paper[1]; o[k + 2] = paper[2]; o[k + 3] = 255;
        continue;
      }
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
      const p = (y0 * sw + x0) * 4, q = p + sw * 4;
      for (let c = 0; c < 3; c++) {
        const top = s[p + c] + (s[p + 4 + c] - s[p + c]) * fx;
        const bot = s[q + c] + (s[q + 4 + c] - s[q + c]) * fx;
        o[k + c] = top + (bot - top) * fy;
      }
      o[k + 3] = 255;
    }
  }
  return out;
}
