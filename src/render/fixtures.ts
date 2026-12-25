// Gallery-only snapshots: a tiny kinematic stand-in for the sim.
import { PRESETS, getModule, moduleAt, modulesFor, socketKey, standHeight, COVER_SPAWNS, computeBlueprintStats } from '../shared/catalog';
import type { MechBlueprint, MechSnapshot, ProjectileSnapshot, SimEvent, SimSnapshot, SocketType } from '../shared/contracts';

export type View = 'modules' | 'presets' | 'walk' | 'crowd' | 'duel';
export interface Label { x: number; y: number; text: string }
export interface Gallery { snap(): SimSnapshot; step(dt: number): void; view: [number, number, number] | null; labels: Label[] }

interface Actor {
  m: MechSnapshot; bp: MechBlueprint;
  lo: number; hi: number; dir: number; offset: number; base: number;
  walk: boolean; jump: number; shoot: boolean; foe?: Actor; cool: number; t: number;
}

let nextId = 1;
function actor(bp: MechBlueprint, x: number, o: Partial<Actor> & { team?: number; facing?: 1 | -1; base?: number; matchId?: number } = {}): Actor {
  const base = o.base ?? 0, facing = o.facing ?? 1;
  const m: MechSnapshot = {
    id: nextId++, matchId: o.matchId ?? 0, team: o.team ?? 0, name: bp.name, blueprintId: bp.id, tuning: bp.tuning,
    x, y: base + standHeight(bp), vx: 0, vy: 0, grounded: true, angle: 0, facing, aimAngle: facing === 1 ? 0 : Math.PI,
    hpRatio: 0.8, heatRatio: 0, overheated: false, isAlive: true, isCrawlingWreck: false, isManualPilot: false, isSelected: false,
    thrustIntensity: 0, muzzleFlash: 0, shotsFired: 0, fitness: 0, generation: 0,
    modules: (['torso', 'legs', 'thruster', 'weapon', 'sensor'] as const).map((socket) => ({ socket, moduleId: moduleAt(bp, socket).id, x: 0, y: 0, angle: 0, hpRatio: 1, attached: true })),
  };
  return { m, bp, lo: o.lo ?? x, hi: o.hi ?? x, dir: o.dir ?? facing, offset: o.offset ?? 0, base, walk: !!o.walk, jump: o.jump ?? 0, shoot: !!o.shoot, cool: 0.4 + (nextId % 7) * 0.11, t: o.offset ?? 0 };
}

const variant = (bp: MechBlueprint, socket: SocketType, id: string): MechBlueprint => ({ ...bp, [socketKey(socket)]: id });

