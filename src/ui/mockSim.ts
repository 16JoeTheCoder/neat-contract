// Stand-in for the worker-backed sim, for /?mock=1. Looks alive; obeys no real physics.
import { ACTION_IDS, SENSOR_IDS, compileGenome } from '../shared/brain';
import { COVER_SPAWNS, PRESETS, SOCKETS, computeBlueprintStats, moduleAt, socketAnchor, standHeight, weaponPivot } from '../shared/catalog';
import type {
  ManualInputState, MechBlueprint, MechSnapshot, ProjectileSnapshot, SerializedGenome, ShowdownTelemetry,
  SimControllerAPI, SimEvent, SimSnapshot, SocketType,
} from '../shared/contracts';
import { createRng } from '../shared/rng';

const DT = 1 / 60;

function mockGenome(): SerializedGenome {
  const rng = createRng(7);
  const nodes: SerializedGenome['nodes'] = [
    ...SENSOR_IDS.map((uuid, id) => ({ id, type: 'in' as const, uuid, bias: 0 })),
    ...ACTION_IDS.map((uuid, i) => ({ id: 20 + i, type: 'out' as const, uuid, bias: rng.range(-0.5, 0.5) })),
    ...[25, 26, 27, 28].map((id) => ({ id, type: 'hidden' as const, bias: rng.range(-0.5, 0.5) })),
  ];
  const conns: SerializedGenome['conns'] = [];
  const link = (inId: number, outId: number) => conns.push({ innov: conns.length, inId, outId, weight: rng.range(-2, 2), enabled: true });
  for (let i = 0; i < 20; i++) link(i, rng.next() < 0.5 ? 25 + rng.int(4) : 20 + rng.int(5));
  for (let h = 25; h < 29; h++) { link(h, 20 + rng.int(5)); link(h, 20 + rng.int(5)); }
  return { version: 1, id: 'mock-42', archetype: 'soldier', generation: 42, fitness: 188, nodes, conns };
}

