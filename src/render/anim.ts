// Procedural legs. Pure: no Pixi, no DOM. World metres, +y up, angles CCW.
import { getModule } from '../shared/catalog';
import { LEG_RIGS } from '../shared/atlas';

export interface LegConfig {
  thigh: number; shin: number; footH: number;
  hips: number[]; phase: number[]; neutral: number[];
  torsoHalfH: number;
  stand: number; // hip to ankle when standing straight under the hip
  sole: number;  // torso centre above the sole
}
export interface LegInput {
  x: number; y: number; vx: number; grounded: boolean; angle: number; facing: 1 | -1;
  speed?: number; // sim speed multiplier; above 1.5 the legs cycle instead of planting
}
export interface Leg {
  hipX: number; hipY: number; kneeX: number; kneeY: number; ankleX: number; ankleY: number;
  footAngle: number; planted: boolean;
  x: number; y: number;          // foot target (world)
  swing: number;                 // 0..1 while stepping, -1 otherwise
  dur: number; fromRx: number; fromY: number; toRx: number; tangent: number; lift: number;
  steps: number;
}
export interface LegState {
  cfg: LegConfig; legs: Leg[]; init: boolean;
  phase: number; prevX: number; prevY: number; prevVx: number; vy: number;
  air: number; bob: number; spring: number; springV: number; lean: number;
}

export function createLegState(legsId: string, torsoHalfH: number): LegState {
  const rig = LEG_RIGS[legsId], halfH = getModule(legsId).halfH;
  const n = rig.hips.length;
  const neutral = n === 2 ? [0.24, -0.26] : rig.hips.map((h) => Math.sign(h) * 0.2);
  const cfg: LegConfig = {
    thigh: rig.thigh, shin: rig.shin, footH: rig.footH, hips: rig.hips, phase: rig.phase, neutral,
    torsoHalfH, stand: 2 * halfH - rig.footH, sole: torsoHalfH + 2 * halfH,
  };
  const leg = (): Leg => ({ hipX: 0, hipY: 0, kneeX: 0, kneeY: 0, ankleX: 0, ankleY: 0, footAngle: 0, planted: false,
    x: 0, y: 0, swing: -1, dur: 0.2, fromRx: 0, fromY: 0, toRx: 0, tangent: 0, lift: 0, steps: 0 });
  return { cfg, legs: rig.hips.map(leg), init: false, phase: 0, prevX: 0, prevY: 0, prevVx: 0, vy: 0, air: 0, bob: 0, spring: 0, springV: 0, lean: 0 };
}

