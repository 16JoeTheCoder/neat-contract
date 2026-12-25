import { validateGenome } from '../shared/brain';
import { archetypeOf } from '../shared/catalog';
import type { MatchResult } from '../shared/match';
import { createRng, hashSeed, type Rng } from '../shared/rng';
import type { EvalJob, Trainer, TrainerConfig } from '../shared/trainer';
import { fitness } from './fitness';
import { adopt, cloneGenome, initialGenome, Innovations, mutate } from './genome';
import { matchConfig, PASS_NEEDED, passes, testSeed, TESTS, type Opponents } from './jobs';
import { deserialize, serialize, type State } from './persist';
import { reproduce } from './species';

const START_THRESHOLD = 3;
const HALL_EVERY = 5, HALL_TOP = 2, HALL_MAX = 12;

export function createTrainer(config: TrainerConfig): Trainer {
  const rng: Rng = createRng(hashSeed(config.runSeed, 0x9e47));
  const inn = new Innovations();
  let pending: Partial<TrainerConfig> = {};
  let restart = false;
  let s: State = {
    cfg: { ...config }, archetype: '', generation: 1, stage: 1, streak: 0, threshold: START_THRESHOLD,
    rng: 0, nextNode: 0, nextInnov: 0, population: [], reps: [], champions: {}, halls: {},
    history: [], peak: 0, avg: 0, lastTestPasses: null,
  };

  /** Fresh population for s.archetype: mutated copies of its champion if there is one. */
  function populate() {
    const seed = s.champions[s.archetype];
    inn.newGeneration();
    s.reps = [];
    s.threshold = START_THRESHOLD;
    s.population = Array.from({ length: s.cfg.popSize }, (_, i) => {
      if (!seed) return initialGenome(rng);
      const g = adopt(cloneGenome(seed), inn);
      return i ? mutate(g, rng, inn) : g;
    });
  }

  function apply() {
    const mode = s.cfg.mode;
    Object.assign(s.cfg, pending);
    pending = {};
    const archetype = archetypeOf(s.cfg.learner);
    if (s.cfg.mode !== mode) s.streak = 0;
    if (archetype !== s.archetype) {
      Object.assign(s, { archetype, generation: 1, stage: 1, streak: 0, history: [], peak: 0, avg: 0, lastTestPasses: null });
      restart = true;
    }
    if (restart) populate();
    restart = false;
    const pop = s.population;
    if (pop.length > s.cfg.popSize) pop.length = s.cfg.popSize;
    for (let i = 0; pop.length < s.cfg.popSize; i++) pop.push(mutate(cloneGenome(pop[i]), rng, inn));
  }

  const opponents = (): Opponents => {
    const a = archetypeOf(s.cfg.opponent);
    return { champion: s.champions[a], hall: s.halls[a] ?? [] };
  };

  apply();

  return {
    configure(patch) { pending = { ...pending, ...patch }; },

    ask() {
      apply();
      const { cfg, generation, stage } = s;
      const opp = opponents();
      const jobs: EvalJob[] = [];
      s.population.forEach((genome, genomeIndex) => {
        genome.id = `${s.archetype}-g${generation}-${genomeIndex}`;
        genome.archetype = s.archetype;
        genome.generation = generation;
        for (let matchIndex = 0; matchIndex < 2; matchIndex++) {
          const seed = hashSeed(cfg.runSeed, generation, genomeIndex, matchIndex);
          jobs.push({ kind: 'eval', genomeIndex, matchIndex, genome, config: matchConfig(cfg, stage, seed, matchIndex === 1, matchIndex, opp) });
        }
      });
      const champion = s.champions[s.archetype];
      if (cfg.mode === 'curriculum' && stage < 4 && champion && generation > 1) {
        for (let i = 0; i < TESTS; i++) {
          const config = matchConfig(cfg, stage, testSeed(cfg.runSeed, generation, i), (i & 1) === 1, i >> 1, opp);
          jobs.push({ kind: 'test', genomeIndex: -1, matchIndex: i, genome: champion, config });
        }
      }
      return jobs;
    },

    tell(results: MatchResult[]) {
      const pop = s.population, evals = pop.length * 2;
      if (results.length !== evals && results.length !== evals + TESTS) throw new Error('tell: result count does not match ask()');
      const doctrine = s.cfg.learner.doctrine;
      pop.forEach((g, i) => { g.fitness = (fitness(results[2 * i], doctrine) + fitness(results[2 * i + 1], doctrine)) / 2; });

      const ranked = [...pop].sort((a, b) => b.fitness - a.fitness);
      s.peak = ranked[0].fitness;
      s.avg = pop.reduce((a, g) => a + g.fitness, 0) / pop.length;
      s.history = [...s.history, s.peak].slice(-40);
      s.champions[s.archetype] = cloneGenome(ranked[0]);
      if (s.generation % HALL_EVERY === 0) {
        s.halls[s.archetype] = [...(s.halls[s.archetype] ?? []), ...ranked.slice(0, HALL_TOP).map(cloneGenome)].slice(-HALL_MAX);
      }

      if (results.length > evals) {
        s.lastTestPasses = results.slice(evals).filter((r) => passes(s.stage, r)).length;
        s.streak = s.lastTestPasses >= PASS_NEEDED[s.stage] ? s.streak + 1 : 0;
        if (s.streak >= 2) { s.stage++; s.streak = 0; }
      }

      s.population = reproduce(pop, s, s.cfg.popSize, rng, inn);
      s.generation++;
    },

    stats: () => ({
      generation: s.generation, stage: s.stage, peakFitness: s.peak, avgFitness: s.avg, fitnessHistory: [...s.history],
      species: s.reps.length, hallOfFame: s.halls[s.archetype]?.length ?? 0, lastTestPasses: s.lastTestPasses,
    }),

    champion: (archetype) => (s.champions[archetype] ? cloneGenome(s.champions[archetype]) : null),

    seedChampion(archetype, g) {
      if (!validateGenome(g)) throw new Error('seedChampion: invalid genome');
      s.champions[archetype] = { ...adopt(cloneGenome(g), inn), archetype };
      if (archetype === s.archetype) restart = true;
    },

    save: () => serialize({ ...s, rng: rng.getState(), nextNode: inn.nextNode, nextInnov: inn.nextInnov }),

    load(data) {
      s = deserialize(data);
      rng.setState(s.rng);
      inn.nextNode = s.nextNode;
      inn.nextInnov = s.nextInnov;
      pending = {};
      restart = false;
    },
  };
}
