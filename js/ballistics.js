// How thinner (or colder, thicker) air moves an arrow's point of impact.
//
// A simple point-mass model: gravity plus drag proportional to air density
// and speed squared. The drag is set so a typical 450-grain hunting arrow
// with a field point loses about 5% of its speed over 40 yards at sea level,
// scaled by arrow weight and the point's extra drag. Good for the size and
// direction of an altitude shift, not for replacing real sight marks.

const G = 32.174;                 // ft/s²
const POINT_DRAG = { field: 1, mechanical: 1.1, fixed: 1.35 };

// Air density relative to sea level on a standard day.
export function airDensity(altFt = 0, tempF = null) {
  const h = Math.max(-500, altFt) * 0.3048;
  const p = (1 - 2.25577e-5 * h) ** 5.25588;
  const t = tempF == null ? 288.15 - 0.0065 * h : ((tempF - 32) * 5) / 9 + 273.15;
  return (p * 288.15) / t;
}

const dragK = ({ grains = 450, point = 'field' }) =>
  ((-Math.log(0.95) / 120) * (450 / grains)) * (POINT_DRAG[point] || 1);

// Height (ft) of the arrow, relative to the line of sight, when it has
// travelled `dYd` yards, launched `angle` radians above the line.
function heightAt(setup, rho, angle, dYd) {
  const k = dragK(setup) * rho;
  const X = dYd * 3;
  let x = 0, y = 0, vx = setup.fps * Math.cos(angle), vy = setup.fps * Math.sin(angle);
  const dt = 0.0005;
  while (x < X) {
    const v = Math.hypot(vx, vy);
    const ax = -k * v * vx, ay = -k * v * vy - G;
    const nx = x + vx * dt;
    if (nx >= X) { const f = (X - x) / (vx * dt); return y + vy * dt * f; }
    x = nx; y += vy * dt; vx += ax * dt; vy += ay * dt;
  }
  return y;
}

function zeroAngle(setup, rho, dYd) {
  let lo = 0, hi = 0.2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (heightAt(setup, rho, mid, dYd) > 0) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

// Inches higher (+) or lower (−) a pin hits in air `to` when it was
// sighted in for air `from` (both {altFt, tempF}).
export function pinShift(setup, dYd, from, to) {
  const r0 = airDensity(from.altFt, from.tempF), r1 = airDensity(to.altFt, to.tempF);
  const a = zeroAngle(setup, r0, dYd);
  return heightAt(setup, r1, a, dYd) * 12;
}

// Uphill or downhill: gravity only acts over the level distance.
export const levelDistance = (dYd, angleDeg) => dYd * Math.cos((angleDeg * Math.PI) / 180);
