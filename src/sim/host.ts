import { archetypeOf, computeBlueprintStats, PRESETS } from '../shared/catalog';
import { validateGenome } from '../shared/brain';
import type {
  ArenaMode, CurriculumStage, DoctrinePreset, ManualInputState, MechBlueprint, SerializedGenome, SimControllerAPI, SimSnapshot, SimSpeed, SocketType,
} from '../shared/contracts';
import { MAX_UNITS_PER_SIDE } from '../shared/contracts';
import type { MatchResult } from '../shared/match';
import type { EvalJob, TrainerConfig } from '../shared/trainer';
import { createTrainer } from '../neat';
import { ARENA_MATCH_ID } from './arena';
import type { ArenaSetup, Frame, FromWorker, Task, ToWorker } from './protocol';

const RUN_SEED = 20261225, STORE_KEY = 'neat-mech/champions/v1', SAVE_MS = 5000, REFOCUS_TICKS = 45;
const EXHIBITIONS: ArenaMode[] = ['SHOWDOWN_2C', 'FFA', 'SQUAD_RVB'];
const STAGE_MODE: Record<CurriculumStage, ArenaMode> = { 1: 'TARGET_DRILL', 2: 'DODGE_DRILL', 3: 'SHOWDOWN_2C', 4: 'SHOWDOWN_2C' };
const copyBp = (b: MechBlueprint): MechBlueprint => ({ ...b, tuning: { ...b.tuning } });

