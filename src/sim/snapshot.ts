import { COVER_HP } from '../shared/catalog';
import type { ModulePose, RayHitSnapshot } from '../shared/contracts';
import type { Frame } from './protocol';
import { DEBRIS_TICKS, type Mech, type World } from './world';

const poseAngle = (m: Mech, socket: string) => (socket === 'weapon' ? m.aim : m.angle);

export function pushMech(f: Frame, w: World, m: Mech, o: { selected: boolean; pilot: boolean; fitness: number; generation: number }) {
  let rayHits: RayHitSnapshot[] | undefined;
  if (o.selected) { rayHits = []; w.castSensors(m, (_, __, seg) => rayHits!.push(seg!), true); }
  const modules: ModulePose[] = m.list.map((p) => ({
    socket: p.socket, moduleId: p.spec.id, x: p.box.x, y: p.box.y, angle: poseAngle(m, p.socket), hpRatio: p.maxHp ? p.hp / p.maxHp : 0, attached: p.attached,
  }));
  f.mechs.push({
    id: m.id, matchId: w.matchId, team: m.team, name: m.bp.name, blueprintId: m.bp.id, tuning: m.bp.tuning,
    x: m.x, y: m.y, vx: m.vx, vy: m.vy, grounded: m.grounded, angle: m.angle, facing: m.facing, aimAngle: m.aim,
    hpRatio: m.alive ? w.hpRatio(m) : 0, heatRatio: m.heat / 100, overheated: m.lock > 0,
    isAlive: m.alive, isCrawlingWreck: w.isWreck(m), isManualPilot: o.pilot, isSelected: o.selected,
    thrustIntensity: m.thrust, muzzleFlash: m.flash, shotsFired: m.shots, fitness: o.fitness, generation: o.generation, modules, rayHits,
  });
}

/** Projectiles, covers, debris and events of the focus world. */
export function pushScene(f: Frame, w: World) {
  const matchId = w.matchId;
  for (const p of w.projectiles) f.projectiles.push({ id: p.id, matchId, team: p.owner.team, kind: p.kind, x: p.x, y: p.y, vx: p.vx, vy: p.vy });
  for (const c of w.covers) f.covers.push({ id: c.id, matchId, x: c.box.x, y: c.box.y, w: 2 * c.box.hw, h: 2 * c.box.hh, angle: Math.atan2(c.box.s, c.box.c), hpRatio: c.hp / COVER_HP });
  for (const d of w.debris) {
    const t = d.body.translation();
    f.debris.push({ id: d.id, matchId, team: d.team, moduleId: d.moduleId, x: t.x, y: t.y, angle: d.body.rotation(), alpha: Math.min(1, (DEBRIS_TICKS - d.age) / 120) });
  }
  f.events.push(...w.events);
}
