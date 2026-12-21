// Target faces. Everything is measured in inches internally; the UI converts
// to centimeters when that's the chosen unit.
//
// A saved target is { id, name, type, params, style, quotas }. resolve()
// turns it into a face: paper size, spots (center + radius) and how many
// arrows of an end are aimed at each spot.

export const CM = 2.54;

// Ring styles, drawn outer to inner. r is a fraction of the spot radius.
export const STYLES = {
  classic: {
    label: 'Classic: gold, red, blue, black, white',
    rings: [
      { r: 1.0, fill: '#f4f1e6', line: '#555' }, { r: 0.9, fill: '#f4f1e6', line: '#555' },
      { r: 0.8, fill: '#222', line: '#ddd' }, { r: 0.7, fill: '#222', line: '#ddd' },
      { r: 0.6, fill: '#2f80c4', line: '#173f61' }, { r: 0.5, fill: '#2f80c4', line: '#173f61' },
      { r: 0.4, fill: '#d63a2c', line: '#6b1b14' }, { r: 0.3, fill: '#d63a2c', line: '#6b1b14' },
      { r: 0.2, fill: '#f3c531', line: '#7a6010' }, { r: 0.1, fill: '#f3c531', line: '#7a6010' },
      { r: 0.05, fill: '#f3c531', line: '#7a6010' },
    ],
  },
  blue: {
    label: 'Blue field with white center (NFAA)',
    rings: [
      { r: 1.0, fill: '#1f4f9a', line: '#e8eef8' }, { r: 0.75, fill: '#1f4f9a', line: '#e8eef8' },
      { r: 0.5, fill: '#f4f4f0', line: '#1f4f9a' }, { r: 0.25, fill: '#f4f4f0', line: '#1f4f9a' },
    ],
  },
  bw: {
    label: 'Black and white',
    rings: [
      { r: 1.0, fill: '#f3efe4', line: '#222' }, { r: 0.75, fill: '#f3efe4', line: '#222' },
      { r: 0.5, fill: '#1f1f1f', line: '#888' }, { r: 0.25, fill: '#f3efe4', line: '#222' },
      { r: 0.08, fill: '#1f1f1f', line: '#1f1f1f' },
    ],
  },
  orange: {
    label: 'Orange dot',
    rings: [
      { r: 1.0, fill: '#1f1f1f', line: '#1f1f1f' }, { r: 0.66, fill: '#f3efe4', line: '#f3efe4' },
      { r: 0.36, fill: '#f07a22', line: '#a84a0c' }, { r: 0.08, fill: '#1f1f1f', line: '#1f1f1f' },
    ],
  },
};

const L = (key, label, def) => ({ key, label, def });

// Positions use the paper's top-left corner as (0, 0), y pointing down.
export const FACE_TYPES = {
  'five-corner': {
    label: 'Five-spot: four corners + center',
    blurb: 'Smaller spots in the corners, a larger one in the middle.',
    style: 'classic',
    params: [
      L('width', 'Paper width', 24), L('height', 'Paper height', 24),
      L('corner', 'Corner spot diameter', 6), L('center', 'Center spot diameter', 10),
      L('inset', 'Paper edge to corner spot center', 5),
    ],
    quotas: [1, 1, 1, 1, 2],
    spots: (p) => [
      ...corners(p.width, p.height, p.inset, p.corner / 2),
      spot('C', 'Center', p.width / 2, p.height / 2, p.center / 2),
    ],
  },
  'nfaa-5': {
    label: 'NFAA 5-spot (indoor)',
    blurb: 'Five equal spots: four corners and the center.',
    style: 'blue',
    params: [
      L('width', 'Paper width', 16), L('height', 'Paper height', 16),
      L('spot', 'Spot diameter', 4), L('inset', 'Paper edge to corner spot center', 3.5),
    ],
    quotas: [1, 1, 1, 1, 2],
    spots: (p) => [
      ...corners(p.width, p.height, p.inset, p.spot / 2),
      spot('C', 'Center', p.width / 2, p.height / 2, p.spot / 2),
    ],
  },
  'four-corner': {
    label: 'Four-spot: corners only',
    blurb: 'Four equal spots, one in each corner.',
    style: 'classic',
    params: [
      L('width', 'Paper width', 24), L('height', 'Paper height', 24),
      L('spot', 'Spot diameter', 6), L('inset', 'Paper edge to spot center', 6),
    ],
    quotas: [2, 1, 2, 1],
    spots: (p) => corners(p.width, p.height, p.inset, p.spot / 2),
  },
  single: {
    label: 'Single face (one bullseye)',
    blurb: 'One big face, every arrow aimed at the middle. A 40 cm face is 15.7 in.',
    style: 'classic',
    params: [
      L('width', 'Paper width', 18), L('height', 'Paper height', 18),
      L('diameter', 'Face diameter', 15.75),
    ],
    quotas: [6],
    spots: (p) => [spot('C', 'Center', p.width / 2, p.height / 2, p.diameter / 2)],
  },
  vegas: {
    label: 'Vegas 3-spot (triangle)',
    blurb: 'One spot on top, two below.',
    style: 'classic',
    params: [
      L('width', 'Paper width', 17), L('height', 'Paper height', 16),
      L('spot', 'Spot diameter', 7.9),
    ],
    quotas: [2, 2, 2],
    spots: (p) => {
      const r = p.spot / 2, cx = p.width / 2, cy = p.height / 2;
      return [
        spot('T', 'Top', cx, cy - r * 0.95, r),
        spot('BL', 'Bottom left', cx - r * 1.05, cy + r * 0.85, r),
        spot('BR', 'Bottom right', cx + r * 1.05, cy + r * 0.85, r),
      ];
    },
  },
  vertical: {
    label: 'Vertical 3-spot',
    blurb: 'Three spots stacked top to bottom.',
    style: 'classic',
    params: [
      L('width', 'Paper width', 10), L('height', 'Paper height', 26),
      L('spot', 'Spot diameter', 7.9), L('gap', 'Spot center to spot center', 8.3),
    ],
    quotas: [2, 2, 2],
    spots: (p) => {
      const r = p.spot / 2, cx = p.width / 2, cy = p.height / 2;
      return [
        spot('T', 'Top', cx, cy - p.gap, r),
        spot('M', 'Middle', cx, cy, r),
        spot('B', 'Bottom', cx, cy + p.gap, r),
      ];
    },
  },
};

