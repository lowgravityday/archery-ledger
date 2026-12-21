// Loading photos and turning them into a flat, square-on picture of the paper.

import { homography, apply, warp } from './geometry.js';
import { locateSpots } from './detect.js';

const MAX_SRC = 2000;   // longest side kept from the camera photo
const MAX_FLAT = 1100;  // longest side of the flattened paper picture

export async function loadImageFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('That file could not be opened as a picture.'));
      im.src = url;
    });
    const k = Math.min(1, MAX_SRC / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function flatSize(face) {
  const ppi = MAX_FLAT / Math.max(face.width, face.height);
  return { ppi, w: Math.round(face.width * ppi), h: Math.round(face.height * ppi) };
}

// photoPts: four photo pixels matching face.refs[by] (clockwise from top left).
export function flatten(srcCanvas, face, photoPts, by = 'paper') {
  const refs = face.refs[by] || face.refs.paper;
  const H = homography(refs, photoPts); // paper inches -> photo pixels
  if (!H) return null;
  const { ppi, w, h } = flatSize(face);
  const src = srcCanvas.getContext('2d').getImageData(0, 0, srcCanvas.width, srcCanvas.height);
  const out = warp(src, H, w, h, ppi);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').putImageData(out, 0, 0);
  return { canvas: c, ppi };
}

// Flattens, then fine-tunes the pins using the printed spots themselves:
// finds each corner spot's true center in the flattened picture and lines
// up on those, a few times over until it settles. Pins that are roughly
// right (within an inch or so) end up exactly right.
export function flattenTight(srcCanvas, face, photoPts, by = 'paper') {
  let res = flatten(srcCanvas, face, photoPts, by);
  if (!res) return null;
  let pts = photoPts, moved = 0;
  if (!face.refs.spots) return { ...res, pts, moved };
  const keys = ['TL', 'TR', 'BR', 'BL'];
  const spots = keys.map((k) => face.spots.find((s) => s.key === k));
  const refs = face.refs[by] || face.refs.paper;
  for (let pass = 0; pass < 4; pass++) {
    const found = locateSpots(res.canvas, res.ppi, face, null, pass ? { reach: 0.4 } : {});
    const quad = keys.map((k) => found.find((f) => f.key === k));
    // Only trust a big move when the rings line up much better for it.
    if (quad.some((q) => q.shift > 0.3 && q.gain < 0.25)) break;
    const fixed = quad.map((q, i) => (q.gain > 0.02 ? [q.x, q.y] : [spots[i].x, spots[i].y]));
    const step = Math.max(...fixed.map(([x, y], i) => Math.hypot(x - spots[i].x, y - spots[i].y)));
    if (step < 0.02) break;
    const H = homography(refs, pts);
    const H2 = homography(face.refs.spots, fixed.map(([x, y]) => apply(H, x, y)));
    if (!H2) break;
    const next = refs.map(([x, y]) => apply(H2, x, y));
    const again = flatten(srcCanvas, face, next, by);
    if (!again) break;
    res = again; pts = next; moved += step;
    if (step < 0.05) break;
  }
  return { ...res, pts, moved };
}

export function toBlob(canvas, quality = 0.82) {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', quality));
}

export async function blobToCanvas(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = url;
    });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function blobToDataURL(blob) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.readAsDataURL(blob);
  });
}

export async function dataURLToBlob(url) {
  return (await fetch(url)).blob();
}
