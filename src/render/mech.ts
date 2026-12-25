import { Container, Sprite, Texture } from 'pixi.js';
import { LEG_RIGS } from '../shared/atlas';
import { getModule } from '../shared/catalog';
import { ARENA_HEIGHT_M, type MechSnapshot, type SocketType } from '../shared/contracts';
import { createLegState, legPose, type LegState } from './anim';
import { UNIT, type Atlas, type Part } from './atlas';

export const wx = (x: number) => x * UNIT;
export const wy = (y: number) => (ARENA_HEIGHT_M - y) * UNIT;
export const TEAM_COLOR = [0xff9c3a, 0x46d6ff] as const;

const FAR_TINT = 0x52677f, DEAD_TINT = 0x4a4e54;

export function bodyInfo(m: MechSnapshot) {
  const ids: Partial<Record<SocketType, string>> = {}, on: Partial<Record<SocketType, boolean>> = {};
  for (const p of m.modules) { ids[p.socket] = p.moduleId; on[p.socket] = p.attached; }
  const torso = getModule(ids.torso ?? 'torso_mid'), legs = ids.legs ? getModule(ids.legs) : null;
  const sensor = ids.sensor ? getModule(ids.sensor) : null;
  return {
    ids, on, torso, legs,
    top: torso.halfH + (sensor ? 2 * sensor.halfH : 0),
    bottom: torso.halfH + (legs && on.legs ? 2 * legs.halfH : 0),
    halfW: Math.max(torso.halfW, legs && on.legs ? legs.halfW : 0),
  };
}

interface LegSprites { thigh: Sprite; shin: Sprite; foot: Sprite; lit: Sprite[] }

const use = (s: Sprite, p: Part) => { s.texture = p.tex; s.anchor.set(p.ax, p.ay); s.scale.set(p.sx, p.sy); };
const place = (s: Sprite, x: number, y: number, angle: number) => { s.position.set(wx(x), wy(y)); s.rotation = -angle; };

export class MechView {
  readonly root = new Container();
  readonly reflection = new Container();
  private parts = new Container();
  private legs: LegSprites[] = [];
  private skid = new Sprite();
  private torso = new Sprite();
  private sensor = new Sprite();
  private thruster = new Sprite();
  private weapon = new Sprite();
  private flames: Sprite[] = [];
  private mirrors: Sprite[] = [];
  private key = '';
  private state: LegState | null = null;
  private stateKey = '';
  private kick = 0;
  private rock = 0;
  private shots = -1;
  private weaponPart!: Part;
  private thrusterPart!: Part;
  muzzle = { x: 0, y: 0, angle: 0 };
  torsoPos = { x: 0, y: 0 };
  topY = 0;
  fired = false;

  constructor(private atlas: Atlas, private flameTex: Texture) {
    this.root.addChild(this.parts);
    this.reflection.scale.y = -1;
    this.reflection.y = 2 * wy(0);
    this.reflection.alpha = 0.2;
  }

  private build(m: MechSnapshot, info: ReturnType<typeof bodyInfo>) {
    const { ids } = info, team = m.team % 2, f = m.facing;
    this.parts.removeChildren();
    const rig = ids.legs ? LEG_RIGS[ids.legs] : null;
    const n = rig && rig.kind === 'step' ? rig.hips.length : 0;
    this.legs = Array.from({ length: n }, (_, i) => ({ thigh: new Sprite(), shin: new Sprite(), foot: new Sprite(), lit: i < n / 2 ? [] : [new Sprite(), new Sprite(), new Sprite()] }));
    this.flames = [0, 1].map(() => { const s = new Sprite(this.flameTex); s.anchor.set(0.08, 0.5); s.blendMode = 'add'; return s; });
    for (const [i, l] of this.legs.entries()) {
      for (const [j, k] of (['thigh', 'shin', 'foot'] as const).entries()) {
        use(l[k], this.atlas.part(ids.legs!, k, team, f));
        l[k].tint = i < n / 2 ? FAR_TINT : 0xffffff;
        const lit = l.lit[j]; // additive copy lifts the near leg
        if (lit) { use(lit, this.atlas.part(ids.legs!, k, team, f)); lit.blendMode = 'add'; lit.alpha = 0.22; }
      }
    }
    const far = this.legs.slice(0, n / 2), near = this.legs.slice(n / 2);
    const add = (l: LegSprites) => { [l.thigh, l.shin, l.foot].forEach((s, j) => { this.parts.addChild(s); if (l.lit[j]) this.parts.addChild(l.lit[j]); }); };
    far.forEach(add);
    if (ids.thruster) { this.thrusterPart = this.atlas.part(ids.thruster, 'thruster', team, f); use(this.thruster, this.thrusterPart); this.parts.addChild(...this.flames, this.thruster); }
    use(this.torso, this.atlas.part(ids.torso!, 'torso', team, f));
    this.parts.addChild(this.torso);
    if (ids.sensor) { use(this.sensor, this.atlas.part(ids.sensor, 'sensor', team, f)); this.parts.addChild(this.sensor); }
    near.forEach(add);
    if (rig?.kind === 'skid') { use(this.skid, this.atlas.part(ids.legs!, 'foot', team, f)); this.parts.addChild(this.skid); }
    if (ids.weapon) { this.weaponPart = this.atlas.part(ids.weapon, 'weapon', team, f); use(this.weapon, this.weaponPart); this.parts.addChild(this.weapon); }
    this.reflection.removeChildren();
    this.mirrors = [];
  }