export function makeGallery(view: View, solidCrowd: boolean): Gallery {
  const actors: Actor[] = [], labels: Label[] = [];
  let projectiles: (ProjectileSnapshot & { life: number })[] = [];
  let events: SimEvent[] = [];
  let tick = 0, time = 0, pid = 1;
  let camera: Gallery['view'] = null;
  let focus = 0;

  if (view === 'modules') {
    const list = (['torso', 'legs', 'thruster', 'weapon', 'sensor'] as const).flatMap((s) => modulesFor(s).map((mod) => [s, mod.id] as const));
    for (const team of [0, 1]) {
      list.forEach(([socket, id], i) => {
        const x = 13.5 + (i % 8) * 5.3, base = 21 - (Math.floor(i / 8) + team * 2) * 6.6;
        actors.push(actor(variant(PRESETS.soldier, socket, id), x, { team, base }));
        labels.push({ x, y: base - 0.45, text: getModule(id).label });
      });
    }
    camera = [1.45, 32, 12.6];
  } else if (view === 'presets') {
    const rows: [string, number][] = [['STOCK', 1], ['MIN 0.5', 0.5], ['MAX 1.5', 1.5]];
    rows.forEach(([name, v], r) => {
      Object.values(PRESETS).forEach((preset, i) => {
        const bp = r ? { ...preset, tuning: { armorPlating: v, thrusterOutput: v, weaponOverclock: v } } : preset;
        for (const team of [0, 1]) {
          const x = 14 + i * 13 + team * 6, base = 16.5 - r * 7.6;
          const a = actor(bp, x, { team, base, facing: team ? -1 : 1 });
          if (r) a.m.thrustIntensity = v / 1.5;
          actors.push(a);
        }
        const s = computeBlueprintStats(bp);
        labels.push({ x: 17 + i * 13, y: 16.5 - r * 7.6 - 0.5, text: `${preset.name} ${name} - ${s.totalMass.toFixed(1)}T ${s.totalHp.toFixed(0)}HP` });
      });
    });
    camera = [1.35, 32, 11.5];
  } else if (view === 'walk') {
    const rows: [MechBlueprint, number, number][] = [[PRESETS.soldier, 4, 22], [PRESETS.heavy, 27, 41], [PRESETS.flying, 46, 60]];
    rows.forEach(([bp, lo, hi], i) => {
      actors.push(actor(bp, lo + 2, { team: i % 2, lo, hi, walk: true, jump: 4.5, shoot: true, offset: i * 1.3 }));
      labels.push({ x: (lo + hi) / 2, y: -0.9, text: moduleAt(bp, 'legs').label });
    });
    camera = [1.05, 32, 8];
  } else if (view === 'crowd') {
    const presets = Object.values(PRESETS);
    for (let i = 0; i < 32; i++) {
      const lo = 3 + (i % 16) * 3.1;
      actors.push(actor(presets[i % 3], lo + (i % 5), { team: i % 2, facing: i % 2 ? -1 : 1, matchId: solidCrowd ? 0 : i, lo, hi: lo + 11, walk: true, jump: 3 + (i % 5), shoot: true, offset: i * 0.37, base: i < 16 ? 0 : i % 4 === 0 ? 6.5 : 0 }));
    }
    camera = [1.3, 32, 9];
  } else {
    const a = actor(PRESETS.soldier, 25, { team: 0, lo: 23, hi: 27, walk: true, jump: 7, shoot: true });
    const b = actor(PRESETS.heavy, 41, { team: 1, facing: -1, lo: 38, hi: 43, walk: true, shoot: true, offset: 2, dir: -1 });
    a.foe = b; b.foe = a;
    a.m.hpRatio = 0.62; b.m.hpRatio = 0.86;
    const g = actor(PRESETS.soldier, 40, { team: 0, base: 6.5, matchId: 1, facing: -1, lo: 38.5, hi: 47, walk: true, dir: -1 });
    actors.push(a, b, g);
  }
  focus = view === 'crowd' && !solidCrowd ? 7 : 0;

  const fire = (a: Actor) => {
    const spec = moduleAt(a.bp, 'weapon'), m = a.m;
    const ang = m.aimAngle, c = Math.cos(ang), s = Math.sin(ang);
    const reach = moduleAt(a.bp, 'torso').halfW + 2 * spec.halfW;
    const x = m.x + c * reach, y = m.y + 0.1 + s * reach;
    m.shotsFired++;
    const foe = a.foe?.m;
    const dist = foe ? Math.max(1, Math.abs(foe.x - x) - 0.8) : 14;
    const x2 = x + c * dist, y2 = y + s * dist;
    events.push({ type: 'fire', matchId: m.matchId, tick, x, y, x2, y2, kind: spec.weaponKind });
    if (spec.weaponKind === 'railgun') { if (foe) events.push({ type: 'hit', matchId: m.matchId, tick, x: x2, y: y2, kind: 'railgun' }); }
    else if (spec.weaponKind !== 'blade') {
      projectiles.push({ id: pid++, matchId: m.matchId, team: m.team, kind: spec.weaponKind!, x, y, vx: c * spec.projSpeed!, vy: s * spec.projSpeed!, life: dist / spec.projSpeed! });
    }
  };

  const step = (dt: number) => {
    tick++; time += dt;
    for (const a of actors) {
      const m = a.m, legs = moduleAt(a.bp, 'legs');
      a.t += dt;
      const stand = a.base + standHeight(a.bp);
      if (a.walk) {
        if (m.x > a.hi) a.dir = -1;
        if (m.x < a.lo) a.dir = 1;
        const pause = a.t % 9 > 7.6;
        const target = pause ? 0 : a.dir * legs.walkSpeed! * (view === 'duel' && m.team === 0 ? 0.6 : 1);
        m.vx += Math.max(-30 * dt, Math.min(30 * dt, target - m.vx));
        m.x += m.vx * dt;
        if (!a.foe && view !== 'duel') m.facing = m.vx >= 0 ? 1 : -1;
      }
      if (a.jump && m.grounded && Math.floor(a.t / a.jump) !== Math.floor((a.t - dt) / a.jump)) { m.vy = 9.5; m.grounded = false; }
      if (!m.grounded) {
        m.vy -= 18 * dt; m.y += m.vy * dt;
        m.thrustIntensity = m.vy > -2 ? 1 : 0;
        if (m.y <= stand) { m.y = stand; m.vy = 0; m.grounded = true; }
      } else if (a.walk) m.thrustIntensity = 0;
      if (a.foe) {
        m.facing = a.foe.m.x > m.x ? 1 : -1;
        const want = Math.atan2(a.foe.m.y - m.y, a.foe.m.x - m.x);
        m.aimAngle += Math.atan2(Math.sin(want - m.aimAngle), Math.cos(want - m.aimAngle)) * Math.min(1, dt * 8);
      } else m.aimAngle = (m.facing === 1 ? 0 : Math.PI) + Math.sin(a.t * 1.4) * 0.3;
      if (a.shoot) {
        a.cool -= dt;
        if (a.cool <= 0) { const spec = moduleAt(a.bp, 'weapon'); a.cool = 1 / spec.fireRate!; if (a.t % 6 < 4.2) fire(a); }
      }
    }
    projectiles = projectiles.filter((p) => {
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.life <= 0) events.push({ type: 'hit', matchId: p.matchId, tick, x: p.x, y: p.y, kind: p.kind });
      return p.life > 0;
    });
  };

  const covers = view === 'duel' || view === 'walk' ? [{ id: 1, matchId: 0, x: view === 'duel' ? 32 : 24.4, y: 0.8, w: COVER_SPAWNS[0].hw * 2, h: COVER_SPAWNS[0].hh * 2, angle: 0, hpRatio: view === 'duel' ? 0.8 : 0.3 }] : [];

  return {
    view: camera, labels, step,
    snap() {
      const out: SimSnapshot = {
        tick, simTimeSec: time, speed: 1, actualSpeed: 1, mode: 'SHOWDOWN_2C', curriculumStage: 1, generation: 0, peakFitness: 0, avgFitness: 0, fitnessHistory: [],
        focusMatchId: focus, mechs: actors.map((a) => ({ ...a.m })), projectiles: projectiles.map((p) => ({ ...p })), covers, debris: [], events, isMock: true, nonFiniteCount: 0,
        settings: { paused: false, popSize: 32, autoTrain: false, showdownBudget: 0, ghostReady: false, doctrine: ['BALANCED', 'BALANCED'], blueprints: [PRESETS.soldier, PRESETS.heavy] },
      };
      events = [];
      return out;
    },
  };
}
