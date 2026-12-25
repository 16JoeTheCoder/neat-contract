import type { CurriculumStage, MechBlueprint, PopSize, SerializedGenome } from './contracts';
import type { MatchConfig, MatchResult } from './match';

export interface EvalJob {
  kind: 'eval' | 'test'; // 'test': stage test of the previous generation's champion
  genomeIndex: number;   // -1 for tests
  matchIndex: number;    // 0 or 1 for evals (sides swapped); 0..9 for tests
  genome: SerializedGenome;
  config: MatchConfig;
}

export interface TrainerConfig {
  runSeed: number;
  popSize: PopSize;
  learner: MechBlueprint;   // doctrine lives on the blueprint; archetype = archetypeOf(learner)
  opponent: MechBlueprint;
  /** 'curriculum' promotes through stages; the others evolve on one scenario with no promotion. */
  mode: 'curriculum' | 'TARGET_DRILL' | 'DODGE_DRILL' | 'GHOST';
  ghost?: Float32Array;     // used by mode GHOST
}

export interface TrainerStats {
  generation: number; stage: CurriculumStage;
  peakFitness: number; avgFitness: number;
  fitnessHistory: number[];       // peak fitness, last 40
  species: number; hallOfFame: number;
  lastTestPasses: number | null;  // of 10, from the most recent stage test
}

/**
 * One generation = ask() -> run every job -> tell(results in ask() order).
 * ask() returns popSize * 2 evals first (genome order, matchIndex 0 then 1), then any test jobs.
 * Pure and deterministic; no DOM, timers or workers.
 */
export interface Trainer {
  configure(patch: Partial<TrainerConfig>): void; // takes effect at the next ask()
  ask(): EvalJob[];
  tell(results: MatchResult[]): void;
  stats(): TrainerStats;
  champion(archetype: string): SerializedGenome | null;
  /** Seeds the archetype's champion and restarts its population from mutated copies at the next ask(). */
  seedChampion(archetype: string, g: SerializedGenome): void;
  save(): string;
  load(data: string): void; // throws on bad data and leaves state unchanged
}
