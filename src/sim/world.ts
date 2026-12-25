import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import { N_OUT } from '../shared/brain';
import { BOUNDS, CATWALKS, COVER_HP, COVER_MASS, COVER_SPAWNS, SOCKETS, moduleAt, standHeight, tuneModule, type BoxDef } from '../shared/catalog';
import {
  ARENA_WIDTH_M, COL_MECH, FIXED_DT, GRAVITY_Y, GROUPS, MAX_DEBRIS_BODIES, MAX_PROJECTILES,
  type ManualInputState, type MechBlueprint, type ModuleSpec, type RayHitSnapshot, type SimEvent, type SocketType, type TeamId, type WeaponKind,
} from '../shared/contracts';
import { createRng, type Rng } from '../shared/rng';

const HEAT_CAP = 100, HEAT_LOSS = 20, LOCK_TICKS = 90, AIM_RATE = 4, AIM_SPAN = 0.45;
const MAX_SPEED = 60, BURST_TICKS = 36, DASH_TICKS = 15, DASH_COOLDOWN = 90, JUMP_COOLDOWN = 15;
export const DEBRIS_TICKS = 480;
const DODGE_DIST = 1.8, BLADE_HALF_CONE = Math.PI / 8;
const AIM_OK = Math.PI / 12;
const RANGE_BAND = { BALANCED: [0.6, 1], AGGRESSIVE: [0.3, 0.6], SNIPER: [0.6, 1], EVASIVE: [0.6, 1] } as const;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const wrapAngle = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** Oriented box used for every hit test and ray. */
interface Box { x: number; y: number; c: number; s: number; hw: number; hh: number }
export interface Part {
  socket: SocketType; spec: ModuleSpec; hp: number; maxHp: number; attached: boolean;
  lx: number; ly: number; // module centre in the body frame at facing +1
  collider: RAPIER.Collider | null; box: Box;
}
export interface UnitDef {
  id: number; team: TeamId; bp: MechBlueprint; x: number; y?: number;
  omit?: SocketType[];     // sockets left empty (dummy)
  invulnerable?: boolean;  // turret: damage is recorded, never applied
}
export interface Mech {
  id: number; index: number; team: TeamId; bp: MechBlueprint; body: RAPIER.RigidBody;
  parts: Record<SocketType, Part>; list: Part[]; maxHp: number; invulnerable: boolean;
  x: number; y: number; vx: number; vy: number; angle: number; angVel: number; mass: number;
  facing: 1 | -1; aim: number; grounded: boolean; alive: boolean; target: Mech | null;
  heat: number; lock: number; cooldown: number; jumpWait: number;
  burst: number; burstUsed: boolean; dash: number; dashWait: number; dashDir: number;
  thrust: number; flash: number;
  action: Float32Array; manual: ManualInputState | null;
  // telemetry
  shots: number; dealt: number; taken: number; sheared: number; limbsLost: number; kills: number;
  inRange: number; aimed: number; dodges: number; wasted: number; idle: number; still: number; sinceHit: number;
}
interface Projectile {
  id: number; owner: Mech; kind: WeaponKind; x: number; y: number; vx: number; vy: number;
  left: number; first: number; damage: number; shear: number; splash: number;
  near: number; passed: number; // bitmasks over mech index
}
interface Cover { id: number; body: RAPIER.RigidBody; hp: number; box: Box }
interface Debris { id: number; body: RAPIER.RigidBody; moduleId: string; team: TeamId; age: number }

const STATICS: Box[] = [...BOUNDS, ...CATWALKS].map((b) => ({ x: b.x, y: b.y, c: 1, s: 0, hw: b.hw, hh: b.hh }));

export class World {
  readonly mechs: Mech[] = [];
  readonly rng: Rng;
  projectiles: Projectile[] = [];
  covers: Cover[] = [];
  debris: Debris[] = [];
  events: SimEvent[] = [];
  tick = 0;
  nonFinite = 0;
  private phys: RAPIER.World;
  private nextId = 1;
  private readonly solidMechs: boolean; // crowds pass through each other, duels collide
  // last castRay result
  private hitT = 0; private hitMech: Mech | null = null; private hitPart: Part | null = null; private hitCover: Cover | null = null;