function spot(key, label, x, y, r) {
  return { key, label, x, y, r, group: key === 'C' || key === 'M' ? 'center' : 'outer' };
}

function corners(w, h, inset, r) {
  return [
    spot('TL', 'Top left', inset, inset, r),
    spot('TR', 'Top right', w - inset, inset, r),
    spot('BR', 'Bottom right', w - inset, h - inset, r),
    spot('BL', 'Bottom left', inset, h - inset, r),
  ];
}

export function defaultTarget(type = 'five-corner') {
  const t = FACE_TYPES[type];
  const params = {};
  for (const p of t.params) params[p.key] = p.def;
  return { id: uid(), name: t.label, type, params, style: t.style, quotas: [...t.quotas] };
}

export function resolve(cfg) {
  const t = FACE_TYPES[cfg.type] || FACE_TYPES['five-corner'];
  const params = {};
  for (const p of t.params) params[p.key] = Number(cfg.params?.[p.key]) || p.def;
  const spots = t.spots(params);
  const quotas = spots.map((_, i) => Math.max(0, Math.round(cfg.quotas?.[i] ?? t.quotas[i] ?? 1)));
  const byKey = Object.fromEntries(spots.map((s) => [s.key, s]));
  const hasQuad = ['TL', 'TR', 'BR', 'BL'].every((k) => byKey[k]);
  return {
    id: cfg.id,
    name: cfg.name,
    type: cfg.type,
    width: params.width,
    height: params.height,
    spots,
    quotas,
    style: STYLES[cfg.style] ? cfg.style : t.style,
    arrowsPerEnd: quotas.reduce((a, b) => a + b, 0),
    // Reference points the photo can be lined up by, in paper inches,
    // clockwise from the top left.
    refs: {
      paper: [[0, 0], [params.width, 0], [params.width, params.height], [0, params.height]],
      spots: hasQuad ? ['TL', 'TR', 'BR', 'BL'].map((k) => [byKey[k].x, byKey[k].y]) : null,
    },
  };
}

export function spotIndex(face, key) {
  return face.spots.findIndex((s) => s.key === key);
}

// Draws the paper and its spots. ctx is in pixels; ppi is pixels per inch.
// With wire set, draws outlines only (for dark themes).
export function drawFace(ctx, face, ppi, { paper = '#ece4cf', ox = 0, oy = 0, wire = null } = {}) {
  ctx.save();
  ctx.translate(ox, oy);
  if (wire) {
    ctx.fillStyle = wire.bg;
    ctx.fillRect(0, 0, face.width * ppi, face.height * ppi);
    ctx.strokeStyle = wire.paper;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, face.width * ppi - 1, face.height * ppi - 1);
    const rings = STYLES[face.style].rings;
    for (const s of face.spots) {
      rings.forEach((ring, i) => {
        ctx.beginPath();
        ctx.arc(s.x * ppi, s.y * ppi, s.r * ring.r * ppi, 0, Math.PI * 2);
        ctx.strokeStyle = i === 0 || ring.r <= 0.21 ? wire.line : wire.faint;
        ctx.lineWidth = 1;
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.moveTo((s.x - s.r) * ppi, s.y * ppi); ctx.lineTo((s.x + s.r) * ppi, s.y * ppi);
      ctx.moveTo(s.x * ppi, (s.y - s.r) * ppi); ctx.lineTo(s.x * ppi, (s.y + s.r) * ppi);
      ctx.strokeStyle = wire.faint;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, face.width * ppi, face.height * ppi);
  const style = STYLES[face.style];
  for (const s of face.spots) {
    for (const ring of style.rings) {
      ctx.beginPath();
      ctx.arc(s.x * ppi, s.y * ppi, s.r * ring.r * ppi, 0, Math.PI * 2);
      ctx.fillStyle = ring.fill;
      ctx.fill();
      ctx.lineWidth = Math.max(0.6, ppi * 0.02);
      ctx.strokeStyle = ring.line;
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
