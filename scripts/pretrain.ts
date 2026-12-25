import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { createFakeEnv } from '../src/neat/fakeEnv';
import { createTrainer } from '../src/neat';
import { fitness } from '../src/neat/fitness';
import { runMatch } from '../src/neat/runMatch';
import { testSeed, TESTS } from '../src/neat/jobs';
import { PRESETS, type PresetId } from '../src/shared/catalog';
import type { SerializedGenome } from '../src/shared/contracts';
import type { MatchConfig, MatchResult } from '../src/shared/match';
import type { EvalJob } from '../src/shared/trainer';
import { createMatchEnv } from '../src/sim/env';

const RUN_SEED = 1;
const DRILL_ONLY = 5;
const CANDIDATES = 10;   // champions of the last generations that compete to be shipped
const HELD_OUT = 0x4e1d; // seed stream used only to pick the shipped champion
const FOES = [PRESETS.soldier, PRESETS.heavy].flatMap((opponent) => (['rusher', 'skirmisher'] as const).map((scriptId) => ({ opponent, scriptId })));
const duel = (c: MatchConfig, foe: (typeof FOES)[number], sideSwap: boolean): MatchConfig => ({ ...c, ...foe, stage: 3, scenario: 'DUEL', sideSwap });

async function work() {
  const env = workerData.fake ? createFakeEnv() : await createMatchEnv();
  parentPort!.on('message', (job: EvalJob) => parentPort!.postMessage(runMatch(env, job)));
}