export function solveKnee(hx: number, hy: number, ax: number, ay: number, l1: number, l2: number, facing: 1 | -1) {
  const dx = ax - hx, dy = ay - hy;
  const raw = Math.hypot(dx, dy);
  const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, raw));
  const base = raw > 1e-6 ? Math.atan2(dy, dx) : -Math.PI / 2;
  const a = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const kneeX = hx + l1 * Math.cos(base + facing * a), kneeY = hy + l1 * Math.sin(base + facing * a);
  return { kneeX, kneeY, ankleX: hx + d * Math.cos(base), ankleY: hy + d * Math.sin(base) };
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export function legPose(prev: LegState, input: LegInput, dtIn: number): LegState {
  const c = prev.cfg, f = input.facing;
  const s: LegState = { ...prev, legs: prev.legs.map((l) => ({ ...l })) };
  const dt = clamp(dtIn, 0, 0.25);
  const reset = !s.init || Math.abs(input.x - s.prevX) > 3 || Math.abs(input.y - s.prevY) > 3;
  const ground = input.y - c.sole + c.footH;
  const vx = input.vx, v = Math.abs(vx), dir = vx >= 0 ? 1 : -1;
  const cycling = (input.speed ?? 1) > 1.5;

  const vyNow = !reset && dt > 0 ? (input.y - s.prevY) / dt : 0;
  const wasAir = s.air > 0.06;
  s.air = input.grounded ? 0 : s.air + dt;
  const airborne = s.air > 0.06;
  if (reset) { s.vy = 0; s.bob = 0; s.spring = 0; s.springV = 0; s.lean = 0; s.prevVx = vx; }
  if (wasAir && !airborne) s.springV -= Math.min(3, Math.max(0.8, -s.vy * 0.22));
  s.vy = vyNow;

  // body: crouch with speed (more reach), bob twice per cycle, landing squash, lean
  const run = airborne ? 0 : clamp(v / 5, 0, 1);
  const crouch = c.stand * (0.055 + 0.08 * run);
  const reach = c.thigh + c.shin;
  const hipH = c.stand - crouch;
  const stride = 1.86 * Math.sqrt(Math.max(0.04, (reach * 0.99) ** 2 - hipH * hipH));
  const duty = clamp(stride / (Math.max(v, 0.1) * 0.5), 0.3, 0.62);
  let period = Math.max(0.5, stride / (Math.max(v, 0.1) * duty));
  period = Math.min(period, 1.2);
  if (cycling) period = Math.max(period, 0.5 * (input.speed ?? 1));
  const moving = !airborne && v > 0.45;
  if (moving) s.phase = (s.phase + dt / period) % 1;

  for (let h = dt; h > 0; h -= 1 / 120) {
    const step = Math.min(h, 1 / 120);
    s.springV += (-170 * s.spring - 17 * s.springV) * step;
    s.spring = clamp(s.spring + s.springV * step, -0.22 * c.stand, 0.08 * c.stand);
  }
  const stepBob = moving ? Math.cos((s.phase - duty / 2) * 4 * Math.PI) * -0.035 * run : 0;
  const bobTarget = airborne ? 0 : -crouch + stepBob;
  s.bob = reset ? bobTarget : s.bob + (bobTarget - s.bob) * ease(14, dt);
  const bob = s.bob + s.spring;
  const ax = dt > 0 ? clamp((vx - s.prevVx) / dt, -40, 40) : 0;
  const leanTarget = airborne ? clamp(-vx * 0.008, -0.08, 0.08) : clamp(-vx * 0.008 - ax * 0.0035, -0.11, 0.11);
  s.lean += (leanTarget - s.lean) * ease(9, dt);

  const bodyA = input.angle, cos = Math.cos(bodyA), sin = Math.sin(bodyA);
  const hipOf = (i: number) => {
    const ox = c.hips[i] * f, oy = -c.torsoHalfH;
    return { x: input.x + ox * cos - oy * sin, y: input.y + bob + ox * sin + oy * cos };
  };
  const maxRx = (hy: number) => Math.sqrt(Math.max(0.01, (reach * 0.995) ** 2 - (hy - ground) ** 2));
  let swinging = s.legs.filter((l) => l.swing >= 0).length;

  const startSwing = (l: Leg, hx: number, toRx: number, dur: number, lift: number, tangent: number) => {
    l.swing = 0; l.planted = false; l.dur = Math.max(0.08, dur); l.fromRx = l.x - hx; l.fromY = l.y; l.toRx = toRx; l.lift = lift; l.tangent = tangent;
    swinging++;
  };

  s.legs.forEach((l, i) => {
    const hip = hipOf(i);
    const neutral = c.neutral[i] * f;
    let footAngle = 0;
    if (reset) {
      l.x = hip.x + neutral; l.y = ground; l.swing = -1; l.planted = input.grounded;
      if (!input.grounded) l.y = hip.y - c.stand * 0.75;
    }
    if (airborne) {
      // tuck when rising, reach for the ground when falling
      const ext = s.vy < -3 ? 0.86 : 0.64;
      const spread = (c.hips.length === 2 ? (i === 0 ? 0.34 : -0.14) : c.neutral[i] * 2.4) * f;
      const tx = spread - clamp(vx * 0.04, -0.3, 0.3), ty = -c.stand * (ext + (i % 2) * 0.05);
      const k = ease(12, dt);
      const rx = l.x - (l.planted ? hip.x : s.prevX + (hip.x - input.x)), ry = l.y - (s.prevY + (hip.y - input.y));
      l.x = hip.x + rx + (tx - rx) * k; l.y = hip.y + ry + (ty - ry) * k;
      l.planted = false; l.swing = -1;
      footAngle = -0.35 * f * (ext < 0.7 ? 1 : 0.3);
    } else if (cycling) {
      const p = (s.phase + c.phase[i]) % 1;
      let rx = neutral, y = ground;
      if (moving) {
        if (p < duty) rx = dir * stride * (0.5 - p / duty);
        else {
          const u = (p - duty) / (1 - duty);
          rx = dir * stride * (u * u * (3 - 2 * u) - 0.5); y += Math.sin(Math.PI * u) * (0.2 + 0.2 * run);
        }
      }
      l.x = hip.x + rx; l.y = y; l.planted = false; l.swing = -1;
    } else {
      if (wasAir) {
        const rx = clamp(l.x - s.prevX - (hip.x - input.x), -0.5, 0.5);
        l.x = hip.x + rx; l.y = ground; l.planted = true; l.swing = -1;
      } else if (l.swing < 0 && !l.planted) {
        startSwing(l, hip.x, neutral, 0.18, 0.1, 0);
      }
      const p = (s.phase + c.phase[i]) % 1;
      if (l.planted) {
        l.y = ground;
        const out = Math.hypot(l.x - hip.x, l.y - hip.y) > reach * 0.996;
        if (moving) {
          const due = p >= duty && p < duty + (1 - duty) * 0.45;
          const behind = (l.x - hip.x) * dir < stride * 0.12;
          if (out || (due && behind)) {
            const dur = due ? (1 - p) * period : (1 - duty) * period * 0.7;
            startSwing(l, hip.x, dir * stride * 0.5, dur, (0.1 + 0.17 * run) * c.stand * (c.hips.length > 2 ? 0.75 : 1), -dir * Math.min(v * dur, stride) * 0.45);
          }
        } else {
          const off = Math.abs(l.x - hip.x - neutral);
          if (out || (off > 0.16 && swinging < c.hips.length / 2)) startSwing(l, hip.x, neutral, 0.24, 0.14, 0);
        }
      }
      if (l.swing >= 0) {
        l.swing = Math.min(1, l.swing + dt / l.dur);
        const u = l.swing, u2 = u * u, u3 = u2 * u;
        if (moving) l.toRx = dir * stride * 0.5;
        else l.toRx += (neutral - l.toRx) * ease(12, dt);
        const lim = maxRx(hip.y);
        const rx = (2 * u3 - 3 * u2 + 1) * l.fromRx + (u3 - 2 * u2 + u) * l.tangent + (-2 * u3 + 3 * u2) * l.toRx + (u3 - u2) * l.tangent;
        l.x = hip.x + clamp(rx, -lim - 0.12, lim + 0.04);
        l.y = l.fromY + (ground - l.fromY) * u + Math.sin(Math.PI * u) * l.lift;
        footAngle = f * (-0.55 * Math.sin(Math.PI * u * 1.6) * (u < 0.625 ? 1 : 0) + (u >= 0.625 ? 0.22 * Math.sin(Math.PI * (u - 0.625) / 0.375) : 0)) * (0.4 + 0.6 * run);
        if (u >= 1) {
          l.swing = -1; l.planted = true; l.steps++; l.y = ground;
          l.x = hip.x + clamp(l.x - hip.x, -lim, lim);
          if (moving) s.springV -= 0.12 + 0.1 * run;
          footAngle = 0;
        }
      }
    }
    const k = solveKnee(hip.x, hip.y, l.x, l.y, c.thigh, c.shin, f);
    l.hipX = hip.x; l.hipY = hip.y; l.kneeX = k.kneeX; l.kneeY = k.kneeY; l.ankleX = k.ankleX; l.ankleY = k.ankleY;
    l.footAngle = footAngle;
  });

  s.init = true; s.prevX = input.x; s.prevY = input.y; s.prevVx = vx;
  return s;
}
