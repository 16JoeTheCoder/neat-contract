// Frozen after Phase 0. Only the Lead edits src/shared/**.
export const ARENA_WIDTH_M = 64, ARENA_HEIGHT_M = 28, GRAVITY_Y = -18;
export const FIXED_DT = 1 / 60;
export const MAX_DEBRIS_BODIES = 40, MAX_PROJECTILES = 128; // per world
export const MATCH_TICKS = 900;            // 15 s training match
export const SHOWDOWN_ROUND_TICKS = 3600;  // 60 s
export const MAX_UNITS_PER_SIDE = 16;

// Rapier interaction groups: (membership << 16) | filter. A pair interacts only if both filters accept.
export const COL_WORLD = 0x0001, COL_COVER = 0x0002, COL_MECH = 0x0004, COL_DEBRIS = 0x0008;
export const GROUPS = {
  world:  (COL_WORLD  << 16) | (COL_MECH | COL_COVER | COL_DEBRIS),
  cover:  (COL_COVER  << 16) | (COL_WORLD | COL_COVER | COL_MECH | COL_DEBRIS),
  mech:   (COL_MECH   << 16) | (COL_WORLD | COL_COVER | COL_MECH),
  debris: (COL_DEBRIS << 16) | (COL_WORLD | COL_COVER),
} as const;

export type SocketType = 'torso' | 'legs' | 'thruster' | 'weapon' | 'sensor';
export type WeaponKind = 'autocannon' | 'railgun' | 'missiles' | 'blade';
export type DoctrinePreset = 'BALANCED' | 'AGGRESSIVE' | 'SNIPER' | 'EVASIVE';
export type ArenaMode = 'SHOWDOWN_2C' | 'TARGET_DRILL' | 'DODGE_DRILL' | 'FFA' | 'SQUAD_RVB' | 'GHOST_SPAR';
export type SimSpeed = 1 | 5 | 10;
export type PopSize = 16 | 32 | 50;
export type CurriculumStage = 1 | 2 | 3 | 4;
export type TeamId = number; // FFA: one per mech; otherwise 0 or 1

export interface TuningSliders { armorPlating: number; thrusterOutput: number; weaponOverclock: number; } // each 0.5..1.5

export interface MechBlueprint {
  id: string; name: string; // max 12 chars
  torsoId: string; legsId: string; thrusterId: string; weaponId: string; sensorId: string;
  tuning: TuningSliders; doctrine: DoctrinePreset; genomeId?: string;
}

export interface ModuleSpec {
  id: string; label: string; socket: SocketType;
  cost: number; mass: number;
  powerDraw: number;          // MW; 0 for torsos
  powerOutput?: number;       // torsos
  maxMassCapacity?: number;   // torsos
  hp: number;
  shearThreshold: number;     // single-hit shear score that detaches the module (torso: Infinity)
  halfW: number; halfH: number; // m; sim colliders AND renderer use these
  walkSpeed?: number; jumpImpulse?: number;
  thrustForce?: number; sustainedFlight?: boolean; thrustHeatPerSec?: number;
  weaponKind?: WeaponKind; damage?: number; fireRate?: number; projSpeed?: number; range?: number;
  recoilImpulse?: number; shearMultiplier?: number; splashRadius?: number; heatPerShot?: number;
  sensorRays?: 4 | 6 | 8; sensorRange?: number; lungeImpulse?: number; // blade
  shapeVariant: 'light'|'medium'|'heavy'|'wing'|'quad'|'blade'|'rail'|'auto'|'missile';
}

export interface DerivedBlueprintStats {
  totalCost: number; totalMass: number; massCapacity: number;
  powerUsed: number; powerCapacity: number; isValid: boolean;
  estimatedDps: number; totalHp: number;
}

export type SensorUUID =
  | 'IN_TARGET_SIN' | 'IN_TARGET_COS' | 'IN_TARGET_DIST'
  | 'IN_THREAT0_DX' | 'IN_THREAT0_DY' | 'IN_THREAT1_DX' | 'IN_THREAT1_DY'
  | 'IN_VEL_X' | 'IN_VEL_Y' | 'IN_HP_RATIO' | 'IN_HEAT_RATIO' | 'IN_LEGS_INTACT'
  | 'IN_RAY_0' | 'IN_RAY_1' | 'IN_RAY_2' | 'IN_RAY_3' | 'IN_RAY_4' | 'IN_RAY_5' | 'IN_RAY_6' | 'IN_RAY_7'; // 20
export type ActionUUID = 'OUT_MOVE_X' | 'OUT_THRUST' | 'OUT_AIM_OFFSET' | 'OUT_FIRE' | 'OUT_DASH';

