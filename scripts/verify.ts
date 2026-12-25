// Prints a state hash for a seeded batch of matches: npx tsx scripts/verify.ts --seed 1 --ticks 600 --workers 2
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { N_IN, N_OUT } from '../src/shared/brain';
import { PRESETS } from '../src/shared/catalog';
import { createRng, hashSeed } from '../src/shared/rng';
import { Match, initPhysics } from '../src/sim/env';
import { scriptAction } from '../src/sim/scripted';

const MATCHES = 12;
const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : Number(process.argv[i + 1]); };

function runOne(seed: number, i: number, ticks: number): number {
  const bps = Object.values(PRESETS), rng = createRng(hashSeed(seed, i));
  const m = new Match(i), input = new Float32Array(N_IN), act = new Float32Array(N_OUT);
  const start = (n: number) => m.reset({ seed: hashSeed(seed, i, n), stage: 3, scenario: 'DUEL', learner: bps[i % 3], opponent: bps[(i / 3 | 0) % 3], scriptId: i % 2 ? 'rusher' : 'skirmisher', sideSwap: i % 4 > 1 });
  start(0);
  let h = 0;
  const buf = new Float64Array(6), words = new Int32Array(buf.buffer);
  for (let t = 0; t < ticks; t++) {
    m.sense(input);
    if (i % 5 === 4) for (let k = 0; k < N_OUT; k++) act[k] = rng.range(-1, 1); else scriptAction('skirmisher', m.world, m.world.mechs[0], act);
    const over = m.step(act);
    for (const x of m.world.mechs) { buf[0] = x.x; buf[1] = x.y; buf[2] = x.angle; buf[3] = x.heat; buf[4] = x.taken; buf[5] = input[12]; h = hashSeed(h, ...words); }
    if (over) start(t + 1);
  }
  return h;
}

if (isMainThread) {
  const seed = arg('seed', 1), ticks = arg('ticks', 600), workers = arg('workers', 1);
  const hashes = new Array<number>(MATCHES);
  await Promise.all(Array.from({ length: workers }, (_, k) => new Promise<void>((ok, bad) => {
    const boot = `import('tsx/esm/api').then(({ register }) => { register(); return import(${JSON.stringify(import.meta.url)}); })`;
    const w = new Worker(boot, { eval: true, workerData: { seed, ticks, ids: Array.from({ length: MATCHES }, (_, i) => i).filter((i) => i % workers === k), file: fileURLToPath(import.meta.url) } });
    w.on('message', ([i, h]: [number, number]) => { hashes[i] = h; });
    w.on('error', bad); w.on('exit', () => ok());
  })));
  console.log(`hash ${hashSeed(...hashes).toString(16).padStart(8, '0')} seed=${seed} ticks=${ticks} workers=${workers} matches=${MATCHES}`);
} else {
  await initPhysics();
  const { seed, ticks, ids } = workerData as { seed: number; ticks: number; ids: number[] };
  for (const i of ids) parentPort!.postMessage([i, runOne(seed, i, ticks)]);
}
