import { compileGenome, N_IN, N_OUT, type CompiledBrain } from '../shared/brain';
import type { ManualInputState } from '../shared/contracts';
import { fitness } from '../neat/fitness';
import { Arena } from './arena';
import { initPhysics, Match } from './env';
import type { Frame, FromWorker, Task, ToWorker } from './protocol';
import { senseMech } from './sense';
import { pushMech, pushScene } from './snapshot';
import type { Mech, World } from './world';

const GHOST_TICKS = 1800, SLICE_MS = 4;
const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

class Runner {
  match: Match;
  brain: CompiledBrain;
  input = new Float32Array(N_IN);
  output = new Float32Array(N_OUT);
  constructor(readonly task: Task) {
    this.match = new Match(Math.max(0, task.job.genomeIndex));
    this.brain = compileGenome(task.job.genome);
    this.match.reset(task.job.config);
  }
  get me() { return this.match.world.mechs[0]; }
  step() {
    this.match.sense(this.input);
    this.brain.forward(this.input, this.output);
    return this.match.step(this.output);
  }
  free() { this.match.world.free(); }
}

let gen = 0, live: Runner[] = [], arena: Arena | null = null;
let queue: Task[] = [], job: Runner | null = null;
let detached: Runner | null = null;   // piloted (or formerly piloted) match, outside the generation
let pilotId: number | null = null, manual: ManualInputState | null = null;
let ghost: number[] = [], nonFinite = 0, scratch = new Float32Array(0);

const channel = new MessageChannel();
channel.port1.onmessage = background;

/** Runs headless evaluations in short slices so step messages stay responsive. */
function background() {
  const end = performance.now() + SLICE_MS;
  while (performance.now() < end) {
    if (!job) { const next = queue.shift(); if (!next) return; job = new Runner(next); }
    let over = false;
    for (let i = 0; i < 30 && !over; i++) over = job.step();
    if (over) {
      nonFinite += job.match.world.nonFinite;
      post({ t: 'result', gen, slot: job.task.slot, result: job.match.result() });
      job.free(); job = null;
    }
  }
  channel.port2.postMessage(0);
}

function load(m: Extract<ToWorker, { t: 'load' }>) {
  for (const r of live) r.free();
  job?.free(); job = null;
  if (detached && pilotId === null) { detached.free(); detached = null; }
  gen = m.gen; live = m.live.map((t) => new Runner(t)); queue = m.background;
  channel.port2.postMessage(0);
}

function setPilot(id: number | null) {
  if (pilotId !== null) {
    const m = findMech(pilotId)?.[1];
    if (m) m.manual = null;
    if (ghost.length >= 60 * N_OUT) { const frames = Float32Array.from(ghost); post({ t: 'ghost', frames }, [frames.buffer]); }
  }
  pilotId = null; ghost = [];
  if (id === null) return;
  const i = live.findIndex((r) => r.me.id === id && !r.match.over);
  if (i >= 0) {
    detached?.free();
    [detached] = live.splice(i, 1);
    post({ t: 'result', gen, slot: detached.task.slot, result: detached.match.result() });
  } else if (!findMech(id)?.[1].alive) return;
  pilotId = id;
}

function findMech(id: number): [World, Mech] | null {
  for (const w of [arena?.world, detached?.match.world, ...live.map((r) => r.match.world)]) {
    const m = w?.mechs.find((x) => x.id === id);
    if (m) return [w!, m];
  }
  return null;
}

/** Applies pilot input for one tick and records it in the action frame for ghost sparring. */
function drive() {
  const hit = pilotId === null ? null : findMech(pilotId);
  if (!hit || !manual) return;
  const [w, m] = hit;
  if (!m.alive) { setPilot(null); post({ t: 'pilotEnded' }); return; }
  m.manual = manual;
  const aim = Math.atan2(manual.aimWorldY - w.pivotY(m), manual.aimWorldX - w.pivotX(m));
  const off = Math.atan2(Math.sin(aim - w.baseAim(m)), Math.cos(aim - w.baseAim(m)));
  ghost.push(manual.moveX * m.facing, manual.thrust ? 1 : -1, Math.max(-1, Math.min(1, (off * m.facing) / 0.45)), manual.fire ? 1 : -1, manual.dash ? 1 : -1);
  if (ghost.length > GHOST_TICKS * N_OUT) ghost.splice(0, N_OUT);
}