export function createMockSim(): SimControllerAPI {
  const rng = createRng(1);
  const settings: SimSnapshot['settings'] = {
    paused: false, popSize: 32, autoTrain: false, showdownBudget: 120000, ghostReady: false,
    doctrine: ['BALANCED', 'SNIPER'], blueprints: [PRESETS.soldier, PRESETS.heavy],
  };
  let genome = mockGenome(), brain = compileGenome(genome);
  let tick = 0, speed: SimSnapshot['speed'] = 1, mode: SimSnapshot['mode'] = 'SHOWDOWN_2C';
  let generation = 42, stage: SimSnapshot['curriculumStage'] = 3, selected = 1, focusMatch = 0, pilotId = 0, pilotTicks = 0, nextId = 1;
  let manual: ManualInputState | null = null;
  const history = Array.from({ length: 30 }, (_, i) => 40 + i * 4 + rng.range(-12, 12));
  const sd: ShowdownTelemetry = {
    budgetPerSide: 120000, round: 4, teamACount: 2, teamBCount: 1, teamAAlive: 2, teamBAlive: 1,
    teamAWins: 2, teamBWins: 1, draws: 0, teamAUnspent: 0, teamBUnspent: 0,
    teamACostPerKill: 31000, teamBCostPerKill: 94000, teamALimbsLost: 2, teamBLimbsLost: 3,
    teamANodeEfficiency: 12, teamBNodeEfficiency: 9,
  };
  let mechs: MechSnapshot[] = [];
  let projectiles: ProjectileSnapshot[] = [];
  let debris: SimSnapshot['debris'] = [];
  let events: SimEvent[] = [];
  const cooldown = new Map<number, number>();

  const bpOf = (m: MechSnapshot) => settings.blueprints[m.team % 2];

  function makeMech(team: 0 | 1, matchId: number, x: number): MechSnapshot {
    const bp = settings.blueprints[team];
    return {
      id: nextId++, matchId, team, name: bp.name, blueprintId: bp.id, tuning: bp.tuning,
      x, y: standHeight(bp), vx: 0, vy: 0, grounded: true, angle: 0, facing: team ? -1 : 1, aimAngle: team ? Math.PI : 0,
      hpRatio: 1, heatRatio: 0, overheated: false, isAlive: true, isCrawlingWreck: false, isManualPilot: false, isSelected: false,
      thrustIntensity: 0, muzzleFlash: 0, shotsFired: 0, fitness: 0, generation,
      modules: SOCKETS.map((socket) => ({ socket, moduleId: moduleAt(bp, socket).id, x, y: 0, angle: 0, hpRatio: 1, attached: true })),
    };
  }

  function spawn() {
    nextId = 1;
    mechs = [makeMech(0, 0, 23), makeMech(1, 0, 41)];
    for (let i = 1; i < settings.popSize; i++) mechs.push(makeMech(0, i, rng.range(8, 36)));
    projectiles = [];
    debris = [];
    selected = 1;
    focusMatch = 0;
    pilotId = 0;
  }

  function damage(m: MechSnapshot, socket: SocketType, amount: number) {
    const pose = m.modules.find((p) => p.socket === socket)!;
    if (!m.isAlive || !pose.attached) return;
    const bp = bpOf(m), max = moduleAt(bp, socket).hp;
    pose.hpRatio = Math.max(0, pose.hpRatio - amount / max);
    m.hpRatio = Math.max(0, m.hpRatio - amount / computeBlueprintStats(bp).totalHp);
    if (pose.hpRatio > 0) return;
    pose.attached = false;
    if (socket === 'torso') {
      m.isAlive = false;
      m.hpRatio = 0;
      events.push({ type: 'explode', matchId: m.matchId, tick, x: m.x, y: m.y });
      if (m.matchId === 0) { if (m.team) sd.teamAWins++; else sd.teamBWins++; sd.round++; }
    } else {
      if (socket === 'legs') m.isCrawlingWreck = true;
      if (m.team) sd.teamBLimbsLost++; else sd.teamALimbsLost++;
      debris.push({ id: tick * 10 + debris.length, matchId: m.matchId, team: m.team, moduleId: pose.moduleId, x: m.x - m.facing, y: m.y, angle: 0, alpha: 1 });
      if (debris.length > 12) debris.shift();
      events.push({ type: 'shear', matchId: m.matchId, tick, x: pose.x, y: pose.y });
    }
  }

  function step() {
    tick++;
    const t = tick * DT;
    if (tick % 900 === 0) {
      generation++;
      history.push(history[history.length - 1] + rng.range(-8, 14));
      if (history.length > 40) history.shift();
      if (tick % 3600 === 0 && stage < 4) stage++;
    }
    for (const m of mechs) {
      if (!m.isAlive) continue;
      const bp = bpOf(m), enemy = mechs.find((e) => e.matchId === 0 && e.team !== m.team)!;
      const home = m.matchId ? 8 + ((m.id * 7) % 30) : m.team ? 41 : 23;
      const piloted = m.id === pilotId;
      const target = piloted && manual ? { x: manual.aimWorldX, y: manual.aimWorldY } : enemy;
      const speedX = piloted ? (manual?.moveX ?? 0) * 8 : (home + 3 * Math.sin(t * 0.7 + m.id) - m.x) * 1.5;
      m.vx = m.isCrawlingWreck ? 0 : speedX;
      m.x = Math.max(2, Math.min(62, m.x + m.vx * DT));
      const lift = piloted ? !!manual?.thrust : Math.sin(t * 0.9 + m.id * 2) > 0.93;
      if (lift && m.grounded && !m.isCrawlingWreck) m.vy = 9;
      m.vy -= 18 * DT;
      m.y += m.vy * DT;
      const floor = m.isCrawlingWreck ? moduleAt(bp, 'torso').halfH : standHeight(bp);
      if (m.y <= floor) { m.y = floor; m.vy = 0; }
      m.grounded = m.y === floor;
      m.thrustIntensity = m.grounded ? 0 : 0.8;
      m.facing = target.x >= m.x ? 1 : -1;
      m.aimAngle = Math.atan2(target.y - m.y, target.x - m.x);
      m.heatRatio = Math.max(0, m.heatRatio - 0.2 * DT);
      if (m.overheated && m.heatRatio < 0.5) m.overheated = false;
      m.muzzleFlash = Math.max(0, m.muzzleFlash - 6 * DT);

      const wpn = moduleAt(bp, 'weapon');
      const cd = (cooldown.get(m.id) ?? 0) - DT;
      cooldown.set(m.id, cd);
      const trigger = piloted ? !!manual?.fire : Math.sin(t * 1.3 + m.id) > -0.2;
      if (trigger && cd <= 0 && !m.overheated && m.modules[3].attached) {
        cooldown.set(m.id, 1 / wpn.fireRate!);
        m.muzzleFlash = 1;
        m.shotsFired++;
        m.heatRatio = Math.min(1, m.heatRatio + wpn.heatPerShot! / 100);
        m.overheated = m.heatRatio >= 1;
        const p = weaponPivot(bp, m.facing), c = Math.cos(m.aimAngle), s = Math.sin(m.aimAngle), len = 2 * wpn.halfW;
        const x = m.x + p.x + c * len, y = m.y + p.y + s * len, v = wpn.projSpeed ?? 30;
        if (m.matchId === 0 && projectiles.length < 60) {
          projectiles.push({ id: tick * 100 + m.id, matchId: 0, team: m.team, kind: wpn.weaponKind!, x, y, vx: c * v, vy: s * v + rng.range(-1.5, 1.5) });
          events.push({ type: 'fire', matchId: 0, tick, x, y, kind: wpn.weaponKind });
        }
      }
      for (const pose of m.modules) {
        const a = socketAnchor(bp, pose.socket, m.facing);
        pose.x = m.x + a.x;
        pose.y = m.y + a.y;
        if (pose.socket === 'weapon') pose.angle = m.aimAngle;
      }
      m.fitness += rng.next() * 0.05;
    }

    projectiles = projectiles.filter((p) => {
      p.x += p.vx * DT;
      p.y += p.vy * DT;
      const hit = mechs.find((m) => m.matchId === 0 && m.team !== p.team && m.isAlive && Math.abs(m.x - p.x) < 1 && Math.abs(m.y - p.y) < 2.2);
      if (!hit) return p.x > 0 && p.x < 64 && p.y > 0 && p.y < 28;
      events.push({ type: 'hit', matchId: 0, tick, x: p.x, y: p.y, kind: p.kind });
      const roll = rng.next();
      damage(hit, roll < 0.55 ? 'torso' : SOCKETS[1 + rng.int(4)], p.kind === 'railgun' ? 40 : 7);
      return false;
    });
    for (const d of debris) if (d.y > 0.4) { d.y -= 6 * DT; d.angle += 2 * DT; }
    if (mechs.some((m) => m.matchId === 0 && !m.isAlive) && tick % 180 === 0) spawn();
    if (pilotId && ++pilotTicks > 300) settings.ghostReady = true;
  }

  function snapshot(): SimSnapshot {
    for (const m of mechs) {
      m.isSelected = m.id === selected;
      m.isManualPilot = m.id === pilotId;
    }
    const activations: Record<number, number> = {};
    const me = mechs.find((m) => m.id === selected) ?? mechs[0];
    const input = Float32Array.from(SENSOR_IDS, (_, i) => Math.sin(tick * 0.02 * (1 + (i % 5) * 0.3) + i + me.id));
    const buffer = new Float32Array(brain.nodeIds.length);
    brain.forward(input, new Float32Array(ACTION_IDS.length), buffer);
    brain.nodeIds.forEach((id, i) => { activations[id] = buffer[i]; });
    const cost = (i: 0 | 1) => computeBlueprintStats(settings.blueprints[i]).totalCost;
    Object.assign(sd, {
      budgetPerSide: settings.showdownBudget,
      teamAUnspent: settings.showdownBudget % cost(0),
      teamBUnspent: settings.showdownBudget % cost(1),
    });
    return {
      tick, simTimeSec: tick * DT, speed, actualSpeed: speed === 10 ? 7.8 : speed, mode, curriculumStage: stage, generation,
      peakFitness: history[history.length - 1], avgFitness: history[history.length - 1] * 0.55, fitnessHistory: history.slice(),
      focusMatchId: focusMatch, mechs, projectiles, debris, events,
      covers: COVER_SPAWNS.map((c, i) => ({ id: i, matchId: focusMatch, x: c.x, y: c.y, w: c.hw * 2, h: c.hh * 2, angle: 0, hpRatio: 1 - (i % 3) * 0.3 })),
      isMock: true, nonFiniteCount: 0, settings: { ...settings },
      selectedBrain: { genome, nodeActivations: activations },
      showdown: mode === 'SHOWDOWN_2C' ? { ...sd } : undefined,
    };
  }

  spawn();
  for (let i = 0; i < 90; i++) step();
  events = [];
  let current = snapshot();
  const publish = () => { current = snapshot(); };
  setInterval(() => {
    if (settings.paused) return;
    events = [];
    for (let i = 0; i < speed * 2; i++) step();
    publish();
  }, 1000 / 30);

  // Settings changes show at once, also while paused.
  const change = () => { events = []; publish(); };

  return {
    setSpeed(s) { speed = s; change(); },
    setPaused(p) { settings.paused = p; change(); },
    setMode(m) { mode = m; settings.autoTrain = false; change(); },
    setPopSize(n) { settings.popSize = n; spawn(); change(); },
    setDoctrine(team, d) { const next: SimSnapshot['settings']['doctrine'] = [...settings.doctrine]; next[team] = d; settings.doctrine = next; change(); },
    selectMech(id) {
      selected = id ?? 0;
      focusMatch = mechs.find((m) => m.id === id)?.matchId ?? 0;
      change();
    },
    toggleManualPilot() {
      pilotId = pilotId ? 0 : mechs.find((m) => m.id === selected && m.isAlive)?.id ?? mechs[0].id;
      manual = null;
      change();
    },
    setManualInput(i) { manual = i; },
    deployBlueprint(team, bp: MechBlueprint) {
      const st = computeBlueprintStats(bp);
      if (!st.isValid) return { ok: false, reason: 'Over limit' };
      const next: SimSnapshot['settings']['blueprints'] = [...settings.blueprints];
      next[team] = bp;
      settings.blueprints = next;
      spawn();
      change();
      return { ok: true };
    },
    setShowdownBudget(budget) {
      const min = Math.min(...settings.blueprints.map((b) => computeBlueprintStats(b).totalCost));
      if (!(budget >= min)) return { ok: false, reason: `Minimum $${min.toLocaleString('en-US')}` };
      settings.showdownBudget = budget;
      change();
      return { ok: true };
    },
    triggerAutoTrain(enabled) { settings.autoTrain = enabled; if (enabled) mode = 'TARGET_DRILL'; change(); },
    exportSelectedGenome: () => genome,
    importGenome(_team, g) { genome = g; brain = compileGenome(g); change(); },
    getSnapshot: () => current,
    debugDamage(mechId, socket, amount) {
      const m = mechs.find((x) => x.id === mechId);
      if (m) { damage(m, socket, amount); publish(); }
    },
  };
}