  /** dt is sim seconds, real is wall seconds. */
  update(m: MechSnapshot, t: number, dt: number, real: number, speed: number, ik: boolean, mirror: boolean) {
    const info = bodyInfo(m), { ids, on, torso } = info, f = m.facing;
    const key = `${m.team % 2}|${f}|${ids.torso}|${ids.legs}|${ids.thruster}|${ids.weapon}|${ids.sensor}`;
    if (key !== this.key) { this.key = key; this.build(m, info); }

    this.fired = this.shots >= 0 && m.shotsFired > this.shots;
    this.shots = m.shotsFired;
    const spec = ids.weapon ? getModule(ids.weapon) : null;
    const rail = spec?.weaponKind === 'railgun', auto = spec?.weaponKind === 'autocannon';
    this.kick *= Math.exp(-real * (rail ? 6 : 11));
    this.rock *= Math.exp(-real * (rail ? 5 : 9));
    if (this.fired && spec && spec.weaponKind !== 'blade') {
      this.kick = Math.min(1, this.kick + (auto ? 0.75 : 1));
      this.rock = Math.min(1, this.rock + (rail ? 1 : auto ? 0.35 : 0.5));
    } else if (this.fired) this.kick = 1;

    // recoil rocks the body back; legs stay put
    let tx = m.x - this.rock * 0.11 * Math.cos(m.aimAngle), ty = m.y, angle = m.angle + this.rock * 0.085 * f;
    const rig = ids.legs ? LEG_RIGS[ids.legs] : null;
    const tint = m.isAlive ? 0xffffff : DEAD_TINT;
    if (rig && on.legs && rig.kind === 'step') {
      const sk = `${ids.legs}|${torso.halfH}`;
      if (!this.state || sk !== this.stateKey) { this.state = createLegState(ids.legs!, torso.halfH); this.stateKey = sk; }
      if (!ik) this.state.init = false;
      this.state = legPose(this.state, { x: m.x, y: m.y, vx: ik ? m.vx : 0, grounded: ik ? m.grounded : true, angle: m.angle, facing: f, speed }, ik ? dt : 0);
      const st = this.state;
      ty += st.bob + st.spring; angle += st.lean;
      const lp = this.atlas.part(ids.legs!, 'thigh', m.team % 2, f), sp = this.atlas.part(ids.legs!, 'shin', m.team % 2, f);
      const thighRest = Math.atan2(lp.end.y, lp.end.x), shinRest = Math.atan2(sp.end.y, sp.end.x);
      const quad = st.legs.length > 2;
      st.legs.forEach((l, i) => {
        const s = this.legs[i];
        const far = i < st.legs.length / 2;
        // fake depth: the far side sits a little up, and inward (quad) or ahead (biped)
        const ox = !far ? 0 : quad ? -Math.sign(st.cfg.hips[i]) * f * 0.26 : 0.13 * f, oy = !far ? 0 : quad ? 0.18 : 0.09;
        place(s.thigh, l.hipX + ox, l.hipY + oy, Math.atan2(l.kneeY - l.hipY, l.kneeX - l.hipX) - thighRest);
        place(s.shin, l.kneeX + ox, l.kneeY + oy, Math.atan2(l.ankleY - l.kneeY, l.ankleX - l.kneeX) - shinRest);
        place(s.foot, l.ankleX + ox, l.ankleY + oy, l.footAngle);
        [s.thigh, s.shin, s.foot].forEach((spr, j) => {
          spr.visible = true;
          spr.tint = !m.isAlive ? DEAD_TINT : far ? FAR_TINT : 0xffffff;
          const lit = s.lit[j];
          if (lit) { lit.visible = m.isAlive; lit.position.copyFrom(spr.position); lit.rotation = spr.rotation; }
        });
      });
    } else {
      this.state = null;
      for (const l of this.legs) for (const spr of [l.thigh, l.shin, l.foot, ...l.lit]) spr.visible = false;
    }

    const c = Math.cos(angle), s = Math.sin(angle);
    const at = (ox: number, oy: number) => ({ x: tx + ox * c - oy * s, y: ty + ox * s + oy * c });
    this.torsoPos.x = tx; this.torsoPos.y = ty; this.topY = ty + info.top;

    if (rig?.kind === 'skid') {
      const legs = info.legs!;
      const hover = m.isAlive ? Math.sin(t * 5 + m.id) * 0.025 : 0;
      const p = at(0, -(torso.halfH + legs.halfH) + hover);
      place(this.skid, p.x, p.y, angle - Math.max(-0.12, Math.min(0.12, m.vx * 0.012)));
      this.skid.visible = !!on.legs; this.skid.tint = tint;
    }

    place(this.torso, tx, ty, angle); this.torso.tint = tint; this.torso.visible = on.torso !== false;

    if (ids.sensor) {
      const sn = getModule(ids.sensor), p = at(0, torso.halfH + sn.halfH);
      place(this.sensor, p.x, p.y, angle); this.sensor.visible = !!on.sensor; this.sensor.tint = tint;
    }

    if (ids.weapon) {
      const w = getModule(ids.weapon);
      const blade = w.weaponKind === 'blade';
      const amount = blade ? -0.35 : rail ? 0.75 : auto ? 0.36 : 0.4;
      const aim = m.aimAngle;
      const p = at(torso.halfW * f, 0.1);
      const px = p.x - Math.cos(aim) * this.kick * amount, py = p.y - Math.sin(aim) * this.kick * amount;
      // facing -1 art points at angle pi when unrotated
      place(this.weapon, px, py, (f === 1 ? aim : aim - Math.PI) + (blade ? 0 : this.kick * 0.09 * f));
      this.weapon.visible = !!on.weapon; this.weapon.tint = tint;
      const mz = this.weaponPart.muzzle[0] ?? { x: 2 * w.halfW * f, y: 0 };
      const len = mz.x * f;
      this.muzzle.x = px + Math.cos(aim) * len - Math.sin(aim) * mz.y * f;
      this.muzzle.y = py + Math.sin(aim) * len + Math.cos(aim) * mz.y * f;
      this.muzzle.angle = aim;
    }

    if (ids.thruster) {
      const th = getModule(ids.thruster);
      const p = at(-(torso.halfW + th.halfW) * f, 0.2);
      place(this.thruster, p.x, p.y, angle);
      this.thruster.visible = !!on.thruster; this.thruster.tint = tint;
      const power = m.isAlive && on.thruster ? m.thrustIntensity : 0;
      const nozzles = this.thrusterPart.nozzle;
      this.flames.forEach((fl, i) => {
        const nz = nozzles[i];
        fl.visible = power > 0.03 && !!nz;
        if (!fl.visible) return;
        const q = { x: p.x + nz.x * c - nz.y * s, y: p.y + nz.x * s + nz.y * c };
        const flick = 0.85 + 0.15 * Math.sin(t * 53 + i * 2 + m.id) + 0.1 * Math.sin(t * 131 + i);
        place(fl, q.x, q.y, Math.atan2(-1, -0.45 * f - Math.max(-0.6, Math.min(0.6, m.vx * 0.07))) + angle);
        fl.width = (0.5 + 1.5 * power) * th.halfH * 1.7 * UNIT * flick;
        fl.height = (0.35 + 0.35 * power) * UNIT * (th.halfH + 0.25);
        fl.tint = TEAM_COLOR[m.team % 2];
        fl.alpha = 0.55 + 0.45 * power;
      });
    }

    this.reflection.visible = mirror;
    if (mirror) this.syncReflection();
  }

  private syncReflection() {
    const src = this.parts.children as Sprite[];
    while (this.mirrors.length < src.length) { const s = new Sprite(); this.mirrors.push(s); this.reflection.addChild(s); }
    for (let i = 0; i < src.length; i++) {
      const a = src[i], b = this.mirrors[i];
      b.visible = a.visible;
      if (!a.visible) continue;
      if (b.texture !== a.texture) b.texture = a.texture;
      b.anchor.copyFrom(a.anchor); b.position.copyFrom(a.position); b.scale.copyFrom(a.scale);
      b.rotation = a.rotation; b.tint = a.tint; b.blendMode = a.blendMode; b.alpha = a.alpha;
    }
  }

  destroy() {
    this.root.destroy({ children: true });
    this.reflection.destroy({ children: true });
  }
}