function advance(m: Extract<ToWorker, { t: 'step' }>) {
  manual = m.manual;
  const focusWorld = (detached?.match.matchId === m.focus ? detached : live.find((r) => r.match.matchId === m.focus))?.match.world;
  const f: Frame = { t: 'frame', gen, mechs: [], projectiles: [], covers: [], debris: [], events: [], over: [], nonFinite, brain: null };
  nonFinite = 0;

  const arenaTicks = pilotId === null ? m.n : m.pilotN;
  if (arena) for (let i = 0; i < arenaTicks; i++) {
    const round = arena.world;
    drive();
    arena.step();
    if (arena.world !== round) f.nonFinite += round.nonFinite;
  }
  for (const r of live) {
    for (let i = 0; i < m.n && !r.match.over; i++) {
      if (!r.step()) continue;
      f.nonFinite += r.match.world.nonFinite;
      post({ t: 'result', gen, slot: r.task.slot, result: r.match.result() });
    }
  }
  if (detached) {
    const n = pilotId === null ? m.n : m.pilotN;
    for (let i = 0; i < n; i++) {
      drive();
      const d: Runner = detached;
      if (pilotId === null && d.match.over) break;
      d.match.over = false; // no timeout while piloted
      d.step();
      if (!d.match.world.mechs[0].alive) drive();
    }
  }

  const add = (w: World, mechs: Mech[], r: Runner | null) => {
    for (const x of mechs) {
      const selected = x.id === m.selected;
      pushMech(f, w, x, {
        selected, pilot: x.id === pilotId, generation: r?.task.job.genome.generation ?? 0,
        fitness: r && x.index === 0 ? fitness(r.match.result(), r.task.job.config.learner.doctrine) : 0,
      });
      if (x.id === m.brain) f.brain = activations(w, x, r);
    }
  };
  if (arena) add(arena.world, arena.world.mechs, null);
  for (const r of detached ? [...live, detached] : live) {
    if (r !== detached && r.match.matchId === detached?.match.matchId) continue;
    const w = r.match.world;
    add(w, w === focusWorld ? w.mechs : [w.mechs[0]], r);
    if (r.match.over || !w.mechs[0].alive) f.over.push(r.match.matchId);
  }
  const scene = arena ? arena.world : focusWorld;
  if (scene) pushScene(f, scene);
  if (arena) f.showdown = arena.telemetry();
  post(f); // copies, so events can be cleared now
  if (arena) arena.world.events.length = 0;
  for (const r of live) r.match.world.events.length = 0;
  if (detached) detached.match.world.events.length = 0;
}

function activations(w: World, m: Mech, r: Runner | null): Frame['brain'] {
  const genome = r ? r.task.job.genome : arena!.genomeOf(m), brain = r ? r.brain : arena!.brainOf(m);
  if (!genome || !brain || (r && m.index !== 0)) return null;
  if (scratch.length !== brain.nodeIds.length) scratch = new Float32Array(brain.nodeIds.length);
  const input = new Float32Array(N_IN);
  if (m.alive) senseMech(w, m, input);
  brain.forward(input, new Float32Array(N_OUT), scratch);
  return { mechId: m.id, genome, nodeIds: brain.nodeIds, activations: scratch };
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  switch (m.t) {
    case 'load': load(m); break;
    case 'arena':
      if (pilotId !== null) { setPilot(null); post({ t: 'pilotEnded' }); }
      arena?.free(); arena = m.setup && new Arena(m.setup); break;
    case 'step': advance(m); break;
    case 'pilot': setPilot(m.mechId); break;
    case 'damage': {
      const hit = findMech(m.mechId);
      if (hit) hit[0].damage(null, hit[1], hit[1].parts[m.socket], m.amount, 1);
    }
  }
};
await initPhysics();
post({ t: 'ready' });
