import type { ScriptId } from '../shared/match';
import { wrapAngle, type Mech, type World } from './world';

/** Writes raw action values (tanh space, facing frame) for a scripted opponent. */
export function scriptAction(id: ScriptId, w: World, m: Mech, out: Float32Array) {
  out[0] = 0; out[1] = -1; out[2] = 0; out[3] = -1; out[4] = -1;
  const t = m.target;
  if (id === 'dummy' || !t) return;
  if (id === 'turret') {
    if (w.tick % 40 === 0) m.action[2] = w.rng.range(-0.35, 0.35); // new aim error per shot
    out[2] = m.action[2];
    out[3] = w.tick % 40 === 20 ? 1 : -1;
    return;
  }
  const wpn = m.parts.weapon.spec, blade = wpn.weaponKind === 'blade';
  const d = Math.hypot(t.x - m.x, t.y - m.y), aimErr = Math.abs(wrapAngle(w.baseAim(m) - m.aim));
  const phase = (w.tick + m.index * 37) % 240;
  const near = blade ? 1.5 : wpn.range! * (id === 'rusher' ? 0.25 : 0.55), far = blade ? 3 : wpn.range! * (id === 'rusher' ? 0.45 : 0.85);
  out[0] = d > far ? 1 : d < near ? -0.8 : id === 'rusher' ? 0.3 : phase < 120 ? 0.6 : -0.6;
  const stuck = Math.abs(out[0]) > 0.5 && Math.abs(m.vx) < 0.5 && w.tick > 30;
  const fly = m.parts.thruster.spec.sustainedFlight;
  const jump = stuck || (fly ? m.y < 7 && m.heat < 60 : phase < (id === 'rusher' ? 20 : 40));
  out[1] = jump ? 1 : -1;
  out[3] = aimErr < 0.12 && d < (blade ? 7 : wpn.range!) && m.heat < 85 ? 1 : -1;
  out[4] = id === 'rusher' && d > far && phase === 60 ? 1 : -1;
}