export interface SerializedGenome {
  version: 1; id: string; archetype: string; generation: number; fitness: number;
  nodes: Array<{ id: number; type: 'in'|'hidden'|'out'; uuid?: SensorUUID|ActionUUID; bias: number }>;
  conns: Array<{ innov: number; inId: number; outId: number; weight: number; enabled: boolean }>;
}

export interface ModulePose { socket: SocketType; moduleId: string; x: number; y: number; angle: number; hpRatio: number; attached: boolean; }
export interface RayHitSnapshot { x1: number; y1: number; x2: number; y2: number; hitType: 'wall'|'enemy'|'proj'|'none'; }

export interface MechSnapshot {
  id: number; matchId: number; team: TeamId; name: string; blueprintId: string; tuning: TuningSliders;
  x: number; y: number; vx: number; vy: number; grounded: boolean; angle: number; facing: 1 | -1; aimAngle: number;
  hpRatio: number; heatRatio: number; overheated: boolean;
  isAlive: boolean; isCrawlingWreck: boolean; isManualPilot: boolean; isSelected: boolean;
  thrustIntensity: number; muzzleFlash: number; shotsFired: number; fitness: number; generation: number;
  modules: ModulePose[]; rayHits?: RayHitSnapshot[];
}
export interface ProjectileSnapshot { id: number; matchId: number; team: TeamId; kind: WeaponKind; x: number; y: number; vx: number; vy: number; }
export interface CoverSnapshot { id: number; matchId: number; x: number; y: number; w: number; h: number; angle: number; hpRatio: number; }
export interface DebrisSnapshot { id: number; matchId: number; team: TeamId; moduleId: string; x: number; y: number; angle: number; alpha: number; }
export interface SimEvent { type: 'fire'|'hit'|'shear'|'explode'|'coverBreak'; matchId: number; tick: number; x: number; y: number; x2?: number; y2?: number; kind?: WeaponKind; }

export interface ShowdownTelemetry {
  budgetPerSide: number; round: number;
  teamACount: number; teamBCount: number; teamAAlive: number; teamBAlive: number;
  teamAWins: number; teamBWins: number; draws: number;
  teamAUnspent: number; teamBUnspent: number;
  teamACostPerKill: number | null; teamBCostPerKill: number | null; // null when no kills
  teamALimbsLost: number; teamBLimbsLost: number;
  teamANodeEfficiency: number; teamBNodeEfficiency: number; // damage dealt / (hidden + output nodes)
}

export interface SimSnapshot {
  tick: number; simTimeSec: number; speed: SimSpeed; actualSpeed: number; mode: ArenaMode;
  curriculumStage: CurriculumStage; generation: number; peakFitness: number; avgFitness: number;
  fitnessHistory: number[]; // last 40
  focusMatchId: number;
  mechs: MechSnapshot[]; projectiles: ProjectileSnapshot[]; covers: CoverSnapshot[]; debris: DebrisSnapshot[];
  events: SimEvent[]; // since previous snapshot, focus match only
  isMock: boolean; nonFiniteCount: number; // nonFiniteCount: cumulative rejected states
  settings: { paused: boolean; popSize: PopSize; autoTrain: boolean; showdownBudget: number; ghostReady: boolean;
    doctrine: [DoctrinePreset, DoctrinePreset]; blueprints: [MechBlueprint, MechBlueprint]; }; // [A, B]
  selectedBrain?: { genome: SerializedGenome; nodeActivations: Record<number, number> };
  showdown?: ShowdownTelemetry;
}

export interface ManualInputState { moveX: -1|0|1; thrust: boolean; dash: boolean; fire: boolean; aimWorldX: number; aimWorldY: number; }

// Implemented on the main thread as a proxy to the workers. U builds against this and mockSim.ts.
export interface SimControllerAPI {
  setSpeed(s: SimSpeed): void; setPaused(p: boolean): void; setMode(m: ArenaMode): void;
  setPopSize(n: PopSize): void; // applies at next generation
  setDoctrine(team: 0|1, d: DoctrinePreset): void;
  selectMech(id: number | null): void; // also sets focusMatchId
  toggleManualPilot(): void; setManualInput(i: ManualInputState): void;
  deployBlueprint(team: 0|1, bp: MechBlueprint): { ok: boolean; reason?: string }; // validates on caller side
  setShowdownBudget(budget: number): { ok: boolean; reason?: string };
  triggerAutoTrain(enabled: boolean): void;
  exportSelectedGenome(): SerializedGenome | null;
  importGenome(team: 0|1, g: SerializedGenome): void;
  getSnapshot(): SimSnapshot; // latest received; never blocks
  debugDamage(mechId: number, socket: SocketType, amount: number): void; // tests
}
