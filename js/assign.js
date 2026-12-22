// Works out which bullseye each arrow is measured from: simply the nearest
// one. Flyers get one too, but they're left out of every number (stats.js).

export function assignSpots(face, arrows) {
  return arrows.map((a) => {
    let best = null, bestD = Infinity;
    for (const sp of face.spots) {
      const d = (a.x - sp.x) ** 2 + (a.y - sp.y) ** 2;
      if (d < bestD) { bestD = d; best = sp.key; }
    }
    return { ...a, spot: best, locked: false };
  });
}
