// Works out which spot each arrow was aimed at.
//
// Each spot of the face expects a set number of arrows per end (on the
// five-spot: one per corner, two in the center). Arrows the archer has pinned
// to a spot keep it; the rest are matched to the remaining places so that the
// total distance is as small as possible. That way a flyer that landed near
// the center is still charged to the corner it was meant for, because the
// center's places are already taken by the arrows that belong there.

export function assignSpots(face, arrows) {
  const remaining = [...face.quotas];
  const out = arrows.map((a) => ({ ...a }));
  const free = [];
  out.forEach((a, i) => {
    const s = a.locked ? face.spots.findIndex((sp) => sp.key === a.spot) : -1;
    if (s >= 0) {
      if (remaining[s] > 0) remaining[s]--;
    } else {
      a.locked = false;
      free.push(i);
    }
  });
  if (!free.length) return out;

  const slots = [];
  remaining.forEach((q, s) => { for (let k = 0; k < q; k++) slots.push(s); });
  // More arrows than places (an extra arrow shot): let each spot take more.
  while (slots.length < free.length) face.spots.forEach((_, s) => slots.push(s));

  const cost = (ai, s) => {
    const a = out[free[ai]], sp = face.spots[s];
    return (a.x - sp.x) ** 2 + (a.y - sp.y) ** 2;
  };

  let choice;
  if (free.length <= 12 && slots.length <= 40) choice = optimal(free.length, slots, cost);
  else choice = greedy(free.length, slots, cost);
  choice.forEach((s, ai) => { out[free[ai]].spot = face.spots[s].key; });
  return out;
}

// Exact minimum-cost matching by dynamic programming over subsets of arrows.
function optimal(n, slots, cost) {
  const m = slots.length, full = (1 << n) - 1, size = 1 << n;
  let dp = new Float64Array(size).fill(Infinity);
  dp[0] = 0;
  const pick = [];
  for (let j = 0; j < m; j++) {
    const next = Float64Array.from(dp);
    const took = new Int8Array(size).fill(-1);
    for (let mask = 0; mask < size; mask++) {
      const base = dp[mask];
      if (base === Infinity) continue;
      for (let a = 0; a < n; a++) {
        if (mask & (1 << a)) continue;
        const nm = mask | (1 << a);
        const c = base + cost(a, slots[j]);
        if (c < next[nm]) { next[nm] = c; took[nm] = a; }
      }
    }
    pick.push(took);
    dp = next;
  }
  // Walk back through the slots to recover who went where. took[] holds the
  // arrow that gave each subset its best cost at that slot, or -1 when
  // leaving the slot empty was best.
  const res = new Array(n);
  let mask = full;
  for (let j = m - 1; j >= 0 && mask; j--) {
    const a = pick[j][mask];
    if (a >= 0) {
      res[a] = slots[j];
      mask &= ~(1 << a);
    }
  }
  return res.some((v) => v === undefined) ? greedy(n, slots, cost) : res;
}

function greedy(n, slots, cost) {
  const pairs = [];
  for (let a = 0; a < n; a++) slots.forEach((s, j) => pairs.push([cost(a, s), a, j]));
  pairs.sort((p, q) => p[0] - q[0]);
  const res = new Array(n), used = new Set();
  for (const [, a, j] of pairs) {
    if (res[a] !== undefined || used.has(j)) continue;
    res[a] = slots[j];
    used.add(j);
  }
  return res;
}