export async function createSim(): Promise<SimControllerAPI> {
  const size = Math.max(1, (navigator.hardwareConcurrency || 2) - 1);
  const workers = Array.from({ length: size }, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
  await Promise.all(workers.map((w) => new Promise<void>((ok, bad) => { w.onmessage = () => ok(); w.onerror = (e) => bad(new Error(e.message)); })));

  const settings: SimSnapshot['settings'] = {
    paused: false, popSize: 32, autoTrain: true, showdownBudget: 120000, ghostReady: false,
    doctrine: [PRESETS.soldier.doctrine, PRESETS.heavy.doctrine], blueprints: [copyBp(PRESETS.soldier), copyBp(PRESETS.heavy)],
  };
  let speed: SimSpeed = 1, mode: ArenaMode = 'TARGET_DRILL', ghost: Float32Array | undefined;
  const trainerConfig = (): TrainerConfig => ({
    runSeed: RUN_SEED, popSize: settings.popSize, learner: settings.blueprints[0], opponent: settings.blueprints[1], ghost,
    mode: settings.autoTrain ? 'curriculum' : mode === 'DODGE_DRILL' ? 'DODGE_DRILL' : mode === 'GHOST_SPAR' ? 'GHOST' : 'TARGET_DRILL',
  });
  const trainer = createTrainer(trainerConfig());
  for (const [key, g] of Object.entries(await loadChampions())) trainer.seedChampion(key, g);

  let gen = 0, jobs: EvalJob[] = [], results: (MatchResult | undefined)[] = [], missing = 0;
  let exhibition = false, rounds = 0;
  let focus = 0, selected: number | null = null, pilot: number | null = null, manual: ManualInputState | null = null;
  let over = new Set<number>(), focusOverFor = 0;
  let tick = 0, debt = 0, pilotDebt = 0, waiting = 0, sentTicks = 0, last = performance.now(), nonFinite = 0, savedAt = 0;
  let actual = 1, meterTicks = 0, meterAt = last;
  let frames: Frame[] = [];
  let snap: SimSnapshot = {
    tick: 0, simTimeSec: 0, speed, actualSpeed: 1, mode, curriculumStage: 1, generation: 1, peakFitness: 0, avgFitness: 0, fitnessHistory: [],
    focusMatchId: 0, mechs: [], projectiles: [], covers: [], debris: [], events: [], isMock: false, nonFiniteCount: 0, settings,
  };

  const send = (i: number, m: ToWorker) => workers[i].postMessage(m);
  const broadcast = (m: ToWorker) => workers.forEach((_, i) => send(i, m));
  const publish = () => { snap = { ...snap, settings: { ...settings } }; };

  function startGeneration() {
    trainer.configure(trainerConfig());
    jobs = trainer.ask();
    results = new Array(jobs.length); missing = jobs.length; gen++;
    const live: Task[][] = workers.map(() => []), background: Task[][] = workers.map(() => []);
    jobs.forEach((job, slot) => {
      if (job.kind === 'eval' && job.matchIndex === 0) live[job.genomeIndex % size].push({ slot, job });
      else background[slot % size].push({ slot, job });
    });
    workers.forEach((_, i) => send(i, { t: 'load', gen, live: live[i], background: background[i] }));
    if (settings.autoTrain) mode = STAGE_MODE[trainer.stats().stage];
    if (pilot === null) { tick = 0; focus = Math.min(focus, settings.popSize - 1); selected = selected === null ? null : focus * 100; }
    over = new Set(); focusOverFor = 0;
  }

  function startExhibition() {
    const [a, b] = settings.blueprints, cost = [a, b].map((x) => computeBlueprintStats(x).totalCost);
    const pop = Math.min(MAX_UNITS_PER_SIDE, settings.popSize / 2);
    settings.showdownBudget = Math.max(settings.showdownBudget, ...cost);
    const counts = mode === 'SHOWDOWN_2C' ? cost.map((c) => Math.min(MAX_UNITS_PER_SIDE, Math.floor(settings.showdownBudget / c))) : [pop, pop];
    const setup: ArenaSetup = {
      kind: mode as ArenaSetup['kind'], seed: RUN_SEED + ++rounds, blueprints: [a, b], budget: settings.showdownBudget,
      genomes: [trainer.champion(archetypeOf(a)), trainer.champion(archetypeOf(b))], counts: counts as [number, number],
    };
    gen++; jobs = []; missing = 0; over = new Set(); tick = 0;
    workers.forEach((_, i) => { send(i, { t: 'load', gen, live: [], background: [] }); send(i, { t: 'arena', setup: i ? null : setup }); });
    focus = ARENA_MATCH_ID; selected = null;
  }

  /** Applies mode, blueprint or doctrine changes at once; the interrupted generation is replayed. */
  function restart() {
    if (pilot !== null) { broadcast({ t: 'pilot', mechId: null }); pilot = null; }
    const was = exhibition;
    exhibition = !settings.autoTrain && EXHIBITIONS.includes(mode);
    if (exhibition) startExhibition();
    else {
      if (was) { broadcast({ t: 'arena', setup: null }); focus = 0; selected = null; }
      startGeneration();
    }
    debt = 0;
    publish();
  }

  function finishGeneration() {
    trainer.tell(results as MatchResult[]);
    const now = performance.now();
    if (now - savedAt > SAVE_MS) { savedAt = now; saveChampions(); }
    startGeneration();
  }

  function saveChampions() {
    const keep: Record<string, SerializedGenome> = {};
    for (const key of new Set([...Object.keys(PRESETS), ...settings.blueprints.map(archetypeOf)])) {
      const g = trainer.champion(key);
      if (g) keep[key] = g;
    }
    try { localStorage.setItem(STORE_KEY, JSON.stringify(keep)); } catch { /* storage full or blocked: keep playing */ }
  }

  function receive(e: MessageEvent<FromWorker>) {
    const m = e.data;
    if (m.t === 'frame') { frames.push(m); if (--waiting === 0) merge(); }
    else if (m.t === 'result') { if (m.gen === gen && !results[m.slot]) { results[m.slot] = m.result; missing--; } }
    else if (m.t === 'ghost') { ghost = m.frames; settings.ghostReady = true; publish(); if (mode === 'GHOST_SPAR' && !settings.autoTrain) trainer.configure(trainerConfig()); }
    else if (m.t === 'pilotEnded') { pilot = null; manual = null; }
  }

  function merge() {
    const current = frames.filter((f) => f.gen === gen), st = trainer.stats();
    for (const f of frames) nonFinite += f.nonFinite;
    frames = [];
    if (!current.length) return;
    tick += sentTicks;
    const mechs = current.flatMap((f) => f.mechs).sort((a, b) => a.id - b.id);
    for (const f of current) for (const id of f.over) over.add(id);
    const brain = current.find((f) => f.brain)?.brain, sd = current.find((f) => f.showdown)?.showdown;
    snap = {
      tick, simTimeSec: tick / 60, speed, actualSpeed: actual, mode, curriculumStage: st.stage, generation: st.generation,
      peakFitness: st.peakFitness, avgFitness: st.avgFitness, fitnessHistory: st.fitnessHistory, focusMatchId: focus, mechs,
      projectiles: current.flatMap((f) => f.projectiles), covers: current.flatMap((f) => f.covers), debris: current.flatMap((f) => f.debris),
      events: current.flatMap((f) => f.events), isMock: false, nonFiniteCount: nonFinite, settings: { ...settings },
      selectedBrain: brain ? { genome: brain.genome, nodeActivations: Object.fromEntries(Array.from(brain.nodeIds, (id, i) => [id, brain.activations[i]])) } : undefined,
      showdown: sd,
    };
    autoFocus();
  }

  /** When the watched match is over, move on to the best one still running. */
  function autoFocus() {
    if (exhibition || pilot !== null || !over.has(focus)) { focusOverFor = 0; return; }
    focusOverFor += sentTicks;
    if (focusOverFor < REFOCUS_TICKS * speed) return;
    const next = snap.mechs.filter((m) => m.id % 100 === 0 && m.isAlive && !over.has(m.matchId)).sort((a, b) => b.fitness - a.fitness)[0];
    if (next) { focus = next.matchId; if (selected !== null) selected = next.id; }
    focusOverFor = 0;
  }

  /** The mech whose brain is shown and which Tab takes over. */
  function subject(): number {
    if (selected !== null) return selected;
    if (pilot !== null) return pilot;
    return exhibition ? snap.mechs.find((m) => m.isAlive)?.id ?? -1 : focus * 100;
  }

  function pump(now: number) {
    requestAnimationFrame(pump);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (settings.paused) { meterAt = now; meterTicks = 0; return; }
    debt = Math.min(debt + dt * 60 * speed, Math.max(8, 4 * speed));
    pilotDebt = Math.min(pilotDebt + dt * 60, 8);
    if (now - meterAt > 500) { actual = Math.min(speed, meterTicks / 60 / ((now - meterAt) / 1000)); meterAt = now; meterTicks = 0; }
    if (waiting) return;
    if (!exhibition && missing === 0 && (pilot !== null || focusOverFor === 0 || over.size >= settings.popSize)) finishGeneration();
    const n = Math.floor(debt), pilotN = Math.floor(pilotDebt);
    if (n < 1 && pilotN < 1) return;
    debt -= n; pilotDebt -= pilotN; meterTicks += n;
    sentTicks = pilot === null ? n : pilotN;
    waiting = size;
    broadcast({ t: 'step', n, pilotN, focus, selected: selected ?? -1, brain: subject(), manual });
  }

  const api: SimControllerAPI = {
    setSpeed(s) { speed = s; debt = 0; actual = s; meterAt = performance.now(); meterTicks = 0; snap = { ...snap, speed, actualSpeed: s }; },
    setPaused(p) { settings.paused = p; publish(); },
    setMode(m) {
      if (m === 'GHOST_SPAR' && !settings.ghostReady) return;
      mode = m; settings.autoTrain = false; restart(); snap = { ...snap, mode };
    },
    setPopSize(n) { settings.popSize = n; if (exhibition) restart(); else publish(); },
    setDoctrine(team, d: DoctrinePreset) {
      settings.doctrine = team ? [settings.doctrine[0], d] : [d, settings.doctrine[1]];
      settings.blueprints[team] = { ...settings.blueprints[team], doctrine: d };
      restart();
    },
    selectMech(id) {
      selected = id;
      const m = snap.mechs.find((x) => x.id === id);
      if (m) { focus = m.matchId; focusOverFor = 0; }
    },
    toggleManualPilot() {
      if (pilot !== null) { pilot = null; manual = null; broadcast({ t: 'pilot', mechId: null }); return; }
      const m = snap.mechs.find((x) => x.id === subject());
      if (!m?.isAlive || (!exhibition && (m.id % 100 !== 0 || over.has(m.matchId)))) return;
      pilot = m.id; focus = m.matchId;
      manual = { moveX: 0, thrust: false, dash: false, fire: false, aimWorldX: m.x + 10 * m.facing, aimWorldY: m.y };
      broadcast({ t: 'pilot', mechId: pilot });
    },
    setManualInput(i) { if (pilot !== null) manual = { ...i }; },
    deployBlueprint(team, bp) {
      const st = computeBlueprintStats(bp);
      if (!st.isValid) return { ok: false, reason: st.totalMass > st.massCapacity ? 'Over mass' : 'Over power' };
      if (exhibition && mode === 'SHOWDOWN_2C' && st.totalCost > settings.showdownBudget) return { ok: false, reason: 'Over budget' };
      settings.blueprints = team ? [settings.blueprints[0], copyBp(bp)] : [copyBp(bp), settings.blueprints[1]];
      settings.doctrine = [settings.blueprints[0].doctrine, settings.blueprints[1].doctrine];
      restart();
      return { ok: true };
    },
    setShowdownBudget(budget) {
      const need = Math.max(...settings.blueprints.map((b) => computeBlueprintStats(b).totalCost));
      if (!Number.isFinite(budget) || budget < need) return { ok: false, reason: `Min $${need.toLocaleString('en-US')}` };
      settings.showdownBudget = Math.floor(budget);
      if (exhibition && mode === 'SHOWDOWN_2C') restart(); else publish();
      return { ok: true };
    },
    triggerAutoTrain(on) { if (on !== settings.autoTrain) { settings.autoTrain = on; restart(); snap = { ...snap, mode }; } },
    exportSelectedGenome: () => snap.selectedBrain?.genome ?? null,
    importGenome(team, g) {
      const ok = validateGenome(g);
      if (!ok) return;
      trainer.seedChampion(archetypeOf(settings.blueprints[team]), ok);
      restart();
    },
    getSnapshot: () => snap,
    debugDamage(mechId: number, socket: SocketType, amount: number) { broadcast({ t: 'damage', mechId, socket, amount }); },
  };

  for (const w of workers) { w.onmessage = receive; w.onerror = (e) => console.error('Sim worker failed:', e.message); }
  restart();
  requestAnimationFrame(pump);
  return api;
}

/** Saved champions win over the shipped ones; anything missing or invalid is skipped. */
async function loadChampions(): Promise<Record<string, SerializedGenome>> {
  const out: Record<string, SerializedGenome> = {};
  await Promise.all(Object.keys(PRESETS).map(async (key) => {
    try {
      const g = validateGenome(await (await fetch(`${import.meta.env.BASE_URL}genomes/${key}.genome.json`)).json());
      if (g) out[key] = g;
    } catch { /* not shipped: that archetype starts from random genomes */ }
  }));
  try {
    for (const [key, raw] of Object.entries(JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}'))) {
      const g = validateGenome(raw);
      if (g) out[key] = g;
    }
  } catch { /* corrupt or blocked storage */ }
  return out;
}