function createPool(size: number, fake: boolean) {
  type Task = { job: EvalJob; done: (r: MatchResult) => void };
  const queue: Task[] = [];
  const idle: Worker[] = [];
  const running = new Map<Worker, Task>();
  const dispatch = () => {
    while (idle.length && queue.length) {
      const w = idle.pop()!, task = queue.shift()!;
      running.set(w, task);
      w.postMessage(task.job);
    }
  };
  const workers = Array.from({ length: size }, () => {
    const w = new Worker(new URL(import.meta.url), { workerData: { fake }, execArgv: process.execArgv });
    w.on('message', (r: MatchResult) => {
      running.get(w)!.done(r);
      idle.push(w);
      dispatch();
    });
    w.on('error', (e) => { console.error(e); process.exit(1); });
    idle.push(w);
    return w;
  });
  return {
    run: (jobs: EvalJob[]) => Promise.all(jobs.map((job) => new Promise<MatchResult>((done) => { queue.push({ job, done }); dispatch(); }))),
    close: () => Promise.all(workers.map((w) => w.terminate())),
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      out: { type: 'string', default: 'public/genomes' }, gens: { type: 'string', default: '30' }, pop: { type: 'string', default: '32' },
      only: { type: 'string' }, workers: { type: 'string' }, fake: { type: 'boolean', default: false },
    },
  });
  const gens = Number(values.gens), pop = Number(values.pop);
  const size = Number(values.workers ?? Math.max(1, availableParallelism() - 1));
  const ids = (Object.keys(PRESETS) as PresetId[]).filter((id) => !values.only || id === values.only);
  if (!ids.length || !(gens >= 1) || !(size >= 1) || (pop !== 16 && pop !== 32 && pop !== 50)) throw new Error('Bad arguments');
  mkdirSync(values.out, { recursive: true });
  const start = performance.now();
  const elapsed = () => (performance.now() - start) / 1000;
  const pool = createPool(size, values.fake);
  console.log(`pretrain: ${ids.join(', ')}; ${gens} gens, pop ${pop}, ${size} workers${values.fake ? ', fake env' : ''}`);
  console.log(`compared at gen 1, 30 and ${gens}: meanFitness (population on one fixed drill match), suiteMeanFitness (same drill + ${FOES.length} fixed duels); champion kills in the same ${TESTS} TARGET_DRILL test seeds`);

  // Archetypes run side by side so the pool never waits on one generation's stragglers.
  const rows = await Promise.all(ids.map(async (id) => {
    // Drill mode, so trainer.ask() yields drill jobs for the like-for-like mean at the first and last generation.
    const trainer = createTrainer({ runSeed: RUN_SEED, popSize: pop, learner: PRESETS[id], opponent: PRESETS[id], mode: 'TARGET_DRILL' });
    const testJobs = (genome: SerializedGenome, configs: MatchConfig[]) =>
      pool.run(configs.map((config, i): EvalJob => ({ kind: 'test', genomeIndex: -1, matchIndex: i, genome, config })));
    let drill: MatchConfig;
    const drillConfigs = (stream: number) => Array.from({ length: TESTS }, (_, i) => ({ ...drill, seed: testSeed(RUN_SEED, stream, i), sideSwap: (i & 1) === 1 }));
    const stageTest = async (genome: SerializedGenome) => (await testJobs(genome, drillConfigs(0))).filter((r) => r.kill).length;
    // Once the drill is learned, each genome's second match is a real fight, so champions learn to manoeuvre.
    const mixDuel = (jobs: EvalJob[], g: number) => jobs.map((j) => (g <= DRILL_ONLY || j.matchIndex === 0 ? j
      : { ...j, config: duel(j.config, FOES[g % FOES.length], (g & 4) === 0) }));
    /** Fixed matches for every genome, so means are comparable across generations: the drill and one duel per foe. */
    const measure = async (jobs: EvalJob[]) => {
      const configs = [drillConfigs(HELD_OUT + 2)[0], ...FOES.map((f, i) => duel({ ...drill, seed: testSeed(RUN_SEED, HELD_OUT + 2, i + 1) }, f, (i & 1) === 1))];
      const scores = await Promise.all(jobs.filter((j) => j.matchIndex === 0).map(async (j) =>
        (await testJobs(j.genome, configs)).map((r) => fitness(r, PRESETS[id].doctrine))));
      const mean = (v: number[]) => v.reduce((a, x) => a + x, 0) / v.length;
      return { drill: mean(scores.map((v) => v[0])), suite: mean(scores.flat()) };
    };
    /** Held out: the drill gate first, then duel wins, then damage margin. */
    const rate = async (genome: SerializedGenome) => {
      const kills = (await testJobs(genome, drillConfigs(HELD_OUT))).filter((r) => r.kill).length;
      const fights = await testJobs(genome, Array.from({ length: 24 }, (_, i) =>
        duel({ ...drill, seed: testSeed(RUN_SEED, HELD_OUT + 1, i) }, FOES[i % FOES.length], (i & 4) === 0)));
      const wins = fights.filter((r) => r.win).length;
      const margin = fights.reduce((a, r) => a + r.damageDealt - r.damageTaken, 0);
      return { genome, key: [Math.min(kills, 8), wins, margin], wins };
    };

    const row: Record<string, number> = {};
    const candidates: SerializedGenome[] = [];
    for (let g = 1; g <= gens; g++) {
      const jobs = trainer.ask();
      drill = jobs[0].config;
      const measured = g === 1 || g === 30 || g === gens;
      const means = measured ? await measure(jobs) : null;
      trainer.tell(await pool.run(mixDuel(jobs, g)));
      const s = trainer.stats();
      console.log(`[${elapsed().toFixed(1)}s] ${id} gen ${g}/${gens} peak ${s.peakFitness.toFixed(1)} mean ${s.avgFitness.toFixed(1)} species ${s.species}`);
      if (g > gens - CANDIDATES) candidates.push(trainer.champion(id)!);
      if (!means) continue;
      const score = await stageTest(trainer.champion(id)!);
      for (const at of [g === 1 && 'Gen1', g === 30 && 'Gen30', g === gens && 'Last']) {
        if (at) { row[`stage1${at}`] = score; row[`meanFitness${at}`] = means.drill; row[`suiteMeanFitness${at}`] = means.suite; }
      }
    }
    const rated = await Promise.all(candidates.map(rate));
    // Later generations win ties.
    const best = rated.reduce((a, b) => {
      const k = a.key.findIndex((v, i) => v !== b.key[i]);
      return k < 0 || b.key[k] > a.key[k] ? b : a;
    });
    row.stage1Shipped = await stageTest(best.genome);
    row.shippedGen = best.genome.generation;
    row.heldOutDuelWins = best.wins;
    writeFileSync(join(values.out, `${id}.genome.json`), JSON.stringify(best.genome));
    const hash = createHash('sha256').update(trainer.save()).digest('hex').slice(0, 16);
    return [id, { ...row, hash }] as const;
  }));
  await pool.close();

  const seconds = Math.round(elapsed() * 10) / 10;
  writeFileSync(join(values.out, 'report.json'), JSON.stringify({ seconds, gens, pop, workers: size, fake: values.fake, archetypes: Object.fromEntries(rows) }, null, 2));
  for (const [id, r] of rows) {
    const { hash, ...n } = r;
    console.log(`${id}: ${Object.entries(n).map(([k, v]) => `${k} ${Math.round(Number(v) * 10) / 10}`).join(', ')}, state hash ${hash}`);
  }
  console.log(`done in ${seconds}s`);
}

await (isMainThread ? main() : work());
