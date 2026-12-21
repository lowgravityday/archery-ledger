// Makes a fake photo of a target with arrows in it, taken at an angle.
import { homography, invert, warp } from '../js/geometry.js';
import { drawFace } from '../js/targets.js';

export function fakePhoto(face, arrows, corners, { ppi = 40, noise = 10, seed = 1 } = {}) {
  let r = seed;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const W = Math.round(face.width * ppi), H = Math.round(face.height * ppi);
  const p = document.createElement('canvas');
  p.width = W; p.height = H;
  const ctx = p.getContext('2d');
  drawFace(ctx, face, ppi, { paper: '#e9e2cf' });
  for (const a of arrows) {
    const x = a.x * ppi, y = a.y * ppi;
    ctx.fillStyle = 'rgba(0,0,0,.35)'; // shaft shadow
    ctx.beginPath(); ctx.ellipse(x + 0.25 * ppi, y + 0.15 * ppi, 0.3 * ppi, 0.12 * ppi, 0.4, 0, 7); ctx.fill();
    ctx.fillStyle = a.nock || '#7cd23a';
    ctx.beginPath(); ctx.arc(x, y, 0.2 * ppi, 0, 7); ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.arc(x, y, 0.07 * ppi, 0, 7); ctx.fill();
  }
  const paper = ctx.getImageData(0, 0, W, H);
  // Photo: 1600x1200 looking at the paper at an angle, over a dark bale.
  const Hm = homography([[0, 0], [face.width, 0], [face.width, face.height], [0, face.height]].map(([x, y]) => [x * ppi, y * ppi]), corners);
  const toPaper = invert(Hm);
  const out = warp(paper, toPaper, 1600, 1200, 1, [70, 66, 52]);
  for (let i = 0; i < out.data.length; i += 4) {
    const n = (rnd() - 0.5) * noise * 2;
    const shade = 0.85 + 0.2 * ((i / 4) % 1600) / 1600; // uneven light
    for (let c = 0; c < 3; c++) out.data[i + c] = Math.max(0, Math.min(255, out.data[i + c] * shade + n));
  }
  const photo = document.createElement('canvas');
  photo.width = 1600; photo.height = 1200;
  photo.getContext('2d').putImageData(out, 0, 0);
  return photo;
}