  constructor(units: UnitDef[], seed: number, withCovers: boolean, readonly matchId = 0) {
    this.rng = createRng(seed);
    this.solidMechs = units.length <= 2;
    this.phys = new RAPIER.World({ x: 0, y: GRAVITY_Y });
    this.phys.timestep = FIXED_DT;
    for (const b of [...BOUNDS, ...CATWALKS]) {
      this.phys.createCollider(RAPIER.ColliderDesc.cuboid(b.hw, b.hh).setTranslation(b.x, b.y).setCollisionGroups(GROUPS.world).setFriction(0.7));
    }
    if (withCovers) for (const b of COVER_SPAWNS) this.addCover(b);
    for (const u of units) this.addMech(u);
    for (const m of this.mechs) this.pickTarget(m);
    for (const m of this.mechs) m.aim = this.baseAim(m);
  }

  free() { this.phys.free(); }

  private addCover(b: BoxDef) {
    const body = this.phys.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(b.x, b.y).setLinearDamping(0.4));
    this.phys.createCollider(RAPIER.ColliderDesc.cuboid(b.hw, b.hh).setMass(COVER_MASS).setFriction(0.7).setCollisionGroups(GROUPS.cover), body);
    this.covers.push({ id: this.nextId++, body, hp: COVER_HP, box: { x: b.x, y: b.y, c: 1, s: 0, hw: b.hw, hh: b.hh } });
  }

  private addMech(u: UnitDef) {
    const facing: 1 | -1 = u.x <= ARENA_WIDTH_M / 2 ? 1 : -1;
    const y = u.y ?? standHeight(u.bp) + 0.02;
    const body = this.phys.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(u.x, y).setLinearDamping(0.2).setAngularDamping(2.5).setCanSleep(false));
    const torso = moduleAt(u.bp, 'torso');
    const parts = {} as Record<SocketType, Part>;
    for (const socket of SOCKETS) {
      const spec = tuneModule(moduleAt(u.bp, socket), u.bp.tuning);
      const lx = socket === 'thruster' ? -(torso.halfW + spec.halfW) : socket === 'weapon' ? torso.halfW + spec.halfW : 0;
      const ly = socket === 'legs' ? -(torso.halfH + spec.halfH) : socket === 'sensor' ? torso.halfH + spec.halfH : socket === 'thruster' ? 0.2 : socket === 'weapon' ? 0.1 : 0;
      const attached = !u.omit?.includes(socket);
      const collider = attached ? this.phys.createCollider(
        RAPIER.ColliderDesc.cuboid(spec.halfW, spec.halfH).setTranslation(lx * facing, ly).setMass(spec.mass)
          .setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setCollisionGroups(this.solidMechs ? GROUPS.mech : GROUPS.mech & ~COL_MECH), body) : null;
      parts[socket] = { socket, spec, attached, lx, ly, collider, hp: attached ? spec.hp : 0, maxHp: attached ? spec.hp : 0, box: { x: 0, y: 0, c: 1, s: 0, hw: spec.halfW, hh: spec.halfH } };
    }
    const list = SOCKETS.map((s) => parts[s]);
    const m: Mech = {
      id: u.id, index: this.mechs.length, team: u.team, bp: u.bp, body, parts, list,
      maxHp: list.reduce((a, p) => a + p.maxHp, 0), invulnerable: !!u.invulnerable,
      x: u.x, y, vx: 0, vy: 0, angle: 0, angVel: 0, mass: 0, facing, aim: facing > 0 ? 0 : Math.PI, grounded: true, alive: true, target: null,
      heat: 0, lock: 0, cooldown: 0, jumpWait: 0, burst: 0, burstUsed: false, dash: 0, dashWait: 0, dashDir: 0, thrust: 0, flash: 0,
      action: new Float32Array(N_OUT), manual: null,
      shots: 0, dealt: 0, taken: 0, sheared: 0, limbsLost: 0, kills: 0, inRange: 0, aimed: 0, dodges: 0, wasted: 0, idle: 0, still: 0, sinceHit: 1e9,
    };
    m.mass = list.reduce((a, p) => a + (p.attached ? p.spec.mass : 0), 0);
    this.mechs.push(m);
    this.updateBoxes(m);
  }

  hpRatio(m: Mech) { let h = 0; for (const p of m.list) h += p.hp; return h / m.maxHp; }
  isWreck(m: Mech) { return m.alive && !m.parts.legs.attached; }

  private pickTarget(m: Mech) {
    let best: Mech | null = null, bd = Infinity;
    for (const o of this.mechs) {
      if (o.team === m.team || !o.alive) continue;
      const d = (o.x - m.x) ** 2 + (o.y - m.y) ** 2;
      if (d < bd) { bd = d; best = o; }
    }
    m.target = best;
  }

  pivotX(m: Mech) { return m.x + (m.parts.torso.spec.halfW * m.facing) * Math.cos(m.angle) - 0.1 * Math.sin(m.angle); }
  pivotY(m: Mech) { return m.y + (m.parts.torso.spec.halfW * m.facing) * Math.sin(m.angle) + 0.1 * Math.cos(m.angle); }
  baseAim(m: Mech) {
    const t = m.target;
    // Aim below the torso centre: the target's own levelled weapon would otherwise block every shot.
    return t ? Math.atan2(t.y - 0.45 * t.parts.torso.spec.halfH - this.pivotY(m), t.x - this.pivotX(m)) : m.facing > 0 ? 0 : Math.PI;
  }

  /** One fixed tick. Callers fill mech.action (raw tanh, facing frame) or mech.manual first. */
  step() {
    this.tick++;
    for (const m of this.mechs) if (m.alive) this.control(m);
    if (!this.solidMechs) this.spread();
    this.phys.step();
    for (const m of this.mechs) if (m.alive) this.sync(m);
    for (const c of this.covers) {
      const t = c.body.translation(), r = c.body.rotation();
      c.box.x = t.x; c.box.y = t.y; c.box.c = Math.cos(r); c.box.s = Math.sin(r);
    }
    this.moveProjectiles();
    for (const m of this.mechs) if (m.alive) this.observe(m);
    for (const d of this.debris) d.age++;
    while (this.debris.length && this.debris[0].age > DEBRIS_TICKS) this.dropDebris();
  }

  /** Crowds do not collide, so nudge overlapping mechs apart sideways. */
  private spread() {
    const reach = 2.6;
    for (let i = 0; i < this.mechs.length; i++) for (let j = i + 1; j < this.mechs.length; j++) {
      const a = this.mechs[i], b = this.mechs[j], dx = b.x - a.x;
      if (!a.alive || !b.alive || Math.abs(dx) >= reach || Math.abs(b.y - a.y) > 2.5) continue;
      const push = (dx < 0 ? -1 : 1) * 26 * (1 - Math.abs(dx) / reach) * FIXED_DT;
      a.body.applyImpulse({ x: -push * a.mass, y: 0 }, true);
      b.body.applyImpulse({ x: push * b.mass, y: 0 }, true);
    }
  }

  private control(m: Mech) {
    const a = m.action, man = m.manual, body = m.body;
    this.pickTarget(m);
    const legs = m.parts.legs, thr = m.parts.thruster, wpn = m.parts.weapon;
    // Facing and aim
    const lookX = man ? man.aimWorldX : m.target ? m.target.x : m.x + m.facing;
    if ((lookX - m.x) * m.facing < -0.4) this.flip(m);
    const want = man ? Math.atan2(man.aimWorldY - this.pivotY(m), man.aimWorldX - this.pivotX(m)) : this.baseAim(m) + clamp(a[2], -1, 1) * AIM_SPAN * m.facing;
    const rate = AIM_RATE * FIXED_DT * (legs.attached ? 1 : 0.5);
    m.aim = wrapAngle(m.aim + clamp(wrapAngle(want - m.aim), -rate, rate));

    const move = man ? man.moveX : clamp(a[0], -1, 1) * m.facing;
    const wantThrust = man ? man.thrust : a[1] > 0;
    const wantFire = man ? man.fire : a[3] > 0;
    const wantDash = man ? man.dash : (a[4] + 1) / 2 > 0.65;

    if (m.lock > 0) m.lock--;
    if (m.cooldown > 0) m.cooldown--;
    if (m.jumpWait > 0) m.jumpWait--;
    if (m.dashWait > 0) m.dashWait--;
    m.heat = Math.max(0, m.heat - HEAT_LOSS * FIXED_DT);
    m.thrust = 0;
    m.flash = Math.max(0, m.flash - 0.2);

    if (legs.attached) {
      const mass = m.mass;
      const canThrust = thr.attached && m.lock === 0;
      if (wantDash && canThrust && m.dashWait === 0 && Math.abs(move) > 0.2) {
        m.dash = DASH_TICKS; m.dashWait = DASH_COOLDOWN; m.dashDir = Math.sign(move);
      }
      let fx = 0, fy = 0;
      if (m.dash > 0) {
        m.dash--;
        if (canThrust) { fx = m.dashDir * 2 * thr.spec.thrustForce!; this.burn(m, 1); }
      } else {
        const dv = move * legs.spec.walkSpeed! - m.vx;
        fx = mass * clamp(dv * 10, -1, 1) * (m.grounded ? 32 : 11);
        if (Math.abs(dv) < 0.1) fx = mass * dv / FIXED_DT * 0.5;
      }
      if (m.grounded && m.jumpWait === 0) { m.burst = 0; m.burstUsed = false; }
      if (wantThrust) {
        if (m.grounded && m.jumpWait === 0) {
          body.applyImpulse({ x: 0, y: legs.spec.jumpImpulse! }, true);
          m.jumpWait = JUMP_COOLDOWN;
        } else if (!m.grounded && canThrust) {
          if (!thr.spec.sustainedFlight && !m.burstUsed) { m.burstUsed = true; m.burst = BURST_TICKS; }
          if (thr.spec.sustainedFlight || m.burst > 0) {
            if (m.burst > 0) m.burst--;
            fy = thr.spec.thrustForce! * clamp((13 - m.vy) / 3, 0, 1);
            this.burn(m, 1);
          }
        }
      } else m.burst = 0;
      if (fx || fy) body.applyImpulse({ x: fx * FIXED_DT, y: fy * FIXED_DT }, true);
      const lean = m.grounded ? 0 : -0.012 * clamp(m.vx, -10, 10);
      const inv = body.effectiveWorldInvInertia();
      if (inv > 0) body.applyTorqueImpulse((clamp(wrapAngle(lean - m.angle) * 110 - m.angVel * 16, -260, 260) / inv) * FIXED_DT, true);
    }
    if (wantFire && wpn.attached && m.lock === 0 && m.cooldown <= 0) this.fire(m, wpn.spec);
  }

  private burn(m: Mech, k: number) {
    m.thrust = k;
    this.addHeat(m, m.parts.thruster.spec.thrustHeatPerSec! * FIXED_DT);
  }
  private addHeat(m: Mech, h: number) {
    m.heat += h;
    if (m.heat >= HEAT_CAP) { m.heat = HEAT_CAP; m.lock = LOCK_TICKS; }
  }

  private flip(m: Mech) {
    m.facing = m.facing > 0 ? -1 : 1;
    m.aim = wrapAngle(Math.PI - m.aim);
    for (const p of m.list) if (p.collider && p.lx) p.collider.setTranslationWrtParent({ x: p.lx * m.facing, y: p.ly });
  }

  private fire(m: Mech, w: ModuleSpec) {
    m.cooldown = 1 / w.fireRate! / FIXED_DT;
    m.shots++; m.flash = 1;
    this.addHeat(m, w.heatPerShot!);
    const c = Math.cos(m.aim), s = Math.sin(m.aim), px = this.pivotX(m), py = this.pivotY(m), len = 2 * w.halfW;
    const tx = px + c * len, ty = py + s * len;
    if (w.weaponKind === 'blade') { this.slash(m, w, px, py, tx, ty); return; }
    this.castRay(px, py, c, s, w.range! + len, m.team, null);
    this.emit('fire', tx, ty, w.weaponKind, px + c * this.hitT, py + s * this.hitT);
    m.body.applyImpulse({ x: -c * w.recoilImpulse!, y: -s * w.recoilImpulse! }, true);
    if (this.projectiles.length >= MAX_PROJECTILES) this.projectiles.shift();
    this.projectiles.push({
      id: this.nextId++, owner: m, kind: w.weaponKind!, x: px, y: py, vx: c * w.projSpeed!, vy: s * w.projSpeed!,
      left: w.range! + len, first: len, damage: w.damage!, shear: w.shearMultiplier!, splash: w.splashRadius ?? 0, near: 0, passed: 0,
    });
  }

  private slash(m: Mech, w: ModuleSpec, px: number, py: number, tx: number, ty: number) {
    let best: Part | null = null, foe: Mech | null = null, bd = w.range!, bx = 0, by = 0;
    for (const o of this.mechs) {
      if (o.team === m.team || !o.alive) continue;
      for (const p of o.list) {
        if (!p.attached) continue;
        const q = closest(p.box, tx, ty), d = Math.hypot(q.x - tx, q.y - ty);
        if (d > bd || Math.abs(wrapAngle(Math.atan2(q.y - py, q.x - px) - m.aim)) > BLADE_HALF_CONE) continue;
        bd = d; best = p; foe = o; bx = q.x; by = q.y;
      }
    }
    this.emit('fire', tx, ty, 'blade', foe ? bx : tx, foe ? by : ty);
    if (!foe || !best) { m.wasted++; return; }
    const dx = foe.x - m.x, dy = foe.y - m.y, d = Math.hypot(dx, dy) || 1;
    m.body.applyImpulse({ x: (dx / d) * w.lungeImpulse!, y: (dy / d) * w.lungeImpulse! }, true);
    this.emit('hit', bx, by, 'blade');
    this.damage(m, foe, best, w.damage!, w.shearMultiplier!);
  }

  private moveProjectiles() {
    const keep: Projectile[] = [];
    for (const p of this.projectiles) {
      const v = Math.hypot(p.vx, p.vy), dx = p.vx / v, dy = p.vy / v;
      const len = Math.min(p.left, v * FIXED_DT + p.first);
      p.first = 0;
      const hit = this.castRay(p.x, p.y, dx, dy, len, p.owner.team, null);
      const go = hit ? this.hitT : len, mech = this.hitMech, part = this.hitPart, cover = this.hitCover;
      const x0 = p.x, y0 = p.y;
      p.x += dx * go; p.y += dy * go; p.left -= go;
      for (const m of this.mechs) {
        if (!m.alive || m.team === p.owner.team || p.passed & (1 << m.index)) continue;
        const along = (m.x - x0) * dx + (m.y - y0) * dy, t = clamp(along, 0, go);
        const reach = DODGE_DIST + m.parts.torso.spec.halfH;
        if (Math.hypot(m.x - x0 - dx * t, m.y - y0 - dy * t) < reach) p.near |= 1 << m.index;
        if (p.near & (1 << m.index) && along < go && mech !== m) { p.passed |= 1 << m.index; m.dodges++; }
      }
      if (!hit && p.left > 1e-6) { keep.push(p); continue; }
      let hurt = false;
      if (hit) this.emit('hit', p.x, p.y, p.kind);
      if (cover) this.hurtCover(cover, p.damage);
      if (p.splash) {
        if (hit) this.emit('explode', p.x, p.y, p.kind);
        for (const m of this.mechs) {
          if (!m.alive || m.team === p.owner.team) continue;
          let bp: Part | null = null, bd = p.splash;
          for (const q of m.list) if (q.attached) {
            const c = closest(q.box, p.x, p.y), d = Math.hypot(c.x - p.x, c.y - p.y);
            if (d < bd) { bd = d; bp = q; }
          }
          if (bp && hit) { this.damage(p.owner, m, bp, p.damage * (1 - bd / p.splash), p.shear); hurt = true; }
        }
      } else if (mech && part) { this.damage(p.owner, mech, part, p.damage, p.shear); hurt = true; }
      if (!hurt) p.owner.wasted++;
    }
    this.projectiles = keep;
  }

  private hurtCover(c: Cover, dmg: number) {
    c.hp -= dmg;
    if (c.hp > 0) return;
    this.emit('coverBreak', c.box.x, c.box.y);
    this.phys.removeRigidBody(c.body);
    this.covers.splice(this.covers.indexOf(c), 1);
  }

  damage(from: Mech | null, m: Mech, p: Part, dmg: number, shear: number) {
    if (!m.alive || !p.attached || dmg <= 0) return;
    if (from) from.sinceHit = 0;
    if (m.invulnerable) { m.taken += dmg; if (from) from.dealt += dmg; return; }
    const shorn = p.hp - dmg <= 0 || dmg * shear >= p.spec.shearThreshold;
    const lost = shorn ? p.hp : dmg;
    p.hp -= lost; m.taken += lost;
    if (from) from.dealt += lost;
    if (!shorn) return;
    if (p.socket === 'torso') {
      if (from) from.kills++;
      this.emit('explode', m.x, m.y);
      this.kill(m);
    } else {
      if (from) from.sheared++;
      m.limbsLost++;
      this.emit('shear', p.box.x, p.box.y);
      this.detach(m, p);
    }
  }

  private detach(m: Mech, p: Part) {
    p.attached = false; p.hp = 0;
    this.phys.removeCollider(p.collider!, true);
    p.collider = null;
    m.mass -= p.spec.mass;
    if (p.socket === 'legs') for (const q of m.list) q.collider?.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max);
    if (this.debris.length >= MAX_DEBRIS_BODIES) this.dropDebris();
    const body = this.phys.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.box.x, p.box.y).setRotation(Math.atan2(p.box.s, p.box.c))
      .setLinvel(m.vx + this.rng.range(-5, 5), m.vy + this.rng.range(3, 9)).setAngvel(this.rng.range(-6, 6)));
    this.phys.createCollider(RAPIER.ColliderDesc.cuboid(p.spec.halfW * 0.9, p.spec.halfH * 0.9).setMass(p.spec.mass).setFriction(0.6).setRestitution(0.2).setCollisionGroups(GROUPS.debris), body);
    this.debris.push({ id: this.nextId++, body, moduleId: p.spec.id, team: m.team, age: 0 });
  }
  private dropDebris() { this.phys.removeRigidBody(this.debris.shift()!.body); }

  private kill(m: Mech) {
    for (const p of m.list) if (p.attached) this.detach(m, p);
    m.alive = false; m.thrust = 0; m.flash = 0;
    this.phys.removeRigidBody(m.body);
  }

  private sync(m: Mech) {
    const t = m.body.translation(), v = m.body.linvel(), r = m.body.rotation(), w = m.body.angvel();
    if (!Number.isFinite(t.x + t.y + v.x + v.y + r + w)) {
      this.nonFinite++;
      for (const p of m.list) p.box.x = m.x, p.box.y = m.y;
      m.vx = m.vy = 0;
      this.kill(m);
      return;
    }
    const sp = Math.hypot(v.x, v.y);
    if (sp > MAX_SPEED) { v.x *= MAX_SPEED / sp; v.y *= MAX_SPEED / sp; m.body.setLinvel(v, true); }
    m.x = t.x; m.y = t.y; m.vx = v.x; m.vy = v.y; m.angle = r; m.angVel = w;
    this.updateBoxes(m);
    m.grounded = false;
    if (m.parts.legs.attached) {
      const reach = standHeight(m.bp) + 0.12, dx = m.parts.legs.spec.halfW * 0.8;
      m.grounded = this.castRay(m.x - dx, m.y, 0, -1, reach, null, m, this.solidMechs) || this.castRay(m.x + dx, m.y, 0, -1, reach, null, m, this.solidMechs);
    }
  }

  private updateBoxes(m: Mech) {
    const c = Math.cos(m.angle), s = Math.sin(m.angle);
    for (const p of m.list) {
      if (!p.attached) continue;
      const lx = p.lx * m.facing;
      p.box.x = m.x + lx * c - p.ly * s; p.box.y = m.y + lx * s + p.ly * c; p.box.c = c; p.box.s = s;
    }
    const w = m.parts.weapon;
    if (w.attached) {
      const ac = Math.cos(m.aim), as = Math.sin(m.aim);
      w.box.x = this.pivotX(m) + ac * w.spec.halfW; w.box.y = this.pivotY(m) + as * w.spec.halfW; w.box.c = ac; w.box.s = as;
    }
  }

  private observe(m: Mech) {
    m.sinceHit++;
    m.still = Math.hypot(m.vx, m.vy) < 0.25 ? m.still + 1 : 0;
    if (m.still > 120 && m.sinceHit > 120 && !this.isWreck(m)) m.idle++;
    const t = m.target, w = m.parts.weapon;
    if (!t || !t.alive || !w.attached) return;
    const d = Math.hypot(t.x - m.x, t.y - m.y), r = w.spec.range!;
    if (w.spec.weaponKind === 'blade') {
      if (d <= r + m.parts.torso.spec.halfW + 2 * w.spec.halfW + t.parts.torso.spec.halfW) m.inRange++;
    } else {
      const [lo, hi] = RANGE_BAND[m.bp.doctrine];
      if (d >= lo * r && d <= hi * r) m.inRange++;
    }
    if (Math.abs(wrapAngle(this.baseAim(m) - m.aim)) < AIM_OK) m.aimed++;
  }

  /** Nearest hit along a unit ray; fills hitT/hitMech/hitPart/hitCover. skipTeam ignores that team's mechs. */
  private castRay(ox: number, oy: number, dx: number, dy: number, max: number, skipTeam: TeamId | null, skip: Mech | null, mechs = true): boolean {
    let best = max; this.hitMech = null; this.hitPart = null; this.hitCover = null;
    let any = false;
    for (const b of STATICS) { const t = rayBox(b, ox, oy, dx, dy, best); if (t < best) { best = t; any = true; } }
    for (const c of this.covers) { const t = rayBox(c.box, ox, oy, dx, dy, best); if (t < best) { best = t; any = true; this.hitCover = c; } }
    if (mechs) for (const m of this.mechs) {
      if (!m.alive || m === skip || m.team === skipTeam) continue;
      const rx = m.x - ox, ry = m.y - oy, along = rx * dx + ry * dy;
      if (along < -5 || along > best + 5 || Math.abs(rx * dy - ry * dx) > 5) continue;
      for (const p of m.list) {
        if (!p.attached) continue;
        const t = rayBox(p.box, ox, oy, dx, dy, best);
        if (t < best) { best = t; any = true; this.hitCover = null; this.hitMech = m; this.hitPart = p; }
      }
    }
    this.hitT = best;
    return any;
  }

  /** Sensor fan over 180 deg around facing. Calls back with proximity 0..1 per ray. */
  castSensors(m: Mech, each: (i: number, proximity: number, seg: RayHitSnapshot | null) => void, withSegments: boolean) {
    const s = m.parts.sensor;
    if (!s.attached || !m.alive) return;
    const n = s.spec.sensorRays!, range = s.spec.sensorRange!;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / (n - 1), dx = Math.cos(a) * m.facing, dy = Math.sin(a);
      const hit = this.castRay(m.x, m.y, dx, dy, range, m.team, m);
      each(i, hit ? 1 - this.hitT / range : 0, withSegments
        ? { x1: m.x, y1: m.y, x2: m.x + dx * this.hitT, y2: m.y + dy * this.hitT, hitType: !hit ? 'none' : this.hitMech ? 'enemy' : 'wall' } : null);
    }
  }

  private emit(type: SimEvent['type'], x: number, y: number, kind?: WeaponKind, x2?: number, y2?: number) {
    if (this.events.length < 256) this.events.push({ type, matchId: this.matchId, tick: this.tick, x, y, x2, y2, kind });
  }
}

