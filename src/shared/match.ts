import type { CurriculumStage, MechBlueprint, SerializedGenome } from './contracts';

export type Scenario = 'TARGET_DRILL' | 'DODGE_DRILL' | 'DUEL';
export type ScriptId = 'dummy' | 'turret' | 'rusher' | 'skirmisher';

export interface MatchConfig {
  seed: number;
  stage: CurriculumStage;
  scenario: Scenario;
  learner: MechBlueprint;   // its doctrine sets the range band used for inRangeTicks
  opponent: MechBlueprint;  // body used in DUEL; drills use a fixed dummy or turret
  // Opponent brain in DUEL, first one present wins: ghost, opponentGenome, scriptId (default 'skirmisher').
  opponentGenome?: SerializedGenome;
  scriptId?: ScriptId;
  /** Flat recorded frames, N_OUT raw action values per tick, looped. */
  ghost?: Float32Array;
  sideSwap: boolean;        // true: learner spawns on the right
}

/** Raw counts, no weights. Weights, caps, doctrine multipliers and the floor at 0 belong to neat/. */
export interface MatchResult {
  damageDealt: number;   // fraction of enemy total spawn HP removed, 0..1 (sheared HP counts)
  damageTaken: number;   // same for the learner
  modulesSheared: number;
  kill: boolean;
  survived: boolean;
  win: boolean;          // kill while alive, or at timeout a higher remaining HP fraction
  inRangeTicks: number;  // within the doctrine range band
  aimTicks: number;      // aim error < 15 deg
  dodges: number;        // projectiles passed < 1.8 m, once each
  wastedShots: number;
  idleTicks: number;     // already excludes the 2 s grace, wrecks and recent damage
  ticks: number;
}

export interface MatchEnv {
  reset(cfg: MatchConfig): void;
  sense(out: Float32Array): void;       // N_IN values, SENSOR_IDS order
  step(action: Float32Array): boolean;  // N_OUT raw tanh values, ACTION_IDS order; true = match over
  result(): MatchResult;
}
