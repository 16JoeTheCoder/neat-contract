import { ARENA_WIDTH_M } from '../shared/contracts';
import type { Mech, World } from './world';

const unit = (v: number) => (v < -1 ? -1 : v > 1 ? 1 : v);

/** Fills the N_IN network inputs (SENSOR_IDS order) in the mech's facing frame. */
export function senseMech(w: World, m: Mech, out: Float32Array) {
  out.fill(0);
  const t = m.target, f = m.facing;
  if (t) {
    const dx = t.x - m.x, dy = t.y - m.y, d = Math.hypot(dx, dy) || 1;
    out[0] = dy / d; out[1] = (dx * f) / d; out[2] = Math.min(1, d / ARENA_WIDTH_M);
  }
  let d0 = Infinity, d1 = Infinity;
  for (const p of w.projectiles) {
    if (p.owner.team === m.team) continue;
    const dx = p.x - m.x, dy = p.y - m.y;
    if ((p.vx - m.vx) * dx + (p.vy - m.vy) * dy >= 0) continue; // not closing
    const d = dx * dx + dy * dy, ux = unit((dx * f) / 20), uy = unit(dy / 20);
    if (d < d0) { d1 = d0; out[5] = out[3]; out[6] = out[4]; d0 = d; out[3] = ux; out[4] = uy; }
    else if (d < d1) { d1 = d; out[5] = ux; out[6] = uy; }
  }
  out[7] = unit((m.vx * f) / 20); out[8] = unit(m.vy / 20);
  out[9] = w.hpRatio(m); out[10] = m.heat / 100; out[11] = m.parts.legs.attached ? 1 : 0;
  w.castSensors(m, (i, prox) => { out[12 + i] = prox; }, false);
}