/** Entry distance along a unit ray, or Infinity if there is no hit before `max`. */
function rayBox(b: Box, ox: number, oy: number, dx: number, dy: number, max: number): number {
  const rx = ox - b.x, ry = oy - b.y;
  const px = rx * b.c + ry * b.s, py = -rx * b.s + ry * b.c, vx = dx * b.c + dy * b.s, vy = -dx * b.s + dy * b.c;
  let t0 = 0, t1 = max;
  if (Math.abs(vx) < 1e-9) { if (Math.abs(px) > b.hw) return Infinity; }
  else {
    const a = (-b.hw - px) / vx, c = (b.hw - px) / vx;
    t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
  }
  if (Math.abs(vy) < 1e-9) { if (Math.abs(py) > b.hh) return Infinity; }
  else {
    const a = (-b.hh - py) / vy, c = (b.hh - py) / vy;
    t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
  }
  return t0 <= t1 ? t0 : Infinity;
}

function closest(b: Box, x: number, y: number): { x: number; y: number } {
  const rx = x - b.x, ry = y - b.y;
  const u = clamp(rx * b.c + ry * b.s, -b.hw, b.hw), v = clamp(-rx * b.s + ry * b.c, -b.hh, b.hh);
  return { x: b.x + u * b.c - v * b.s, y: b.y + u * b.s + v * b.c };
}
