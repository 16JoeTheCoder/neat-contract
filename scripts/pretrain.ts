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
import type { MatchResult } from '../src/shared/match';
import type { EvalJob } from '../src/shared/trainer';
import { createMatchEnv } from '../src/sim/env';

const RUN_SEED = 1;
const DRILL_ONLY = 5;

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
  console.log(`compared: mean population fitness on TARGET_DRILL at gen 1 and ${gens}; champion kills in the same ${TESTS} TARGET_DRILL test seeds`);

  // Archetypes run side by side so the pool never waits on one generation's stragglers.
  const rows = await Promise.all(ids.map(async (id) => {
    // Drill mode, so trainer.ask() yields drill jobs for the like-for-like mean at the first and last generation.
    const trainer = createTrainer({ runSeed: RUN_SEED, popSize: pop, learner: PRESETS[id], opponent: PRESETS[id], mode: 'TARGET_DRILL' });
    const stageTest = async (genome: SerializedGenome) => {
      const template = trainer.ask()[0].config;
      const jobs: EvalJob[] = Array.from({ length: TESTS }, (_, i) => ({
        kind: 'test', genomeIndex: -1, matchIndex: i, genome, config: { ...template, seed: testSeed(RUN_SEED, 0, i), sideSwap: (i & 1) === 1 },
      }));
      return (await pool.run(jobs)).filter((r) => r.kill).length;
    };
    // Once the drill is learned, each genome's second match is a duel, so champions also learn to manoeuvre.
    const mixDuel = (jobs: EvalJob[], g: number) => jobs.map((j) => (g <= DRILL_ONLY || j.matchIndex === 0 ? j : {
      ...j, config: { ...j.config, stage: 3 as const, scenario: 'DUEL' as const, opponent: PRESETS.soldier, scriptId: g & 1 ? 'rusher' as const : 'skirmisher' as const, sideSwap: (g & 2) === 0 },
    }));
    const drillMean = async () => {
      const jobs = trainer.ask();
      const results = await pool.run(jobs);
      return results.reduce((a, r) => a + fitness(r, PRESETS[id].doctrine), 0) / results.length;
    };
    const row = { stage1Gen1: 0, stage1Last: 0, meanFitnessGen1: 0, meanFitnessLast: 0 };
    for (let g = 1; g <= gens; g++) {
      if (g === 1) row.meanFitnessGen1 = await drillMean();
      if (g === gens) row.meanFitnessLast = await drillMean();
      trainer.tell(await pool.run(mixDuel(trainer.ask(), g)));
      const s = trainer.stats();
      console.log(`[${elapsed().toFixed(1)}s] ${id} gen ${g}/${gens} peak ${s.peakFitness.toFixed(1)} mean ${s.avgFitness.toFixed(1)} species ${s.species}`);
      if (g === 1) row.stage1Gen1 = await stageTest(trainer.champion(id)!);
      if (g === gens) row.stage1Last = await stageTest(trainer.champion(id)!);
    }
    writeFileSync(join(values.out, `${id}.genome.json`), JSON.stringify(trainer.champion(id)));
    const hash = createHash('sha256').update(trainer.save()).digest('hex').slice(0, 16);
    return [id, { ...row, hash }] as const;
  }));
  await pool.close();

  const seconds = Math.round(elapsed() * 10) / 10;
  writeFileSync(join(values.out, 'report.json'), JSON.stringify({ seconds, gens, pop, workers: size, fake: values.fake, archetypes: Object.fromEntries(rows) }, null, 2));
  for (const [id, r] of rows) {
    console.log(`${id}: stage-1 ${r.stage1Gen1}/10 -> ${r.stage1Last}/10, mean fitness ${r.meanFitnessGen1.toFixed(1)} -> ${r.meanFitnessLast.toFixed(1)}, state hash ${r.hash}`);
  }
  console.log(`done in ${seconds}s`);
}

await (isMainThread ? main() : work());
