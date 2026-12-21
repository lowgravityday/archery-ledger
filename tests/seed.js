// Fills a test browser with made-up sessions, pin marks and one photographed
// end, for previewing screens. Never load this in the real app.
//   (await import('/tests/seed.js')).seed()
import * as db from '../js/store.js';
import { resolve, defaultTarget, uid } from '../js/targets.js';
import { assignSpots } from '../js/assign.js';
import { flattenTight, toBlob } from '../js/photo.js';
import { drawMark } from '../js/plots.js';
import { fakePhoto } from './fake.js';

export async function seed() {
  await db.eraseAll();
  const tgt = { ...defaultTarget('five-corner'), name: 'Five-spot practice face', createdAt: 1 };
  await db.put('targets', tgt);
  const face = resolve(tgt);
  let r = 11;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const day = 864e5, now = Date.now();
  const pinAt = now - 11 * day;
  const dists = [20, 20, 30, 20, 30, 20, 30, 20];
  for (let k = 0; k < dists.length; k++) {
    const start = now - (dists.length - k) * 3 * day;
    const before = start < pinAt;
    const bx = before ? -0.9 : 0.1, by = before ? -0.7 : 0.05, sd = 1.3 - k * 0.06;
    const ends = [0, 1, 2].map((e) => {
      let arrows = face.spots.flatMap((sp, i) => Array.from({ length: face.quotas[i] }, () => ({
        id: uid(), x: sp.x + bx + gauss() * sd, y: sp.y - by + gauss() * sd, flyer: false, locked: false })));
      if (rnd() < 0.3) Object.assign(arrows[0], { x: arrows[0].x + 5, y: arrows[0].y + 4, flyer: true, locked: true, spot: 'TL' });
      arrows = assignSpots(face, arrows);
      return { id: uid(), at: start + e * 9e5, photoId: null, align: null, arrows, thumb: null };
    });
    await db.put('sessions', { id: uid(), startedAt: start, closedAt: start + 3e6, target: structuredClone(tgt), distance: dists[k], distUnit: 'yd', note: '', ends });
  }
  await db.put('pins', { id: uid(), at: pinAt, note: '20 yd pin up 2 clicks, right 1' });

  // Today's session, with one photographed end.
  const S = Object.fromEntries(face.spots.map((s) => [s.key, s]));
  const truth = [
    { x: S.TL.x + 0.6, y: S.TL.y - 0.4 }, { x: S.TR.x - 1.2, y: S.TR.y + 0.9, nock: '#f2f2f2' },
    { x: S.BR.x + 0.2, y: S.BR.y + 0.3, nock: '#ff5a1f' }, { x: S.BL.x - 2.4, y: S.BL.y + 0.1 },
    { x: S.C.x + 1.1, y: S.C.y - 0.7 }, { x: S.C.x + 4.5, y: S.C.y - 5.2, nock: '#e8e01a' },
  ];
  const corners = [[420, 160], [1230, 210], [1290, 1080], [360, 1020]];
  const photo = fakePhoto(face, truth, corners);
  const flat = flattenTight(photo, face, corners, 'paper');
  const photoId = uid();
  await db.put('photos', { id: photoId, flat: await toBlob(flat.canvas), orig: await toBlob(photo, 0.8) });
  const arrows = assignSpots(face, truth.map((t, i) => ({ id: uid(), x: t.x, y: t.y, flyer: i === 5, locked: false })));
  const tw = 220, t = document.createElement('canvas');
  t.width = tw; t.height = tw;
  t.getContext('2d').drawImage(flat.canvas, 0, 0, tw, tw);
  arrows.forEach((a) => drawMark(t.getContext('2d'), a.x * (tw / face.width), a.y * (tw / face.width), 1, { color: '#2f6f3a', flyer: a.flyer, size: 5 }));
  await db.put('sessions', {
    id: uid(), startedAt: now - 3600e3, closedAt: null, target: structuredClone(tgt), distance: 20, distUnit: 'yd', note: '',
    ends: [{ id: uid(), at: now - 3000e3, photoId, align: { by: 'paper', pts: flat.pts, w: photo.width, h: photo.height }, arrows, thumb: t.toDataURL('image/jpeg', 0.72) }],
  });
}
