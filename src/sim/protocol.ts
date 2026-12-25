import type { CoverSnapshot, DebrisSnapshot, ManualInputState, MechBlueprint, MechSnapshot, ProjectileSnapshot, SerializedGenome, ShowdownTelemetry, SimEvent, SocketType } from '../shared/contracts';
import type { MatchResult } from '../shared/match';
import type { EvalJob } from '../shared/trainer';

/** Exhibition world (Showdown, FFA, Squad): one world, champion brains, no evolution. */
export interface ArenaSetup {
  kind: 'SHOWDOWN_2C' | 'FFA' | 'SQUAD_RVB';
  seed: number;
  blueprints: [MechBlueprint, MechBlueprint];
  genomes: [SerializedGenome | null, SerializedGenome | null]; // null: scripted
  counts: [number, number];
  budget: number;
}
export interface Task { slot: number; job: EvalJob }

export type ToWorker =
  | { t: 'load'; gen: number; live: Task[]; background: Task[] }  // replaces everything but a detached pilot match
  | { t: 'arena'; setup: ArenaSetup | null }
  | { t: 'step'; n: number; pilotN: number; focus: number; selected: number; brain: number; manual: ManualInputState | null }
  | { t: 'pilot'; mechId: number | null }
  | { t: 'damage'; mechId: number; socket: SocketType; amount: number };

export interface Frame {
  t: 'frame'; gen: number;
  mechs: MechSnapshot[]; projectiles: ProjectileSnapshot[]; covers: CoverSnapshot[]; debris: DebrisSnapshot[]; events: SimEvent[];
  over: number[];          // match ids that have finished
  nonFinite: number;       // since the previous frame
  brain: { mechId: number; genome: SerializedGenome; nodeIds: Int32Array; activations: Float32Array } | null;
  showdown?: ShowdownTelemetry;
}
export type FromWorker =
  | { t: 'ready' }
  | Frame
  | { t: 'result'; gen: number; slot: number; result: MatchResult }
  | { t: 'ghost'; frames: Float32Array }
  | { t: 'pilotEnded' };
