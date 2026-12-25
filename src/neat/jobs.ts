import type { CurriculumStage, SerializedGenome } from '../shared/contracts';
import { archetypeOf } from '../shared/catalog';
import type { MatchConfig, MatchResult } from '../shared/match';
import { createRng, hashSeed } from '../shared/rng';
import type { TrainerConfig } from '../shared/trainer';

export interface Opponents { champion?: SerializedGenome; hall: SerializedGenome[] }

export const TESTS = 10;
const TEST_STREAM = 0x7e57;
export const testSeed = (runSeed: number, generation: number, i: number) => hashSeed(runSeed, TEST_STREAM, generation, i);

export const PASS_NEEDED: Record<CurriculumStage, number> = { 1: 8, 2: 6, 3: 6, 4: Infinity };

export function passes(stage: CurriculumStage, r: MatchResult): boolean {
  if (stage === 1) return r.kill;
  if (stage === 2) return r.survived && r.damageDealt >= 0.1;
  return r.win;
}

/** `variant` alternates the scripted opponent; seed decides champion versus Hall-of-Fame. */
export function matchConfig(cfg: TrainerConfig, stage: CurriculumStage, seed: number, sideSwap: boolean, variant: number, opp: Opponents): MatchConfig {
  const base = { seed, learner: cfg.learner, opponent: cfg.opponent, sideSwap };
  const mode = cfg.mode;
  const step: CurriculumStage = mode === 'curriculum' ? stage : mode === 'TARGET_DRILL' ? 1 : mode === 'DODGE_DRILL' ? 2 : 3;
  if (step === 1) return { ...base, stage: 1, scenario: 'TARGET_DRILL', scriptId: 'dummy' };
  if (step === 2) return { ...base, stage: 2, scenario: 'DODGE_DRILL', scriptId: 'turret' };
  const duel = { ...base, stage: step, scenario: 'DUEL' as const };
  const scriptId = variant & 1 ? 'skirmisher' : 'rusher';
  if (mode === 'GHOST') return { ...duel, ghost: cfg.ghost, scriptId };
  if (step === 3) return { ...duel, scriptId };
  const rng = createRng(hashSeed(seed, archetypeOf(cfg.opponent).length));
  const useHall = opp.hall.length > 0 && (rng.next() < 0.4 || !opp.champion);
  const brain = useHall ? opp.hall[rng.int(opp.hall.length)] : opp.champion;
  return brain ? { ...duel, opponentGenome: brain } : { ...duel, scriptId };
}
