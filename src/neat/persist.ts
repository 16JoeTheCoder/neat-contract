import { validateGenome } from '../shared/brain';
import type { CurriculumStage } from '../shared/contracts';
import { computeBlueprintStats } from '../shared/catalog';
import type { TrainerConfig } from '../shared/trainer';
import type { Genome } from './genome';

export interface State {
  cfg: TrainerConfig;
  archetype: string;
  generation: number;
  stage: CurriculumStage;
  streak: number;
  threshold: number;
  rng: number;
  nextNode: number;
  nextInnov: number;
  population: Genome[];
  reps: Genome[];
  champions: Record<string, Genome>;
  halls: Record<string, Genome[]>;
  history: number[];
  peak: number;
  avg: number;
  lastTestPasses: number | null;
}

export const serialize = (s: State) =>
  JSON.stringify({ version: 1, ...s, cfg: { ...s.cfg, ghost: s.cfg.ghost && Array.from(s.cfg.ghost) } });

export function deserialize(data: string): State {
  const { version, ...s } = JSON.parse(data);
  const check = (ok: unknown) => { if (!ok) throw new Error('Bad trainer save'); };
  const genomes = (list: unknown) => Array.isArray(list) && list.every((g) => validateGenome(g));
  check(version === 1 && s.cfg && typeof s.archetype === 'string');
  for (const k of ['generation', 'threshold', 'rng', 'nextNode', 'nextInnov', 'streak', 'peak', 'avg']) check(Number.isFinite(s[k]));
  check([1, 2, 3, 4].includes(s.stage));
  check(s.lastTestPasses === null || Number.isFinite(s.lastTestPasses));
  check(Array.isArray(s.history) && s.history.every(Number.isFinite));
  check(genomes(s.population) && s.population.length && genomes(s.reps));
  check(s.champions && genomes(Object.values(s.champions)));
  check(s.halls && Object.values(s.halls).every(genomes));
  const c = s.cfg;
  check(Number.isFinite(c.runSeed) && [16, 32, 50].includes(c.popSize));
  check(['curriculum', 'TARGET_DRILL', 'DODGE_DRILL', 'GHOST'].includes(c.mode));
  computeBlueprintStats(c.learner); // throws on unknown modules
  computeBlueprintStats(c.opponent);
  check(c.ghost === undefined || (Array.isArray(c.ghost) && c.ghost.every(Number.isFinite)));
  if (c.ghost) c.ghost = Float32Array.from(c.ghost);
  return s as State;
}
